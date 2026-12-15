# Testing and troubleshooting

Use the template as the first test, then your own plugin. The shell always owns
consent and the workspace; a plugin cannot fabricate either.

## Local

```bash
npm install
npm run dev:template   # http://localhost:5175/ with CORS
npm run dev            # http://localhost:5173/exo-editor/
```

Add `http://localhost:5175/exo-manifest.json` to the workspace `exo.json` (or
install it by URL from the shell's Extensions view). Approve the same-origin/cross-origin consent
state, create a `*.template.txt` file and open it. The template editor should
read the file, report dirty, save `[template save 1]` and dispose without a
protocol error.

For the Monaco reference plugin use `npm run dev:code` and
`http://localhost:5176/exo-manifest.json` with a `.ts`, `.json` or `.md` file.

## Deployed

The release demo is [`examples/demo-workspace`](../../examples/demo-workspace/README.md).
It declares the deployed code and template plugins and includes files for both
plus the shell text surface. The recorded acceptance path is
[`docs/walkthrough.md`](../walkthrough.md).

## What to check

- Consent shows the exact origin, permissions, globs and frame-rendering
  disclosure; no iframe is mounted before approval.
- The controller registers the declared globs and completes; the frame is gone
  afterwards.
- Opening a matching file mounts one handler and content is not sent until the
  plugin asks.
- The file picker opens only from an active visible handler, returns only the
  paths the user selected, hides `exo.json`/`.exo`, and leaves reads to
  `plugin/request-file`. Cancelling returns an empty path list.
- Listing returns one directory level of `path`/`kind`/`size` entries, hides
  `exo.json`/`.exo`, paginates with `nextCursor`, and answers a file path with
  `not-a-directory` and a missing directory with `not-found`. A plugin without
  `workspace:list` receives `permission-denied` and lists nothing.
- New-file templates appear in the explorer New File menu and the palette only
  after registration, with Empty File still available; a read-only workspace
  offers none. The Save As dialog names the plugin, pre-fills the default name,
  shows the size and a bounded preview (or a binary label), writes create-only
  and keeps the dialog open on `already-exists`. Cancelling, disabling the
  plugin or switching workspaces writes nothing. A runtime request gets the path
  and version but no automatic tab.
- General workspace file operations require `workspace:files` and the support
  bit. `mkdir`/`writeFile`/`deleteFile`/`deleteDirectory`/`stat` work without a
  tab, a write opens no document and marks nothing dirty, an `expectedVersion`
  mismatch returns `conflict`, a non-empty directory returns `not-empty`, and a
  write over 8 MiB or over the 64 MiB budget returns `too-large` or
  `quota-exceeded`. Switching workspaces resets quota and tracked paths.
- Dirty state reaches the tab, Save writes exact text or bytes, a conflict
  leaves the buffer and disk intact.
- Undo and redo reach the active writable plugin handler from the Edit menu, the
  palette and `Ctrl/Cmd+Z` / `Ctrl/Cmd+Shift+Z` / `Ctrl/Cmd+Y` while the shell
  owns focus. A hidden handler works, the buffer changes, and dirty follows the
  saved-text comparison. The shell textarea keeps native undo, and a visible
  frame keeps its own in-frame keys without a second undo.
- An external change is visible and does not silently replace a dirty buffer.
- The visible plugin page follows the shell theme: toggling dark/light updates
  the background, text, inputs, focus ring, selection and scrollbars without
  reopening the file, and the editor library's own theme maps `high-contrast`.
- Opening a `*.png`, `*.jpg`, `*.jpeg`, `*.jfif`, `*.gif`, `*.webp`, `*.avif`,
  `*.bmp`, `*.ico` or `*.svg` file with no matching plugin editor shows a
  read-only image preview (`<img>` named for the file) and no textarea or save
  path. A matching plugin editor still takes precedence without a shell read;
  an oversized image shows the too-large no-editor state; invalid image bytes
  show an explicit decode-failure message; SVG stays inert as an image source.
- Closing the tab disposes the frame; a late save does not recreate the file.
- Disabling the plugin falls back to the shell default surface (text editor or
  image preview); for a text file the shell text surface is unchanged.
- A same-origin plugin has no storage and a cross-origin plugin keeps its own.

## Panels and editor-bound context

- Register a primary, secondary and bottom panel. The primary adds an activity
  item, the secondary appears in the view picker, and the bottom panel appears as
  a tab. Only the active bottom tab mounts an iframe; switching tabs retains the
  frame without a new handshake.
- With two files of the same plugin open, a panel that subscribes to
  `editor/active` follows the active tab. Switching to a shell text file, a
  content view, another plugin's editor or no tab produces `active: false` and
  the panel shows its empty state.
- A panel edit published on a `local/*` topic with the active `instanceId`
  reaches only that editor, becomes undoable in the editor's own history, marks
  the tab dirty and saves through the normal shell flow. The panel never gets a
  save or write method.
- A panel of another plugin, including one with the same manifest id on another
  origin, receives `activeEditor: null` and no `editor/active` event.

## Marketplace and installation

- Open Extensions from the activity bar or `Ctrl+Shift+X`. The Installed section
  reads the active workspace's `exo.json`; the Marketplace section reads the
  deployment's fixed `marketplace-sources.json` and its feeds.
- Install a catalog entry. One enabled `manifest` entry is appended to
  `exo.json`, the details tab opens, and the normal consent dialog names the
  manifest origin and capabilities. No iframe exists before approval.
- Install by URL from the same view. The field accepts the same absolute HTTPS
  or `http://localhost` URL as `exo.json`; invalid, duplicate, read-only and
  no-workspace cases explain the failure without writing.
- Disable, enable and remove from the details tab. With a dirty document the
  save/discard/cancel prompt appears first.
- A feed failure shows its error and Retry while installed rows and the URL form
  keep working. A missing source file shows the explicit empty state.
- Serve a feed whose display fields contain HTML or script text: it appears as
  literal text in the catalog and details, and no frame or script runs. A feed
  cannot install by itself; only a user action writes `exo.json`.
- Open Settings and confirm the plugin debug section still shows raw
  `exo.json`, validation issues, runtime status and the plugin log, without
  duplicating install or consent controls.

## Troubleshooting

| Symptom                                      | Likely cause                                                       | Fix                                                                               |
| -------------------------------------------- | ------------------------------------------------------------------ | --------------------------------------------------------------------------------- |
| `cors` during manifest fetch                 | Missing `Access-Control-Allow-Origin`                              | Serve the header from the manifest origin; check the exact origin and no redirect |
| `unsupported-origin`                         | Entry page is outside the manifest origin                          | Serve the page from the manifest origin                                           |
| `unsupported-version`                        | Protocol major mismatch                                            | Use the SDK's `PROTOCOL_VERSION`; do not hard-code a different major              |
| `incompatible-engine`                        | `engines.exo` excludes the shell                                   | Widen the range to the contract's shipped form                                    |
| `permission-denied` on a read                | Missing `workspace:read`/`workspace:write`, or a reserved path     | Fix the manifest; never request `exo.json` or `/.exo/**`                          |
| `not-found` / `not-a-file`                   | Wrong path or a directory                                          | Resolve relative to the open file or use an absolute workspace path               |
| `not-empty` on a directory delete            | `deleteDirectory` is non-recursive                                 | Delete the children first or leave the directory in place                         |
| `too-large`                                  | File or payload exceeds the advertised limit                       | Ask for a smaller file/range or show a no-editor state                            |
| `quota-exceeded`                             | The plugin's 64 MiB workspace write budget is exhausted            | Delete tracked files or write less data this session                             |
| `unsupported-message` on file operations     | Shell predates `workspace:files` or omits `capabilities.workspaceFiles` | Keep the prior UI and do not send the message                                |
| `timeout` in the plugin log                  | Controller never sent `ready`, or registration never completed     | Check the SDK boot path and the frame's console                                   |
| `unsupported-message` on a picker            | Shell predates `plugin/request-files` or omits `filePicker`        | Hide the picker action and fall back to manual path entry                         |
| `unsupported-message` on a listing           | Shell predates `plugin/request-list` or omits `directoryListing`   | Fall back to exact-path reads and the picker                                      |
| `permission-denied` on a listing             | Manifest lacks `workspace:list`, or the path is reserved           | Add `workspace:read` and `workspace:list`; never list `/.exo` or `/exo.json`      |
| `not-a-directory` / `not-found` on a listing | Path is a file, missing, or the cursor expired                     | List a directory, and re-list without a cursor after `not-found`                  |
| `protocol-violation`                         | Unknown message, wrong session, wrong mode or content outside save | Remove hand-written protocol code; use the SDK                                    |
| Manifest rejected with no frame              | Unknown field or invalid page                                      | Validate against the schema and the contract's field table                        |

The complete code vocabulary is in
[`docs/contracts/plugin-protocol.md`](../contracts/plugin-protocol.md#6-errors)
and [`docs/contracts/plugin-manifest.md`](../contracts/plugin-manifest.md).

## Checklist before shipping

- [ ] A clean `npm ci` builds the plugin.
- [ ] The manifest validates with [`schema/exo.schema.json`](../../schema/exo.schema.json).
- [ ] The controller registers only declared contributions and completes.
- [ ] The editor handles read, dirty, save, conflict, external change, dispose
      and a rejected read with an actionable state.
- [ ] The visible page follows the shell theme in dark and light (and maps high
      contrast when the editor library supports it) with readable contrast and a
      visible focus ring.
- [ ] The plugin does not touch storage in same-origin mode.
- [ ] A bottom panel mounts only when its tab is active, and an editor-bound
      panel follows `editor/active` without receiving a save or write method.
- [ ] General file operations use `workspace:files` only, work without opening a
      tab, surface `conflict`/`not-empty`/`too-large`/`quota-exceeded` as
      documented, and reset on a workspace switch.
- [ ] A declared companion reveals on the active tab (after the handler is
      active for a file editor), hides when another surface becomes active, and
      stays hidden after a manual hide until the surface is opened or focused
      again. Reopen the surface and confirm the same frame returns.
- [ ] The plugin has no `postMessage`, envelope or handshake code outside the
      SDK.
- [ ] The deployed manifest URL works from the deployed shell.
