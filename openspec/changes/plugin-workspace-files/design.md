# Design

## Context

See `proposal.md` for motivation. The current shell already owns a single mediated workspace session with path normalization, containment, reserved-path denial, versioned writes and provider parity. Plugins reach it through `FrameSession`: reads, listing, the picker and `requestNewFile` are correlated messages; `workspace:write` is checked at the handler boundary and again at save time. `workspace:write` grants open-document saves and the user-mediated Save As flow only.

The provider contract already has `stat`, `write`, `mkdir` and `remove`, including `ifVersion`, `create` and `createOnly`. It has no `not-empty` code and no plugin write budget. The folder provider is poll-based and the shell only observes external changes to open documents or watched paths.

## Goals / Non-Goals

**Goals:**

- Add a separate `workspace:files` grant with correlated messages for mkdir, write, delete, stat and exists.
- Reuse the existing session for normalization, containment, reserved paths, versioned writes and provider parity.
- Make quota and mutation ordering deterministic across all frames of one plugin.
- Publish plugin mutations through the existing `workspace/file-changed` and targeted `shell/file-changed` paths.
- Keep the SDK additive and the protocol major, manifest schema and sandbox unchanged.

**Non-Goals:**

- A cache namespace, cache cleanup policy, cache quota or `.tenon/`-specific API.
- Recursive plugin deletion, rename/move, copy, file watching or a new provider method.
- Whole-tree external watching when the provider is not watchable.
- Replacing open-document saves with general writes or changing `requestNewFile`.
- Multi-file transactions or atomic batches.

## Decisions

### 1. New permission, not an extension of `workspace:write`

`workspace:files` is a fifth manifest permission and requires `workspace:read`. It does not imply `workspace:write`, and `workspace:write` does not imply it. `workspace:files` allows metadata (`stat`, `exists`) plus mutations, so a manifest that only wants to save must not accidentally gain delete.

Alternative considered: reuse `workspace:write`. Rejected because consent would silently widen from "save the file you opened" to "replace or delete any workspace file", and because `requestNewFile` would become a general write path. The new permission is included in the existing sorted-permission fingerprint, so adding it re-prompts with no new fingerprint field.

### 2. Five correlated messages with one shared broker

Wire surface:

```text
plugin/mkdir            { path, recursive? }                    -> shell/mkdir-result  { path }
plugin/write-file       { path, text } | { path, bytes, ... }   -> shell/write-result  { path, version }
plugin/delete-file      { path }                                -> shell/delete-result { path }
plugin/delete-directory { path }                                -> shell/delete-result { path }
plugin/stat             { path }                                -> shell/stat-result   { path, kind, size?, version? }
```

`plugin/stat` is the only stat message; SDK `exists()` is a wrapper that maps `not-found` to `false` and rejects every other code. Delete is split into two messages rather than one `path + kind` field so a malformed kind cannot delete the wrong entry type. Every message is editor/view phase only, correlated, exact-shape validated and rate-limited.

The implementation adds a `WorkspaceFileBroker` in the plugins layer, shared by `HandlerPool` and `ViewPool` for one workspace generation. It receives the session and a change callback, and exposes the five operations. `FrameSession` keeps path resolution, permission checks, message validation and phase rules; the broker owns quota, serialization and change emission.

Alternative considered: a per-frame `ListingBroker`-style object. Rejected because quota and mutation ordering would be per frame, so opening two files would double the budget and allow racing writes that both pass a per-frame check.

### 3. Defaults are upsert; both flags false is invalid

`writeFile` defaults `create` and `replace` to `true`, so `writeFile(path, bytes)` creates a missing file (and parents) or replaces an existing one. `{ create: true, replace: false }` is create-only; `{ create: false }` is replace-only. `{ create: false, replace: false }` can never succeed and is rejected as `protocol-violation` before any provider call. `expectedVersion` maps to `ifVersion` and implies an existing target; with a missing target it fails `not-found` even if `create` is true.

Alternative considered: both flags default false, forcing explicit intent. Rejected because the common cache write would always fail and the API would be easy to misuse. The broad permission and consent already make the write explicit.

### 4. Atomic replacement uses the provider write, not delete-then-write

The broker calls `session.forPlugin(pluginId).write(path, bytes, { create, createOnly, ifVersion })` once. It never deletes the target first. The existing providers already commit in one operation: the memory provider mutates synchronously, the folder provider writes through `createWritable()` and commits on close, and Stratofold uploads with its conditional request. A temp-file-plus-rename dance was rejected: the folder `move` capability is not available in every browser, the remote provider has no atomic rename, and the extra operations would create more cleanup and quota edge cases.

The residual provider race documented in `workspace-api.md` still applies to create-only checks. `expectedVersion` is enforced by the provider's conditional path where one exists; the shell does not claim more than the provider can enforce.

### 5. Quota is per plugin identity and per workspace generation

The broker keeps `Map<pluginIdentity, { tracked: Map<path, bytes>, used: number }>`. On a write it computes the target's previous tracked size, reserves `max(0, newBytes - previousTrackedBytes)` before calling the provider, and commits or releases on the result. Replacing adjusts by the delta; deleting a tracked file releases its bytes; failed writes release the reservation. The limit is 64 MiB of live bytes the plugin created or replaced through this API, not the size of the whole pre-existing workspace, because the shell cannot cheaply and reliably total a remote tree.

Per-file limit is `min(8 MiB, provider.maxFileSize)` when the provider advertises one. The broker reports `too-large` before writing and `quota-exceeded` when the reservation would exceed the budget. Tracking is intentionally about API writes: an external program changing a tracked file's size can make the tracked number stale, but it cannot make the plugin exceed the provider's own storage limits through this API.

Alternative considered: a single workspace-wide quota shared by all plugins. Rejected because one plugin could exhaust it and block another; per-identity budgets are fair and easy to reset on workspace switch. A provider-reported quota was rejected because no provider currently exposes one uniformly.

### 6. Mutations are serialized per plugin; stats are not

The broker runs mutating operations for one plugin identity through a promise queue. This makes same-version races deterministic and makes quota reservation atomic without locking the provider. `stat` and `exists` call the session directly and are not queued, so a plugin can inspect a path while a write is pending. The frame still enforces its general 64 in-flight and 20-per-second limits; the queue is bounded by those limits.

Alternative considered: optimistic quota checks with a compare-after-write rollback. Rejected because rollback would add more writes and could still overspend; a per-plugin queue is simpler and matches the existing deterministic-save philosophy.

### 7. Delete semantics add one stable error

`deleteFile` calls `remove(path, { recursive: false })` and rejects a directory target. `deleteDirectory` verifies the target is a directory and empty, then removes it non-recursively. Providers return `not-empty` for a non-recursive non-empty directory removal; the memory provider, folder mapping and Stratofold pre-check are updated from their current `io` mapping. `not-empty` is added to both the workspace and protocol error vocabularies. Root removal stays `permission-denied`.

Alternative considered: recursive delete or one generic `remove` with a `recursive` flag. Rejected for this change because the user asked for empty-directory removal and recursive deletion sharply increases blast radius.

### 8. Change publication reuses the runtime's single observation path

The broker returns a `WorkspaceChange` for each successful mutation: `created` for a new file or directory, `changed` for a replacement, `deleted` for a removal. `WorkspaceRuntime` handles it through the same path as shell saves: update open-document state and handler notifications, record the write in `SelfWriteEcho`, and push into `FileChangeCoalescer`. This keeps `workspace/file-changed` ordering (save/result before change), coalescing and targeted `shell/file-changed` behavior in one place. For watchable providers, an echo from the provider watcher is coalesced or suppressed; for poll-based providers the broker's change is the only observation.

External changes remain exactly as today: provider watch events and open-document focus/visibility refresh. The design does not add whole-tree watching, so a change to a `.tenon/` file that is neither open nor watched is not reported. The guide and security review state that limitation rather than claiming live watching.

### 9. SDK stays additive

`FrameClient` gets the six helpers and shared result parsers. `EditorClient` and `ViewClient` inherit them. Preflights reject locally when `capabilities.workspaceFiles` is absent, `workspace:files` is missing, a view uses a relative path, both content fields are present, both write flags are false, or a write exceeds 8 MiB. Text is UTF-8 encoded; `ArrayBuffer` and `ArrayBufferView` bytes are copied. `exists()` calls `stat()` and maps only `not-found` to `false`.

SDK version moves to `1.12.0`, shell to `0.14.0`; protocol major `1` and manifest schema `1` stay unchanged. The manifest schema permission enum gains `workspace:files`, `maxItems` becomes 5, and the validator adds the read dependency.

### 10. Verification uses the existing fixture and deployed surface

The plugin-host fixture gets a `**/*.files.txt` visible handler with buttons for create/replace/create-only/conflict/delete/stat and a quota loop, plus an observation record. The deployed acceptance uses the fixture through `exo.json`; unit tests cover the broker with the memory provider, handler/view message routing, provider `not-empty` mapping and SDK conformance. The fixture remains an independent hand-written protocol implementation.

## Risks / Trade-offs

- **Broad write access** → The permission is explicit, consent names create/replace/delete, reserved paths stay denied, and the security review records that path containment is not confidentiality from the plugin. A plugin with `workspace:read` can already read every non-reserved file, so the new risk is integrity, not disclosure.
- **Quota is not whole-tree accounting** → The budget bounds API-created bytes, not pre-existing data or external growth. This is documented; it still prevents an unbounded cache.
- **Folder provider has no atomic create** → Create-only keeps the existing documented check-to-write race. `expectedVersion` uses the provider's conditional path and is not weakened.
- **External changes to unobserved files are invisible** → The shell keeps the existing watchable/poll scope and does not claim live watching. A plugin that needs to detect an external edit to a cache file must re-stat it or keep it open.
- **Per-plugin queue can be a bottleneck** → The limit is deliberately small (64 in-flight, 20/s); a plugin that writes thousands of files should batch its work and accept serialized writes.
- **Tracked sizes drift after external edits** → Quota may undercount or overcount until the next write. The limit remains a safety bound, not an exact storage report.
- **`not-empty` is a new stable code** → Older SDKs that do not know it surface the shell code string; no existing code changes meaning. The contract and all providers are updated in the same change.

## Migration Plan

1. Add the permission to the schema, validator, consent copy and engine guidance.
2. Add `not-empty` to the workspace and protocol vocabularies and update provider mappings.
3. Add the broker, message routing, capability bit and runtime change callback.
4. Add SDK helpers and bump the SDK/shell versions.
5. Update contracts, guide, security review and changelog.
6. Extend the fixture and run the local verify gate, then deploy and record deployed acceptance.
7. Rollback is a normal revert of the change; the permission is additive and older shells reject manifests that require it through `engines.exo`.

## Deployed verification

Verified on 2026-12-03 against deployed commit `6fb0837` at
`https://mode777.github.io/exo-editor/` (CI run `47120680403`) with
`chrome-headless-shell` 131 and an OPFS workspace mounted through a
`showDirectoryPicker` stub. The fixture page reported
`capabilities.workspaceFiles: true`; mkdir (including recursive), create,
replace, create-only collision (`already-exists`), stale `expectedVersion`
(`conflict`), stat, exists, deletion of a file and an empty directory, and
`not-empty` for a non-empty directory all matched the contract. No tab opened
and the fixture stayed clean during the operations. A same-version pair of
writes produced one success and one `conflict`; eight 8 MiB writes filled the
64 MiB budget and the ninth returned `quota-exceeded`. Switching workspaces
disposed the old handler frame and a second workspace ran the same operations
with fresh state. The deployed template and reference code plugins still
mounted their editor frames with their existing permissions. The browser
console and page-error list were empty.

## Open Questions

None blocking. The exact quota value and per-file cap are recorded as 64 MiB and 8 MiB; they can be revisited in a later change without changing the message shapes or permission model.
