# Spec Delta

## ADDED Requirements

### Requirement: General file-operation messages

An editor handler or view frame SHALL be able to send correlated general file-operation messages in the editor and view phases. The shell SHALL validate the exact message shape, require `workspace:files`, resolve and contain the path, and reply with the matching result or `shell/error`. A missing `id`, unknown field, wrong field type, missing path, or both `text` and `bytes` SHALL be a protocol violation with no provider operation.

```text
plugin/mkdir              { path, recursive? }
shell/mkdir-result        { path }

plugin/write-file         { path, text } | { path, bytes, create?, replace?, expectedVersion? }
shell/write-result        { path, version }

plugin/delete-file        { path }
plugin/delete-directory   { path }
shell/delete-result       { path }

plugin/stat               { path }
shell/stat-result         { path, kind: 'file' | 'directory', size?, version? }
```

#### Scenario: Directory creation message

- **WHEN** a frame sends `plugin/mkdir` with a valid path and boolean `recursive`
- **THEN** the shell creates the directory and replies `shell/mkdir-result` with the normalized path

#### Scenario: Write message

- **WHEN** a frame sends `plugin/write-file` with exactly one of `text` or `bytes`
- **THEN** the shell performs the permissioned write and replies `shell/write-result` with the new version

#### Scenario: Delete messages

- **WHEN** a frame sends `plugin/delete-file` or `plugin/delete-directory` with a valid path
- **THEN** the shell removes the matching entry and replies `shell/delete-result` with the path

#### Scenario: Stat message

- **WHEN** a frame sends `plugin/stat` with a valid path
- **THEN** the shell replies `shell/stat-result` with kind and, for a file, size and version

#### Scenario: Malformed message

- **WHEN** a message omits its `id`, carries an unknown field, uses a non-string path or supplies both `text` and `bytes`
- **THEN** the shell replies `protocol-violation` and performs no provider operation

#### Scenario: Missing permission

- **WHEN** a frame without `workspace:files` sends any general file-operation message
- **THEN** the shell replies `permission-denied` and performs no provider operation

#### Scenario: Registration phase

- **WHEN** a registration frame sends a general file-operation message
- **THEN** the shell treats it as a protocol violation and changes nothing

### Requirement: Workspace-files capability negotiation

Editor and view `shell/init` SHALL carry `capabilities.workspaceFiles` as a shell support bit. An older shell omits it and a plugin SHALL treat absence as `false`. The bit SHALL NOT grant permission; the manifest's `workspace:files` is still checked on every message.

#### Scenario: New shell advertises support

- **WHEN** an editor or view frame receives `capabilities.workspaceFiles: true`
- **THEN** the plugin may offer file operations when the manifest also declares `workspace:files`

#### Scenario: Older shell omits support

- **WHEN** `capabilities.workspaceFiles` is absent
- **THEN** the plugin treats the operations as unsupported and sends no file-operation message

#### Scenario: Support is not permission

- **WHEN** `capabilities.workspaceFiles` is true but the manifest lacks `workspace:files`
- **THEN** the shell replies `permission-denied` and changes nothing

### Requirement: General file-operation limits

The shell SHALL enforce a 64-request general file-operation in-flight cap per frame, a 20-request rolling-second cap per frame, an 8 MiB per-file write cap (or lower provider maximum), and a 64 MiB live-byte write budget per plugin identity and workspace. Exceeding an in-flight or rate cap SHALL return `rate-limited` without queueing beyond the serialized mutation queue; exceeding a byte limit SHALL return `too-large` or `quota-exceeded` before writing.

#### Scenario: Too many in-flight operations

- **WHEN** a frame already has 64 general file-operation requests pending and sends another
- **THEN** the shell replies `rate-limited` without performing it

#### Scenario: Request rate

- **WHEN** a frame sends more than twenty general file-operation requests in one rolling second
- **THEN** the shell replies `rate-limited` and performs no excess operation

#### Scenario: Oversized write

- **WHEN** a write exceeds the effective per-file cap
- **THEN** the shell replies `too-large` with the actual size and the cap and writes nothing

#### Scenario: Workspace quota

- **WHEN** a write would exceed the plugin's remaining workspace write budget
- **THEN** the shell replies `quota-exceeded` and writes nothing

## MODIFIED Requirements

### Requirement: Error reporting

The shell SHALL report protocol failures as `shell/error` with a stable code from `unsupported-message`, `unsupported-version`, `protocol-violation`, `timeout`, `loading-failed`, `permission-denied`, `not-found`, `not-a-file`, `not-a-directory`, `not-empty`, `already-exists`, `too-large`, `conflict`, `quota-exceeded`, `rate-limited`, `unsupported-topic` or `internal`, SHALL include a user-safe message at most, and SHALL NOT expose stack traces, provider text or paths outside the requested scope.

#### Scenario: Reserved path

- **WHEN** a handler requests `/exo.json`
- **THEN** the error code is `permission-denied` and the message contains no content or metadata from the file

#### Scenario: Internal failure

- **WHEN** the provider fails for an unexpected reason
- **THEN** the plugin receives `internal` and the provider's message stays in the shell log

#### Scenario: Unsupported local topic

- **WHEN** a handler publishes or subscribes to a malformed local topic
- **THEN** the plugin receives `unsupported-topic` with a message naming the expected `local/<name>` form

#### Scenario: Existing new-file target

- **WHEN** a create request targets an existing file
- **THEN** the plugin receives `already-exists` with a message and the existing file is unchanged

#### Scenario: Non-empty directory removal

- **WHEN** a plugin asks to delete a non-empty directory
- **THEN** the plugin receives `not-empty` and no entry is removed

#### Scenario: Write quota exceeded

- **WHEN** a general write would exceed the workspace write budget
- **THEN** the plugin receives `quota-exceeded` and the target is unchanged
