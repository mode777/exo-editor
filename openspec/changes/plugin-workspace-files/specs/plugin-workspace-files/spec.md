# Spec Delta

## Purpose

Gives plugins a separately consented, workspace-confined way to maintain their own files: create directories, write and replace files with conflict detection, delete files and empty directories, and inspect paths without opening them.

## ADDED Requirements

### Requirement: Separate workspace-files permission

The shell SHALL require the manifest permission `workspace:files` for every general file operation, SHALL require `workspace:read` alongside it, and SHALL NOT treat `workspace:files` as `workspace:write` or vice versa. A plugin without `workspace:write` SHALL NOT gain open-document saves or `plugin/request-new-file`; a plugin without `workspace:files` SHALL NOT gain directory creation, general writes, deletion or path stats.

#### Scenario: Permission is required

- **WHEN** a frame without `workspace:files` sends a general file operation
- **THEN** the shell replies `permission-denied`, performs no provider operation and logs the denial with the plugin id

#### Scenario: Saves stay separate

- **WHEN** a plugin declares `workspace:files` but not `workspace:write`
- **THEN** it can use the general file operations but has no Save action, no `plugin/request-save` write and no `plugin/request-new-file`

#### Scenario: General writes stay separate

- **WHEN** a plugin declares `workspace:write` but not `workspace:files`
- **THEN** it can save its open document and request a new file, but every general file operation fails with `permission-denied`

#### Scenario: Read is required

- **WHEN** a manifest declares `workspace:files` without `workspace:read`
- **THEN** manifest validation fails with `invalid-manifest` and no frame is mounted

#### Scenario: Read-only workspace

- **WHEN** the workspace session is not writable and a frame with `workspace:files` sends a mutation
- **THEN** the shell replies `permission-denied` and writes nothing

### Requirement: Workspace path resolution

Every general file operation SHALL resolve its input through the same normalization and containment rules as reads. An editor SHALL resolve a relative path against its document directory; a view SHALL use a `/`-rooted workspace path. `/` SHALL always mean the workspace root, never the host filesystem root.

#### Scenario: Relative editor path

- **WHEN** a handler for `/notes/today.md` creates `./cache/index.json`
- **THEN** the operation targets `/notes/cache/index.json` after normalization

#### Scenario: View path

- **WHEN** a view sends `/cache/index.json`
- **THEN** the operation targets `/cache/index.json` inside the workspace

#### Scenario: Traversal

- **WHEN** a request contains `..` or resolves outside the workspace root
- **THEN** the shell replies `permission-denied` and performs no provider operation

#### Scenario: Host-absolute form

- **WHEN** a request contains a URL, a drive letter, a UNC path or a backslash separator
- **THEN** the shell rejects it with `permission-denied` instead of treating it as a workspace path

#### Scenario: Symlink escape

- **WHEN** the provider reports that a resolved target escapes the picked workspace tree
- **THEN** the shell replies `permission-denied` and performs no operation

### Requirement: Reserved path denial

The shell SHALL reject every general file operation that targets `/exo.json`, `/.exo` or any path under `/.exo/` after normalization and case-folding, independently of provider permissions, and SHALL log the denial with the plugin id.

#### Scenario: Reserved path

- **WHEN** any general file operation targets `/exo.json`, `/.exo` or a path under `/.exo/`
- **THEN** the shell replies `permission-denied`, changes nothing and logs the denial

#### Scenario: Case-insensitive reserved path

- **WHEN** the provider is case-insensitive and the request targets `EXO.JSON` or `.EXO/cache`
- **THEN** it is treated as reserved and denied

### Requirement: Path stat and existence

The shell SHALL expose `stat(path)` returning only the normalized workspace path, kind, file size and opaque content version, and `exists(path)` returning a boolean. A missing path SHALL make `exists` resolve `false`; every other failure SHALL reject. Neither operation SHALL return content, a handle, a `File` or a `Blob`.

#### Scenario: Existing file

- **WHEN** a plugin stats an existing file
- **THEN** it receives `{ path, kind: 'file', size, version }` and no content

#### Scenario: Existing directory

- **WHEN** a plugin stats an existing directory
- **THEN** it receives `{ path, kind: 'directory' }` with no file size or content version

#### Scenario: Missing path

- **WHEN** a plugin stats a missing path
- **THEN** `stat` rejects with `not-found` and `exists` resolves `false`

#### Scenario: Other failures are not absence

- **WHEN** `exists` hits `permission-denied`, `unsupported` or `internal`
- **THEN** it rejects with that code instead of reporting `false`

#### Scenario: No content leak

- **WHEN** a stat reply is inspected
- **THEN** it contains no `mtime`, content, handle, `File`, `Blob` or path outside the workspace

### Requirement: Directory creation

The shell SHALL expose `mkdir(path, { recursive?: boolean })`. Without `recursive`, a missing parent SHALL fail with `not-found`; with `recursive: true`, the shell SHALL create missing parents. An existing directory SHALL fail with `already-exists`, and a file in the way SHALL fail with `not-a-directory`. The workspace root SHALL NOT be created, removed or replaced.

#### Scenario: Single directory

- **WHEN** a plugin creates `/cache` and its parent exists
- **THEN** the directory is created and `workspace/file-changed` reports `created`

#### Scenario: Recursive creation

- **WHEN** a plugin calls `mkdir('/cache/generators/v1', { recursive: true })` and `/cache` is missing
- **THEN** every missing parent is created and the call succeeds

#### Scenario: Missing parent without recursion

- **WHEN** a plugin creates `/cache/generators` without `recursive` and `/cache` is missing
- **THEN** the call fails with `not-found` and creates nothing

#### Scenario: Existing directory

- **WHEN** the target directory already exists
- **THEN** the call fails with `already-exists` and leaves it unchanged

#### Scenario: File in the way

- **WHEN** a parent segment is a file
- **THEN** the call fails with `not-a-directory` and creates nothing

### Requirement: Write modes

The shell SHALL expose `writeFile(path, text | bytes, { create?, replace?, expectedVersion? })`. `create` and `replace` SHALL default to `true`; a request with both `false` SHALL be a protocol violation. A missing target SHALL require `create`, an existing target SHALL require `replace`, and text SHALL be UTF-8 while bytes stay unchanged.

#### Scenario: Create and replace defaults

- **WHEN** a plugin writes `/cache/index.json` with no options and the file does not exist
- **THEN** the file and any missing parent directories are created and the reply carries the new version

#### Scenario: Replace an existing file

- **WHEN** a plugin writes an existing path with default options
- **THEN** the new bytes replace the old bytes and the previous version is no longer current

#### Scenario: Create-only

- **WHEN** a plugin writes with `{ create: true, replace: false }` and the target exists
- **THEN** the write fails with `already-exists` and the target is unchanged

#### Scenario: Replace-only

- **WHEN** a plugin writes with `{ create: false }` and the target is missing
- **THEN** the write fails with `not-found` and creates nothing

#### Scenario: Directory target

- **WHEN** the target is an existing directory
- **THEN** the write fails with `not-a-file` and writes nothing

#### Scenario: Invalid flags

- **WHEN** a request sets both `create` and `replace` to `false`, or carries both `text` and `bytes`
- **THEN** the shell replies `protocol-violation` and performs no write

#### Scenario: No tab or dirty state

- **WHEN** a general write succeeds
- **THEN** the shell opens no tab, marks no document dirty and uses no Save As dialog

### Requirement: Atomic replacement and conflicts

A write SHALL be one all-or-nothing provider write. The shell SHALL NOT delete the target first, SHALL map `expectedVersion` to the provider's conditional write, SHALL fail with `conflict` on a version mismatch, and SHALL leave the previous bytes visible when any step fails.

#### Scenario: Version conflict

- **WHEN** a plugin writes with `expectedVersion` equal to an older version
- **THEN** the write fails with `conflict`, the newer bytes stay visible and no partial content is written

#### Scenario: Missing versioned target

- **WHEN** `expectedVersion` is supplied but the target does not exist
- **THEN** the write fails with `not-found` even if `create` is `true`

#### Scenario: No delete window

- **WHEN** a replacement is in progress
- **THEN** the target is never removed before the new content is committed and a failed write leaves the old file readable

#### Scenario: Concurrent same-version writes

- **WHEN** two writes with the same `expectedVersion` race for one path
- **THEN** exactly one commits and the other fails with `conflict`

### Requirement: File and empty-directory deletion

The shell SHALL expose `deleteFile(path)` for files and `deleteDirectory(path)` for empty directories. `deleteFile` SHALL reject a directory with `not-a-file`. `deleteDirectory` SHALL reject a file with `not-a-directory`, SHALL reject a non-empty directory with `not-empty`, and SHALL NOT delete recursively. A missing target SHALL fail with `not-found`, and the workspace root SHALL fail with `permission-denied`.

#### Scenario: Delete a file

- **WHEN** a plugin deletes an existing file
- **THEN** the file is removed and `workspace/file-changed` reports `deleted`

#### Scenario: Delete an empty directory

- **WHEN** a plugin deletes an empty directory
- **THEN** the directory is removed and the change is reported

#### Scenario: Non-empty directory

- **WHEN** a plugin deletes a directory that still has children
- **THEN** the call fails with `not-empty` and no child is removed

#### Scenario: Wrong kind

- **WHEN** `deleteFile` targets a directory or `deleteDirectory` targets a file
- **THEN** the call fails with `not-a-file` or `not-a-directory` respectively and nothing is removed

#### Scenario: Root deletion

- **WHEN** a request targets `/`
- **THEN** the call fails with `permission-denied` and the workspace is unchanged

### Requirement: Per-file write cap

The shell SHALL reject a general write larger than 8 MiB, or a lower provider `maxFileSize` when advertised, with `too-large` naming the actual size and the cap, before any bytes are written.

#### Scenario: Oversized file

- **WHEN** one write is larger than the effective per-file cap
- **THEN** the shell replies `too-large` with the actual size and the cap, and writes nothing

#### Scenario: Provider cap is lower

- **WHEN** the provider advertises a `maxFileSize` below 8 MiB and the write exceeds it
- **THEN** the provider's limit is used and the write fails with `too-large`

#### Scenario: Boundary size

- **WHEN** a write is exactly the effective cap
- **THEN** it is accepted, subject to the workspace budget

### Requirement: Workspace write budget

The shell SHALL enforce a 64 MiB live-byte write budget per plugin identity and workspace session with `quota-exceeded`. The budget SHALL count the current bytes of files the plugin created or replaced through these operations, adjust by the size delta on replacement, release bytes when the plugin deletes a tracked file, and reset on workspace switch. The shell SHALL reserve budget before writing so concurrent operations cannot overspend it.

#### Scenario: Quota exhaustion

- **WHEN** a write would take the plugin's tracked live bytes above 64 MiB
- **THEN** the shell replies `quota-exceeded`, writes nothing and leaves the previous files unchanged

#### Scenario: Replacement adjusts usage

- **WHEN** a plugin replaces a 1 MiB file with 3 MiB of content
- **THEN** its tracked usage grows by 2 MiB rather than 3 MiB

#### Scenario: Deletion releases usage

- **WHEN** a plugin deletes a file it previously wrote
- **THEN** its tracked usage drops by that file's current size

#### Scenario: Failed write reserves nothing

- **WHEN** a write fails with `conflict`, `too-large` or a provider error
- **THEN** the reserved bytes are released and later writes are not penalized

#### Scenario: Quota resets on workspace switch

- **WHEN** the user switches to another workspace and back
- **THEN** the plugin starts with a fresh 64 MiB budget and no paths from the previous session

#### Scenario: Concurrent reservation

- **WHEN** two simultaneous writes together exceed the remaining budget
- **THEN** at most one reserves the remaining bytes and the other fails with `quota-exceeded`

### Requirement: Mutation serialization and concurrent writes

The shell SHALL serialize mutating general file operations per plugin identity within one workspace, while allowing stats to proceed. Two writes that carry the same `expectedVersion` SHALL resolve in order: the first succeeds and the next fails with `conflict`; quota accounting SHALL NOT double-count either write.

#### Scenario: Same-version race

- **WHEN** two frames of one plugin write the same path with the same `expectedVersion`
- **THEN** exactly one write succeeds and the other fails with `conflict`

#### Scenario: Quota race

- **WHEN** two concurrent writes would together exceed the remaining budget
- **THEN** at most one reserves the remaining bytes and the other fails with `quota-exceeded`

#### Scenario: Stat during mutation

- **WHEN** a stat is requested while a write is queued
- **THEN** the stat is not blocked behind the write queue and observes a complete version

### Requirement: Plugin mutation events

The shell SHALL emit a coalesced `workspace/file-changed` event for every successful general mutation: `created` for a new file or directory, `changed` for a replacement, and `deleted` for a removed file or directory. It SHALL send the targeted `shell/file-changed` notice to any open handler whose document changed.

#### Scenario: Plugin write is published

- **WHEN** a general write succeeds
- **THEN** subscribed frames receive `workspace/file-changed` with the path and new version

#### Scenario: Plugin delete is published

- **WHEN** a general delete succeeds
- **THEN** subscribed frames receive `workspace/file-changed` with kind `deleted`

#### Scenario: Open document is informed

- **WHEN** a general operation changes a file that another handler has open
- **THEN** that handler receives `shell/file-changed` and decides whether to reload

### Requirement: External change scope

The shell SHALL continue to emit `workspace/file-changed` for external changes it observes through the provider watcher or open-document refresh. Because the folder provider remains poll-based, the shell SHALL NOT claim live whole-tree external watching or notify a plugin about a file that is neither open nor refreshed.

#### Scenario: External change is still reported

- **WHEN** the shell observes an external change through its existing watcher or focus refresh
- **THEN** it publishes `workspace/file-changed` exactly as before

#### Scenario: Unobserved external change is not claimed

- **WHEN** the provider cannot watch and a file is neither open nor refreshed
- **THEN** the shell publishes nothing and does not report the change as observed

### Requirement: Workspace-switch isolation

All general file-operation state, including queued mutations, in-flight writes, quota usage and tracked paths, SHALL belong to one workspace generation. A workspace switch SHALL abort or drop pending operations, settle their replies without a late write, and start the next workspace with empty state.

#### Scenario: Switch during a write

- **WHEN** the user switches workspaces while a general write is in flight
- **THEN** the old operation settles without mutating the new workspace and the old frame is disposed before the session is released

#### Scenario: Switch during quota accounting

- **WHEN** a workspace switch happens after a write reserved quota but before it settled
- **THEN** the reservation and tracked paths are discarded with the old generation

#### Scenario: No late reply

- **WHEN** an operation from the old workspace resolves after the switch
- **THEN** the shell drops it and sends no reply into the new workspace

### Requirement: Workspace-files consent

The first-grant consent prompt SHALL disclose that `workspace:files` lets the plugin create, replace and delete workspace files outside the open-document save flow and the Save As dialog, and SHALL include the permission in the sorted-permission consent fingerprint.

#### Scenario: Consent names the broad write

- **WHEN** a manifest declaring `workspace:files` is shown for the first time
- **THEN** the prompt states that the plugin can create, replace and delete workspace files without opening them

#### Scenario: Adding the permission re-prompts

- **WHEN** an already-approved plugin adds `workspace:files`
- **THEN** its sorted permission input changes, the fingerprint changes and consent is required before any frame mounts

#### Scenario: Existing permissions keep consent

- **WHEN** a plugin does not declare `workspace:files`
- **THEN** its stored consent fingerprint is unchanged

#### Scenario: Engine gate

- **WHEN** a manifest uses `workspace:files` and its `engines.exo` range excludes a shell that lacks the permission
- **THEN** that shell reports `incompatible-engine` before validating the permission vocabulary

### Requirement: Documented broad-write tradeoff

The author guide and security review SHALL state that `workspace:files` is broad write access to every non-reserved path the plugin can reach, that it is not a cache-specific API or trust signal, and that the plugin remains untrusted while the shell enforces path, reserved-path and quota rules.

#### Scenario: Security review names the risk

- **WHEN** the security review is inspected for the new permission
- **THEN** it records that a plugin can modify any workspace file it can reach and names the path, reserved-path and quota controls that remain

#### Scenario: No special cache API

- **WHEN** the feature is inspected for a plugin cache namespace, cache quota or cache lifecycle
- **THEN** none exists; the general file operations are the only new surface and `.tenon/` is an ordinary workspace directory
