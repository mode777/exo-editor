# Spec Delta

## ADDED Requirements

### Requirement: File-operation helper surface

`EditorClient` and `ViewClient` SHALL expose `mkdir(path, { recursive? })`, `writeFile(path, text | bytes, { create?, replace?, expectedVersion? })`, `deleteFile(path)`, `deleteDirectory(path)`, `stat(path)` and `exists(path)`. Each helper SHALL send one correlated message and SHALL resolve from the matching result or reject with the shell's stable error code.

#### Scenario: Editor surface

- **WHEN** an editor client is initialized on a supporting shell
- **THEN** its methods include the six file-operation helpers and existing read/save methods keep their behavior

#### Scenario: View surface

- **WHEN** a view client is initialized on a supporting shell
- **THEN** it exposes the same six helpers and no save or dirty method

#### Scenario: View path rule

- **WHEN** a view calls a file-operation helper with a relative path
- **THEN** the SDK rejects locally with `permission-denied` and sends no message

### Requirement: File-operation preflights

Each file-operation helper SHALL preflight `capabilities.workspaceFiles`, `workspace:files`, and the local shape of its input before sending any message. It SHALL reject an oversized write, both `create` and `replace` set to `false`, both `text` and `bytes`, or a non-string path with the appropriate local error.

#### Scenario: Capability and permission preflight

- **WHEN** `capabilities.workspaceFiles` is absent or the manifest lacks `workspace:files`
- **THEN** the SDK rejects locally with `unsupported-message` or `permission-denied`, sends no message and leaves other requests untouched

#### Scenario: Text and bytes

- **WHEN** `writeFile()` receives a string, an `ArrayBuffer` or an `ArrayBufferView`
- **THEN** the SDK sends one `text` or `bytes` field, encodes text as UTF-8 and copies bytes without transforming them

#### Scenario: Write options

- **WHEN** `writeFile()` receives `create`, `replace` or `expectedVersion`
- **THEN** the SDK sends only the supplied options and rejects locally when both `create` and `replace` are `false`

#### Scenario: Oversized write

- **WHEN** the content exceeds 8 MiB
- **THEN** the SDK rejects locally with `too-large` naming the actual size and the cap, and sends no message

### Requirement: File-operation result semantics

`writeFile()` SHALL resolve `{ path, version }`, `mkdir()` and the delete helpers SHALL resolve the normalized path, `stat()` SHALL resolve `{ path, kind, size?, version? }`, and `exists()` SHALL resolve a boolean. `exists()` SHALL resolve `false` only for `not-found` and SHALL reject every other failure.

#### Scenario: Write resolves the new version

- **WHEN** `writeFile()` succeeds
- **THEN** it resolves `{ path, version }` from `shell/write-result` and updates no editor metadata or dirty state

#### Scenario: Directory helpers

- **WHEN** `mkdir()` or `deleteDirectory()` succeeds
- **THEN** it resolves with the normalized path and treats a non-empty directory as the shell's `not-empty` error

#### Scenario: Delete file

- **WHEN** `deleteFile()` succeeds
- **THEN** it resolves with the normalized path and does not treat a directory target as success

#### Scenario: Stat and exists

- **WHEN** `stat()` targets an existing file or directory
- **THEN** it resolves the minimal stat shape; `exists()` resolves `true`, and a missing path makes `exists()` resolve `false` instead of rejecting

#### Scenario: Non-absence failure

- **WHEN** `stat()` or `exists()` receives `permission-denied`, `unsupported` or `internal`
- **THEN** both helpers reject with that code

### Requirement: File-operation client compatibility

The file-operation helpers SHALL be an additive SDK minor `1.12.0`; the protocol major, manifest schema and existing client methods SHALL remain unchanged. A shell that omits `capabilities.workspaceFiles` SHALL be treated as unsupported, and a stored consent from a plugin without `workspace:files` SHALL remain valid.

#### Scenario: Older shell keeps working

- **WHEN** a plugin built with the file-operation helpers runs on a shell that omits `capabilities.workspaceFiles`
- **THEN** each helper rejects locally with `unsupported-message` and the plugin's existing read, save and event behavior is unchanged

#### Scenario: Version axes

- **WHEN** the helpers ship
- **THEN** the SDK version is `1.12.0`, the protocol major stays `1`, the manifest `schemaVersion` stays `1`, and no existing method changes meaning

#### Scenario: No accidental permission

- **WHEN** an SDK consumer does not declare `workspace:files`
- **THEN** the SDK sends no file-operation message and the plugin's consent fingerprint is unchanged
