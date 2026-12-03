# Spec Delta

## MODIFIED Requirements

### Requirement: Change producers

The shell SHALL publish `workspace/file-changed` for changes observed by the
workspace watcher or its polling fallback, for its own successful writes from
either document surface, for successful plugin general file operations, and for
renames, using one observation path and no second watcher or polling loop. It
SHALL publish `theme/changed` when the active theme value changes, and
`workspace/closed` once before handler frames are disposed. It SHALL publish
`config/changed` when a plugin setting changes, after the shell-owned store
accepts the new value, and SHALL NOT publish it to another plugin. It SHALL
publish `editor/active` when the active file tab's plugin editor changes or
clears, after that handler frame is active, and SHALL NOT publish an active
event for a handler that is merely mounted in a background tab.

#### Scenario: External change is published

- **WHEN** the provider reports an external change or the focus poll observes one
- **THEN** subscribed frames receive one `workspace/file-changed` for the path

#### Scenario: Shell save is published

- **WHEN** a document saved from the shell text surface or a plugin editor writes successfully
- **THEN** subscribed frames receive `workspace/file-changed` with kind `changed` and the new version

#### Scenario: Plugin general write is published

- **WHEN** a general `writeFile` succeeds
- **THEN** subscribed frames receive `workspace/file-changed` with kind `created` or `changed` and the new version

#### Scenario: Plugin delete is published

- **WHEN** a general `deleteFile` or `deleteDirectory` succeeds
- **THEN** subscribed frames receive `workspace/file-changed` with kind `deleted`

#### Scenario: Plugin directory creation is published

- **WHEN** a general `mkdir` succeeds
- **THEN** subscribed frames receive `workspace/file-changed` with kind `created`

#### Scenario: Theme change is published

- **WHEN** the user switches the workbench theme
- **THEN** subscribed frames receive `theme/changed` with `dark`, `light` or `high-contrast`

#### Scenario: Closing a workspace

- **WHEN** the shell releases the active workspace before disposal
- **THEN** subscribed frames may receive one `workspace/closed` with `switch` or `close`

#### Scenario: No duplicate observation

- **WHEN** a shell save succeeds
- **THEN** the shell publishes from that save's result and does not also emit a second event for the same write from a watcher or poll

#### Scenario: Reserved configuration topic stays silent

- **WHEN** no plugin setting has changed in the workspace session
- **THEN** no `config/changed` event is published

#### Scenario: Configuration change is published

- **WHEN** the user changes a declared plugin setting and the shell store accepts it
- **THEN** the plugin's subscribed handler frames receive one `config/changed` with the full new values

#### Scenario: Active editor becomes ready

- **WHEN** a plugin editor for the active file tab completes its handshake
- **THEN** subscribed frames receive one `editor/active` with `active: true`, the path and the instance id, and no event is published while the handler is still mounting

#### Scenario: Active editor clears

- **WHEN** the active tab moves to a shell text file, a content view, another plugin's editor or no tab
- **THEN** the previous plugin's subscribed frames receive one `editor/active` with `active: false`

#### Scenario: Editor switch stays within one plugin

- **WHEN** the active tab moves between two files handled by the same plugin and the new handler is active
- **THEN** that plugin's subscribed frames receive `editor/active` with the new path and instance id, without a false event for the previous editor

#### Scenario: New handler is still mounting

- **WHEN** the active tab moves to a file of the same plugin whose handler has not completed its handshake
- **THEN** the previous context clears with `active: false` and the new context is published when the handler becomes ready

#### Scenario: Active editor rename is published

- **WHEN** the active file handled by a plugin is renamed
- **THEN** that plugin's subscribed frames receive `editor/active` with the new path and the same instance id

#### Scenario: Background handler is not announced

- **WHEN** a handler frame becomes active for a file tab that is not the active tab
- **THEN** no `editor/active` event is published for it

#### Scenario: Workspace switch resets the context

- **WHEN** the workspace switches
- **THEN** the event bus resets and no active-editor event from the previous workspace is delivered
