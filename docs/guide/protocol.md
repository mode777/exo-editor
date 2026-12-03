# Protocol

The shell and a plugin talk over one versioned `postMessage` channel. The
normative messages, payloads, limits, error codes and ordering rules live in
[`docs/contracts/plugin-protocol.md`](../contracts/plugin-protocol.md). The
plugin SDK implements this page; read it when debugging or writing your own
client.

## Three frames, one plugin

1. **Controller frame.** The shell mounts `runtime.entry` from the manifest as a
   hidden iframe. It appends `exo-host`, `exo-mode=register` and `exo-session` to
   the fragment.
2. The controller sends `plugin/ready` with the protocol version and echoes the
   session id. The shell answers with `shell/init` (workspace metadata, theme,
   locale, permissions, limits and settings; no file content).
3. The controller declares editors, panels and content views with
   `plugin/register`, then `plugin/register-complete`. The shell answers with
   `shell/register-ack` and removes the controller frame after the
   acknowledgement.
4. **Handler frame.** When a matching file opens, the shell mounts
   `contributes.fileEditors[].entry` with `exo-mode=editor` and a new session.
   It sends metadata only in `shell/init`. The handler asks for bytes with
   `plugin/request-file`; content crosses only in the reply.
5. **View frame.** When a registered panel is first revealed, or a content view
   opens a tab, the shell mounts its entry with `exo-mode=view` and a new session.
   `shell/init` carries a `view` block and no file. A view shares reads,
   listings, the picker and events, and has no save or dirty state.

Each frame has its own session id. A message from a different window, a different
origin, or a missing or wrong session echo is dropped. A same-origin plugin runs
in an opaque origin, so its reported origin is `"null"`; identity is the frame
instance plus the session echo, not the origin string.

## The handler loop

- Read: `plugin/request-file` with a path and `'utf8'` or `'binary'`. The shell
  resolves relative paths against the open file, enforces the workspace root,
  reserved paths and the advertised size caps, and answers with
  `shell/file-content` or `shell/error`.
- Select files: `plugin/request-files` asks the shell to open its workspace file
  picker. Check `capabilities.filePicker` first; `capabilities.requestFiles`
  alone is the older read permission bit and does not prove support. The reply
  is `shell/files-selected` with selected paths or `[]` on cancel; it contains no
  content. Read each path with `plugin/request-file`. The picker is available
  only to an active, visible frame that is focused or the target of a live
  command invocation; an older shell answers `unsupported-message`, so keep a
  manual path-entry fallback.
- List: `plugin/request-list` asks for one directory level and requires the
  manifest's `workspace:list` permission. Check
  `capabilities.directoryListing` first; absence means an older shell. The reply
  is `shell/list-result` with at most 1,000 entries sorted directories first and
  an opaque `nextCursor` when more remain. Entries carry `path`, `kind` and, for
  files, `size`; no content, `mtime`, version or handle. Later pages come from a
  stable snapshot, so re-list without a cursor to observe new files. A file path
  returns `not-a-directory`, a missing directory `not-found`, and a malformed or
  expired cursor also `not-found`.
- Create: `plugin/request-new-file` asks the shell to create one file from text or
  exact bytes. Check `capabilities.createFile` first and declare
  `workspace:write`. Send exactly one of `text` or `bytes`; `suggestedName` and
  `directory` are hints. The shell opens a Save As dialog, writes create-only and
  replies `shell/new-file-result { path, version }` or `{ cancelled: true }`.
  `already-exists` keeps the dialog open; `too-large` names the 8 MiB limit.
  Only an active, visible frame that is focused or the target of a live command
  invocation may ask, and only one dialog exists per shell. The shell does not
  open the file; call `open-file` if that is useful.
- Files: `plugin/mkdir`, `plugin/write-file`, `plugin/delete-file`,
  `plugin/delete-directory` and `plugin/stat` are the general workspace
  operations. They require `workspace:files` and
  `capabilities.workspaceFiles`; a view must use `/`-rooted paths. A write is
  create/replace by default, maps `expectedVersion` to the conditional write and
  never opens a tab or changes dirty state. Deleting a directory is
  non-recursive and reports `not-empty`. The shell caps a write at 8 MiB and a
  plugin at 64 MiB of live bytes per workspace. See [workspace files](./files.md)
  and the [protocol contract](../contracts/plugin-protocol.md#524-general-workspace-file-operations).
- Dirty: the plugin reports `plugin/dirty`. The shell never infers it from
  content.
- Save: the shell sends `shell/request-save`; the handler replies with
  `plugin/save-content` carrying the current text or bytes. The shell writes with
  `ifVersion` and answers `shell/save-result`. A conflict leaves the tab dirty
  and the newer disk content in place.
- Save intent: `plugin/request-save` is an id-less notification that the user
  wants to save. It carries no content and no version; the normal shell-initiated
  round trip still does the write.
- Undo/redo: `shell/undo` and `shell/redo` are id-less shell notifications.
  Apply each to your own history and report the resulting dirty state. They carry
  no content and expect no reply; the shell keeps no history or availability
  state. A visible editor must also bind the keys inside its own frame, because
  keyboard events there do not reach the shell.
- External change: `shell/file-changed` tells the handler that the file changed,
  was deleted or was renamed. Do not silently replace a dirty buffer; the shell
  also owns its own notice.
- Dispose: the shell sends `shell/dispose`, waits for `plugin/dispose-ack` up to
  the contract limit and removes the frame. A closed frame accepts no later
  messages.

## Panels, content views and intents

A view frame (`exo-mode=view`) gets `{ view: { kind, id, title, instanceId,
location?, payload?, openedBy? }, activeContentView, activeEditor }` instead of a
file. `location` is `primary`, `secondary` or `bottom`. A panel is mounted on its
first reveal and retained hidden; only the active bottom tab mounts a frame. A
content view is one frame per open tab. A content view may receive a 64 KiB JSON
payload, and `openedBy` when another plugin opened it. The payload is data, not
content and not a channel back: the opener only receives `shell/open-result`.
`activeEditor` is `{ pluginId, path, instanceId }` when the active tab is a file
handled by an editor of the same plugin, otherwise `null`; it is metadata only.

Both editor and view frames can ask the shell to navigate or change layout:

```text
plugin/open-file      { path }                                  // workspace:read
plugin/open-view      { pluginId?, viewId, instanceKey?, payload? }
plugin/request-panel  { panel, action: 'show' | 'hide' | 'toggle' }
shell/open-result     { ok: true }
shell/panel-result    { panel, open }
```

The frame must be visible and active, and a view must use a `/`-rooted path for
`open-file`. Reserved paths are denied, content-view payloads are capped at
64 KiB, and each frame gets ten intents per rolling second. `request-panel`
only addresses the caller's own registered panels. See the
[protocol contract](../contracts/plugin-protocol.md#56-navigation-and-panel-intents).

## Commands

The shell delivers a user-invoked command to a live frame of your plugin:

```text
shell/command          { command, args?: { path, kind } }   // carries an id
plugin/command-result  { ok: true } | { ok: false, message? } // replyTo = that id
```

An editor action goes to the active document's handler; a panel or content-view
command reveals or opens that surface first. Explorer invocations carry the
selected path and kind. While that invocation is live, the target frame may open
the picker or the Save As dialog even if it does not own DOM focus; the grant
ends with the result or timeout, applies to no other frame, and does not move
focus. Answer every invocation within ten seconds with exactly one result; the
shell logs a timeout and keeps the frame mounted. The shell allows one in-flight
invocation per command, five per plugin and a five-second cooldown. See the
[protocol contract](../contracts/plugin-protocol.md#561-commands).

## Events

If the manifest has `events:subscribe`, the handler can subscribe to the v1
topics. The catalog, payloads, sequence numbers, coalescing and queue limits are
in [`docs/contracts/events.md`](../contracts/events.md). Initial theme and
workspace state are already in `shell/init`; events carry changes, not replay.

The same permission also carries plugin-local messages. A handler sends a
correlated `plugin/publish` on a `local/<name>` topic and the shell delivers a
`shell/event` with `from` set to the publishing frame's session id to every
subscribed frame of the same plugin. For an editor frame, `from` equals the
`editor.instanceId` in its init, so a panel can accept only the active editor's
reply. Two plugins may use `local/state` independently. The shell does not
interpret the payload, keeps no history and does not route it to another plugin.
The payload limit is 1 MiB, with 100 events/s per topic and 200/s per frame.

The targeted `editor/active` topic reports `{ pluginId, active: true, path,
instanceId }` or `{ pluginId, active: false }` to the plugin's subscribed frames.
Subscribe when a panel follows the active editor; the initial value is in
`shell/init.activeEditor`.

## Errors

The shell answers a correlated request with `shell/error` and a stable code. A
plugin must not invent new codes or send content outside the save flow. The
complete vocabulary and the conditions that produce each code are in the
protocol contract's error section.

## Versioning

The envelope carries `exo: 1`; the protocol major is negotiated in the handshake.
A mismatch produces `unsupported-version` before any registration or file
message. Additive optional fields stay within protocol major 1; removing or
reinterpreting a field requires a new major. The release plan is in
[`docs/releases.md`](../releases.md).

Next: [use the SDK](./sdk.md) so you do not hand-write this flow.
