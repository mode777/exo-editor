# Proposal

## Why

Plugins can read workspace files and save the document the shell opened for them, but they cannot create directories, replace an existing file, delete files, or inspect a path without opening it. `plugin/request-new-file` is user-mediated and create-only, so a plugin cannot maintain derived workspace data such as a `.tenon/` cache. General workspace file operations close that gap while keeping every path inside the workspace and every mutation under a separate, visible permission.

## What Changes

- Add the `workspace:files` permission. It is separate from `workspace:write` (open-document saves, `requestNewFile`) and requires `workspace:read`; it does not grant either existing write path.
- Add permissioned, workspace-relative operations for plugins:
  - `mkdir(path, { recursive?: boolean })`
  - `writeFile(path, text | bytes, { create?, replace?, expectedVersion? })` with one all-or-nothing replacement and conflict detection
  - `deleteFile(path)` and empty `deleteDirectory(path)`; no recursive delete
  - `stat(path)` and `exists(path)`; `readFile` and `listDirectory` remain unchanged
- Add correlated protocol messages and a `capabilities.workspaceFiles` support bit. Written files never open a tab, mark a document dirty, or use the Save As dialog.
- Enforce an 8 MiB per-file write cap and a 64 MiB per-plugin, per-workspace live-byte write budget, with `too-large` and `quota-exceeded`. Serialize mutations per plugin so quota accounting and concurrent writes are deterministic.
- Deny traversal, host-absolute paths, symlink escapes reported by the platform, and `/exo.json` / `/.exo/**`. `/` means the workspace root, never the host filesystem root.
- Emit `workspace/file-changed` for successful plugin writes, directory creation and deletion, plus external changes the shell already observes. Existing open-document handlers receive the targeted `shell/file-changed` notice.
- Update the manifest consent copy to disclose that the plugin can create, replace and delete workspace files, and include the permission in the existing sorted-permission fingerprint so adding it re-prompts.
- Document the security tradeoff: this is a broad write permission over every non-reserved workspace path, not a cache-specific API. SDK `1.12.0`, shell `0.14.0`; protocol `1`, manifest schema `1`.

**BREAKING**: none for existing plugins. Adding `workspace:files` to a manifest is a new permission and therefore a new consent fingerprint; a shell without it reports `incompatible-engine` when the manifest's `engines.exo` range excludes that shell.

## Capabilities

### New Capabilities

- `plugin-workspace-files`: permissioned plugin file operations, path and reserved-path rules, write modes, delete/stat semantics, quota limits, change notification, lifecycle and the security tradeoff.

### Modified Capabilities

- `plugin-protocol`: new correlated messages, `capabilities.workspaceFiles`, error mapping, rate/concurrency limits and the no-tab/no-dirty rule.
- `plugin-manifest`: permission vocabulary and consent disclosure for `workspace:files`.
- `plugin-sdk`: typed `mkdir`, `writeFile`, `deleteFile`, `deleteDirectory`, `stat` and `exists` helpers, local preflights and compatibility rules.
- `plugin-events`: successful plugin mutations are a `workspace/file-changed` producer for subscribers; existing external-change observation is unchanged.
- `plugin-authoring`: the author guide and skill cover file operations and the broad-write tradeoff.
- `workspace-access`: the error taxonomy adds `not-empty` for non-recursive directory removal.

## Impact

- Shell: frame session message routing, a file-operation broker with per-plugin serialization and quota state, handler/view capability advertisement, manifest permission parsing, consent copy, event publication and workspace teardown.
- SDK: additive client methods and types, version `1.12.0`.
- Manifest schema: permission enum and max item count; no new fields.
- Contracts: `plugin-protocol.md`, `plugin-manifest.md`, `plugin-sdk.md`, `events.md` and `workspace-api.md`.
- Guide, security review, changelog, roadmap post-layer note and version pins.
- Tests: permission denial, reserved/traversal/host-absolute paths, create/replace/conflict, delete/empty-directory, quota/`too-large`, queued concurrent writes, workspace switch reset, SDK conformance and deployed acceptance.
