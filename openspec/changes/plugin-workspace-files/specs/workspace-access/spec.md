# Spec Delta

## MODIFIED Requirements

### Requirement: Workspace error taxonomy

The session SHALL surface failures as a `WorkspaceError` with a stable code from
`not-found`, `not-a-file`, `not-a-directory`, `not-empty`, `already-exists`,
`permission-denied`, `conflict`, `quota-exceeded`, `unsupported`, `too-large`,
`aborted` and `io`, and SHALL never expose provider messages or stack traces to a
plugin.

#### Scenario: Missing path

- **WHEN** a read targets a missing file
- **THEN** the caller receives `not-found` with the requested path and the shell renders an actionable message

#### Scenario: Non-empty directory

- **WHEN** a non-recursive directory removal targets a directory that still has children
- **THEN** the caller receives `not-empty` and no child is removed

#### Scenario: Plugin-facing mapping

- **WHEN** a workspace failure reaches a plugin
- **THEN** it arrives as a protocol error code and contains no provider text, stack trace or path outside the requested scope
