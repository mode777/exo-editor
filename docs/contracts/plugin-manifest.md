# Plugin Manifest Contract (v1)

Status: ratified by the OpenSpec change `define-core-contracts`. Normative
requirements are mirrored in `openspec/specs/plugin-manifest/spec.md`. The
authoritative shape of both files is the shared JSON Schema at
[`schema/exo.schema.json`](../../schema/exo.schema.json); this document adds the
semantic rules a schema cannot express (duplicates, origins, containment,
engine compatibility).

## 1. Purpose

A workspace declares plugins in `exo.json`. Each entry points at a cross-origin
`exo-manifest.json`. The shell validates the manifest, shows it to the user with
the exact origin, and only then loads any code. The manifest is the complete
capability declaration; nothing is inferred from the entry page.

## 2. `exo.json`

Location: workspace root, exact name, case-sensitive where the provider is.

```json
{
  "schemaVersion": 1,
  "plugins": [
    {
      "manifest": "https://plugins.example.com/monaco/exo-manifest.json",
      "enabled": true
    }
  ]
}
```

| Field | Type | Required | Rules |
| --- | --- | --- | --- |
| `schemaVersion` | number | yes | Must be `1`. Unknown versions are reported, not guessed. |
| `plugins` | array | yes | May be empty. Maximum 50 entries. |
| `plugins[].manifest` | string | yes | Absolute `https` URL (or `http://localhost`). No credentials, no fragment. |
| `plugins[].enabled` | boolean | no | Default `true`. A disabled plugin is listed in Extensions and never loaded. |

Rules:

- Unknown top-level or entry fields are rejected, so a typo cannot silently
  disable a plugin.
- Duplicate manifest URLs are rejected. This is a semantic check across entries,
  not something the JSON Schema can express.
- `exo.json` is shell-only. No plugin message can read or write it. The
  Extensions view and the settings raw editor rewrite it as canonical 2-space
  JSON; formatting and key order are not preserved (D8).
- `exo.json` is strict JSON. Comments and trailing commas are not valid and are
  reported as `invalid-json`; the shell does not strip them. A missing file means
  "no plugins", not an error. A malformed one is surfaced as a workspace problem
  and no plugin is loaded.
- Plugin entries added after the workspace is ready are initialized immediately;
  removed entries are torn down immediately.

### 2.1 Loading and refresh

The shell reads `/exo.json` through the shell side of the workspace session when
a workspace becomes ready. It refreshes its declaration state after every shell
write and on window focus or visibility. A refresh stats the file first and does
not re-read a version that was already loaded.

- A missing file is `absent`, not an error; it means zero plugins.
- The file is capped at 256 KiB. A larger file is `too-large` and yields zero
  usable entries.
- A permission or I/O failure is `not-readable` and yields zero usable entries.
  The rest of the workspace stays usable.
- A workspace switch resets the declaration before the new workspace is ready.
  A late read from the old workspace cannot update the new one.
- Loading or refreshing the declaration performs no network request to a
  manifest URL and creates no frame.

### 2.2 Validation is all-or-nothing

The complete file is validated against the `exoFile` branch of
[`schema/exo.schema.json`](../../schema/exo.schema.json) and the semantic rules
above before any entry is used. Every failure is collected and reported; one
invalid entry disables the whole declaration, so a valid sibling is never
partially loaded. The over-limit and duplicate cases are therefore errors with
zero usable entries, not truncation or partial acceptance.

An issue has this shape:

```ts
type PluginConfigIssueCode =
  | 'invalid-json'
  | 'unsupported-version'
  | 'invalid-config'
  | 'too-many-plugins'
  | 'duplicate-manifest'
  | 'too-large'
  | 'not-readable'
  | 'conflict'

interface PluginConfigIssue {
  code: PluginConfigIssueCode
  path: '/exo.json'
  /** JSON Pointer into the file when the problem belongs to a field. */
  field?: string
  /** Zero-based plugin entry index when the problem belongs to one entry. */
  entryIndex?: number
}
```

Issues never contain raw file content, provider messages or stack traces.

The shared schema does not change when the shell implements this validation. The
shell validator mirrors the `exoFile` branch, and a unit test reads the schema and
pins the constants and shape it relies on, so the two cannot drift silently.

### 2.3 Canonical rewrite

The shell writes `exo.json` only through the workspace session and only after
validation. The canonical form is 2-space JSON with:

- `schemaVersion` before `plugins`;
- `manifest` before `enabled` in every entry;
- `enabled` written explicitly, including `true`;
- one trailing newline.

The Extensions management surface and the Settings raw editor are the only
writers. A rewrite of an already-canonical file changes only the entry or flag
the user edited. A valid but non-canonical file is normalized on its first
rewrite; the UI states that formatting and key order are not preserved. Writes
use the loaded stat version as `ifVersion`, so a stale view fails with `conflict`
rather than overwriting an external edit.

## 3. `exo-manifest.json`

```json
{
  "schemaVersion": 1,
  "id": "com.example.monaco",
  "name": "Monaco Code Editor",
  "version": "1.2.0",
  "description": "Source code editing for the Exo shell.",
  "publisher": {
    "name": "Example Corp",
    "url": "https://example.com"
  },
  "homepage": "https://example.com/monaco",
  "license": "MIT",
  "icon": "icon.png",
  "engines": { "exo": ">=0.1.0" },
  "runtime": {
    "entry": "plugin.html"
  },
  "permissions": ["workspace:read", "workspace:write", "events:subscribe"],
  "contributes": {
    "fileEditors": [
      {
        "glob": "**/*.{ts,tsx,js,jsx,json,css,md}",
        "entry": "editors/code.html",
        "label": "Code",
        "priority": 10,
        "rendering": "frame",
        "companionPanels": ["outline"]
      }
    ],
    "panels": [
      {
        "id": "outline",
        "title": "Outline",
        "icon": "list-tree",
        "location": "primary",
        "entry": "views/outline.html"
      },
      {
        "id": "inspector",
        "title": "Inspector",
        "location": "secondary",
        "entry": "views/inspector.html"
      }
    ],
    "contentViews": [
      {
        "id": "tutorial",
        "title": "Tutorial",
        "entry": "views/tutorial.html",
        "companionPanel": "inspector"
      }
    ]
  }
}
```

### Fields

| Field | Type | Required | Rules |
| --- | --- | --- | --- |
| `schemaVersion` | number | yes | Must be `1`. |
| `id` | string | yes | `^[a-z0-9][a-z0-9.-]{2,63}$`, lowercase, stable across versions. Consent and settings key on it. |
| `name` | string | yes | 1-80 characters, displayed verbatim in consent and settings. |
| `version` | string | yes | SemVer 2.0.0. Informational; consent re-prompts when it changes only if the fingerprint changes. |
| `description` | string | no | Maximum 500 characters. |
| `publisher.name` | string | yes | 1-80 characters. |
| `publisher.url` | string | no | Absolute `https` URL. |
| `homepage` | string | no | Absolute `https` URL. |
| `license` | string | no | SPDX identifier. |
| `icon` | string | no | Relative to the manifest. `https` absolute also allowed. Rendered only after validation; failures are ignored. |
| `engines.exo` | string | yes | SemVer range. The shell refuses a plugin whose range excludes its version. |
| `runtime.entry` | string | yes | Relative HTML path to the controller document, loaded as a hidden registration iframe. No query, fragment or `..` segment. Must share the manifest's origin. Its directory is the plugin root: every other page the plugin loads must be a sibling or descendant of it. |
| `permissions` | array | yes | Subset of `workspace:read`, `workspace:write`, `workspace:list`, `workspace:files`, `events:subscribe`. No duplicates. `workspace:write`, `workspace:list` and `workspace:files` require `workspace:read`. A `contributes.fileEditors` entry requires `workspace:read` or `workspace:write`; registrations from a plugin without either are rejected with `permission-denied`. `workspace:list` additionally allows one directory level per `plugin/request-list`. `workspace:files` allows general workspace mutations and stats through the file-operation messages and re-prompts an already-approved plugin when added; it neither grants nor requires `workspace:write`. |
| `contributes.fileEditors` | array | no | Maximum 20. Each entry: `glob` (required), `entry` (required, relative HTML URL for the per-document iframe, inside the plugin root), `label` (required, 1-40 chars), `priority` (integer -100..100, default 0), `rendering` (`"hidden"` or `"frame"`, default `"hidden"`), and optional `companionPanels` (1-3 panel ids; see section 3.2). Every editor entry uses the entry-resolution rules in section 4 and requires `workspace:read` or `workspace:write`. |
| `contributes.panels` | array | no | Maximum 8 across all locations. Each entry: `id` (required, `^[a-z0-9][a-z0-9.-]{0,63}$`, unique among panels), `title` (required, 1-80 chars), `icon` (optional Codicon name, 1-40 chars, `^[a-z0-9-]+$`), `location` (`"primary"`, `"secondary"` or `"bottom"`), and `entry` (required, relative HTML page inside the plugin root). See section 3.2. |
| `contributes.contentViews` | array | no | Maximum 16. Each entry: `id` (required, same id rule and unique among content views), `title` (required, 1-80 chars), `entry` (required, relative HTML page inside the plugin root), and optional `companionPanels` (1-3 panel ids) or the legacy `companionPanel` alias (one panel id). A content view opens as a read-only tab and may reveal its companions. See section 3.2. |
| `contributes.commands` | array | no | Maximum 32. Each entry: `id` (required, same id rule and unique among commands), `title` (required, 1-40 chars), optional `category` (1-40 chars), a `target` (`"activeEditor"`, `{ "kind": "panel", "id" }` or `{ "kind": "contentView", "id" }`), and optional `menus` (subset of `commandPalette`, `explorer/context`, `editor/title`; default `["commandPalette"]`). See section 3.3. |
| `contributes.newFiles` | array | no | Maximum 20. Each entry: `id` (required, same id rule and unique among templates), `label` (required, 1-40 chars), `fileName` (required, one path segment, 1-128 chars, not `exo.json` or `.exo`), optional `encoding` (`utf8` or `base64`, default `utf8`), and `content` (required, at most 64 KiB after decoding; at most 128 KiB total decoded content). See section 3.4. |
| `contributes.configuration` | object | no | Optional workspace settings declaration. `configuration.properties` is an object of at most 50 named settings, each with `type` (`boolean`, `string` or `number`), a required matching `default`, an optional `enum`, an optional `description`, and an optional `scope` that must be `workspace`. See section 3.1. |

Unknown manifest fields are rejected at every level, like unknown `exo.json`
fields. A field added by a future schema version requires that version and a new
validator; it is never ignored in v1.

### 3.1 Contributed configuration

```json
{
  "contributes": {
    "configuration": {
      "properties": {
        "editor.fontSize": {
          "type": "number",
          "default": 13,
          "description": "Font size in pixels."
        },
        "editor.theme": {
          "type": "string",
          "enum": ["auto", "dark", "light"],
          "default": "auto",
          "scope": "workspace"
        }
      }
    }
  }
}
```

`configuration` is optional. `properties` is required and holds at most 50
settings. Each key is 1-64 characters matching
`^[a-z][a-zA-Z0-9]*(?:[.-][a-zA-Z0-9]+)*$`: a lowercase first character, then
letters or digits, with single dots or dashes between segments. Unknown fields at
the configuration or setting level make the manifest invalid.

Each setting has:

| Field | Required | Rules |
| --- | --- | --- |
| `type` | yes | `boolean`, `string` or `number`. |
| `default` | yes | Must match `type`. A string is at most 4096 characters; a number must be finite. |
| `enum` | no | 1-50 unique values of the same type, containing `default`. Not allowed for `boolean`. |
| `description` | no | 1-500 characters. |
| `scope` | no | Must be `workspace`; omission means `workspace`. |

`properties: {}` is valid and declares no settings. A string default or enum value
longer than 4096 characters and a non-finite number are invalid.

Configuration declares values the user edits in shell-owned state. It is not a
capability: it does not grant workspace, event or network access and it is
**excluded from the consent fingerprint**. Values are stored by the shell keyed by
workspace and plugin identity (D11); they are never written to `exo.json` or the
workspace. The extension-details settings UI and delivery rules are in
[`plugin-settings`](../../openspec/specs/plugin-settings/spec.md) and
[`plugin-protocol.md`](./plugin-protocol.md).

### Editor rendering

`rendering` selects how the shell presents a handler frame; it is not a new
capability and never changes the sandbox or origin rules.

- `"hidden"` (the default) keeps the handler headless. The shell owns the visible
  document surface and the plugin reports content only through the protocol.
- `"frame"` asks the shell to display the handler iframe in the measured document
  area for the active tab. The tab strip, breadcrumbs, Save action and shell
  notices stay outside the frame. The frame is hidden, not disposed, while another
  tab is active.

The value is manifest metadata: no `plugin/register` message carries it, and the
shell ignores a registration that tries to change it. A hidden-to-frame change
re-prompts because frame rendering is included in the consent fingerprint below.

### 3.2 Panels and content views

`panels` and `contentViews` declare surfaces the shell may show after the
controller registers them. They follow the same entry-resolution and plugin-root
rules as editor entries: a relative HTML page beside or below the controller
entry, on the manifest origin, with no query, fragment or `..` segment.

```json
{
  "contributes": {
    "panels": [
      {
        "id": "outline",
        "title": "Outline",
        "icon": "list-tree",
        "location": "primary",
        "entry": "views/outline.html"
      },
      {
        "id": "asset-params",
        "title": "Parameters",
        "icon": "settings",
        "location": "secondary",
        "entry": "views/parameters.html"
      },
      {
        "id": "inspection",
        "title": "Inspection",
        "location": "bottom",
        "entry": "views/inspection.html"
      }
    ],
    "contentViews": [
      {
        "id": "tutorial",
        "title": "Tutorial",
        "entry": "views/tutorial.html",
        "companionPanel": "asset-params"
      }
    ]
  }
}
```

- A **panel** is a singleton view frame. A `primary` panel adds an activity-bar
  item and a left-side-bar view. A `secondary` panel adds a right-side-bar view
  reached through the shell's "Select View" picker and palette entries. A
  `bottom` panel adds a tab in the shell's bottom region; several bottom panels
  share the region as tabs, and only the active tab mounts a frame.
- A **content view** opens as a read-only tab in the document area. It has no
  file path, dirty state, Save action, close prompt or separate header row; the
  tab carries the view title, plugin name and close control. One frame belongs
  to one open tab instance.
- A **file editor** or **content view** MAY declare `companionPanels`, a list of
  one to three panel ids declared in the same manifest. The ids must be unique,
  and a contribution may bind at most one panel in each of the `primary`,
  `secondary` and `bottom` locations; any of the three locations is allowed.
  A content view MAY instead use the legacy singular `companionPanel` with one
  id; the two fields cannot be combined. A panel may be shared by several
  contributions.
- The shell reveals a content view's companions when the view opens or becomes
  the active tab. It reveals a file editor's companions only when that editor's
  tab is active and its handler is active; a mounting, failed or background
  handler reveals nothing. It hides a companion when the active surface does not
  declare it, when the editor handler clears, or when the last open content view
  closes, and it keeps a panel shared by the old and new surface visible. A
  manually hidden panel stays hidden until the next open or focus, a manual
  picker choice is ordinary panel behavior, and a user-selected panel in another
  region is never closed. Unregistered companions are skipped.
- Companion visibility is shell-derived. No new message, permission, event or
  lifecycle signal is involved, and `plugin/request-panel` is unchanged.
- Up to 8 panels and 16 content views may be declared. The controller registers
  a subset by id; an undeclared id is rejected with `not-declared`, a duplicate
  collapses into one entry, and an id becomes active only after
  `plugin/register-complete`.
- Panels mount lazily on first reveal and are retained hidden while another view
  is active; a never-revealed panel creates no iframe, and an inactive bottom
  tab creates no iframe until it becomes the active bottom tab. Content-view
  frames are created when their tab opens and are disposed when it closes, the
  plugin stops or the workspace switches. At most 10 content-view tabs may be
  open per plugin.
- A content view may receive a one-shot JSON payload of at most 64 KiB when a
  frame opens it, plus `openedBy` when another plugin is the opener. The payload
  is data, never file content, and there is no reverse channel.
- Plugins may ask the shell to open a file, open a view or show/hide/toggle one
  of their own panels through the correlated intents in
  [`plugin-protocol.md`](./plugin-protocol.md). A frame must be visible and
  active; a registration frame cannot use an intent.
- The shell names the plugin in the activity-bar title, secondary picker, bottom
  tabs and content-view chrome, so a newly added surface cannot impersonate shell
  chrome.

Panels, content views, commands and new-file templates are user-invoked
surfaces inside the already-approved root. They grant no autonomous data access
and are **excluded from the consent fingerprint**; the first-grant dialog lists
them and a later addition does not re-prompt. A manifest that adds panels or
content views should declare `engines.exo` at or above the shell that supports
them (0.3.0), one that adds commands at or above 0.4.0, one that adds
new-file templates at or above 0.5.0, one that adds `companionPanel` at or
above 0.6.0, one that uses the bottom panel location at or above 0.10.0, and one
that uses `companionPanels` or binds a companion to a primary or bottom panel at
or above 0.11.0, so an older shell reports `incompatible-engine` rather than
rejecting the unknown contribution.

### 3.3 Commands

A command is a user-invoked action that runs inside a live frame of the same
plugin. It never creates a frame, and the registration frame is not a valid
target. A command's target decides where the shell delivers it:

- `"activeEditor"` — the handler frame of the active document, and only while
  that document is handled by the same plugin identity.
- `{ "kind": "panel", "id": "reports" }` — the plugin's own panel. The shell
  reveals and lazily mounts the panel before delivery.
- `{ "kind": "contentView", "id": "report" }` — the plugin's own content view.
  The shell opens or focuses one tab keyed by `command/<commandId>`.

```json
{
  "contributes": {
    "panels": [
      { "id": "reports", "title": "Reports", "location": "primary", "entry": "reports.html" }
    ],
    "commands": [
      {
        "id": "format",
        "title": "Format Document",
        "category": "Editing",
        "target": "activeEditor",
        "menus": ["commandPalette", "editor/title"]
      },
      {
        "id": "generate",
        "title": "Generate Report",
        "target": { "kind": "panel", "id": "reports" },
        "menus": ["commandPalette", "explorer/context"]
      }
    ]
  }
}
```

- A view target must name a panel or content view declared in the same manifest.
  At `plugin/register-complete` the shell also requires the target to have been
  registered in that session; otherwise the command is rejected with
  `target-not-registered` and appears in no surface.
- `menus` restricts placement. `editor/title` requires an `activeEditor` target
  and `explorer/context` requires a panel or content-view target. The command
  palette is the default and accepts any target.
- Commands activate only after `plugin/register-complete`; the controller
  registers a subset by id. The shell caps a manifest at 32 commands and a
  plugin at five concurrent invocations, one in-flight invocation per command and
  a five-second cooldown per command. Results time out after ten seconds.
- The shell derives invocation arguments. An explorer invocation carries
  `{ path, kind }` for the selected entry; palette and editor-title invocations
  carry none. No file content, handle, `File` or `Blob` is forwarded, and the
  target frame's existing permissions are the ceiling.
- Every surface names the contributing plugin. The palette id is shell-owned and
  synthetic, so a plugin command cannot shadow a shell command id.

### 3.4 New-file templates

A template is fixed manifest data that the shell can write to a new file the
user names. It is not generated at create time and is never executed:

```json
{
  "contributes": {
    "newFiles": [
      {
        "id": "component",
        "label": "TypeScript component",
        "fileName": "Component.tsx",
        "content": "export function Component() {}\n"
      },
      {
        "id": "pixel",
        "label": "One-pixel PNG",
        "fileName": "pixel.png",
        "encoding": "base64",
        "content": "iVBORw0KGgo="
      }
    ]
  }
}
```

- `content` is UTF-8 text by default. With `"encoding": "base64"` it must be
  strict base64 (no whitespace, valid padding) and is decoded to bytes at
  manifest validation. The shell holds the decoded bytes; it never re-fetches or
  evaluates template syntax.
- `fileName` is one path segment. It is a default in an editable field, never a
  commit: the created path comes from the shell-owned dialog.
- A template requires `workspace:write`; a manifest may declare one without the
  permission, but every registration is rejected with `permission-denied`.
- The controller registers a subset by id through `plugin/register.newFiles`
  after `plugin/register-complete`; an undeclared id is `not-declared`. The
  first-grant prompt lists each label and default name; adding, removing or
  changing a template does not change the fingerprint.
- The explorer New File menu offers Empty File plus each active template grouped
  by plugin name, and the palette has one entry per template with the plugin name
  as its category. A read-only workspace offers neither.

### Glob rules

- POSIX-style, `/`-separated, matched against the path relative to the workspace
  root without a leading slash.
- Supported syntax: `*`, `**`, `?`, character classes (`[abc]`, `[!abc]`), and
  brace alternation (`{ts,tsx}`). No negation, no extglobs, no regex.
- A glob may not start with `/`, contain `..`, contain NUL, be empty, or be
  longer than 200 characters.
- Each `glob` may be declared at most once in `contributes.fileEditors`. Two
  contributions with the same `glob` make the manifest invalid, so a registered
  glob has exactly one priority and one default label.
- Overlapping registrations are allowed. When several plugins match a file, the
  shell picks the highest `priority`, then the earliest registration, where
  "earliest" means the earlier enabled entry in `exo.json` and then the earlier
  registration message within that plugin. The choice therefore does not depend
  on fetch or handshake completion order. The other matches are offered through
  "Open with...".

## 4. Entry resolution and the plugin root

Let `M` be the manifest URL after redirects and `C` the resolved controller entry
(`runtime.entry`). `C`'s directory is the **plugin root**. Two kinds of entry are
resolved with the same rules:

- **Controller entry** - `runtime.entry`, mounted once for the registration
  phase. It defines the plugin root.
- **Editor entries** - each `contributes.fileEditors[].entry`, mounted in a
  handler iframe when a matching file opens.

1. A declared entry must be a relative HTML path with no query string, no
   fragment and no `..` segment. Registration entries are checked the same way
   after resolution; a declared entry that already contains `..` is invalid, not
   normalized.
2. The entry is resolved against `M` (not against the declared URL).
3. The resolved entry must have the same origin as `M`.
4. The entry path must be inside the plugin root after dot-segment removal.
   Siblings of the controller entry and descendants of its directory are allowed;
   parents and unrelated directories are rejected. For example, with
   `runtime.entry = "plugin.html"`, `other.html` and `editors/code.html` are
   allowed while `../shared/plugin.html` is not. Percent-encoded dot segments
   (`%2e`, case-insensitive) are rejected in the declared and resolved path even
   though they survive URL normalization, because a server may decode them after
   the browser has removed literal `..` segments.
5. The entry must be `https` (or `http://localhost` in development).
6. The entry origin **may equal the shell origin**. A same-origin plugin is
   mounted with the stricter sandbox (`allow-scripts`, no
   `allow-same-origin`), so it runs in an opaque origin: no storage, cookies or
   parent DOM. A cross-origin plugin keeps `allow-same-origin` and its own
   storage. Consent is shown either way (D3, D9).

After consent, the plugin may load any HTML document inside the plugin root
without a new prompt. That covers additional editor pages added in a later
release, as long as they stay inside the approved root. Loading a page outside
the root is rejected before the browser sees the URL. Consent therefore covers a
directory, not a fixed list of pages (D14).

Assets referenced by a plugin page - scripts, styles, workers - are the plugin's
business and may be cross-origin. They load inside the iframe under its own
origin and CSP, not the shell's.

## 5. Fetch and validation

- `fetch(url, { mode: 'cors', credentials: 'omit', redirect: 'follow',
  referrerPolicy: 'no-referrer' })`.
- 5 s timeout; 256 KiB response cap; `Content-Type` must be JSON-compatible
  (`application/json` or another `+json` media type). A missing or non-JSON type
  fails with `invalid-manifest` before parsing.
- Redirects are followed, but the **final** URL defines the origin used for
  consent and for the entry-containment check. A redirect across origins is
  displayed as the final origin.
- The response is parsed as JSON and validated completely before any UI is shown
  beyond the loading row. Validation is all-or-nothing.
- Failures are reported per plugin with a stable code: `network`, `cors`,
  `timeout`, `http-status`, `too-large`, `invalid-json`, `invalid-manifest`,
  `unsupported-origin`, `unsupported-version`, `incompatible-engine`. These are
  the codes the consent UI and the plugin log display; they never include raw
  response bodies or stack traces.
- Browsers reject a CORS failure and a network failure with the same `TypeError`.
  A cross-origin request that rejects before a response is therefore reported as
  `cors`, and its message names the origin and says that a network failure is
  possible. A same-origin rejection is `network`; `timeout` is reserved for the
  five-second limit and `http-status` for a non-success response.
- The manifest is cached in memory for the session. It is never persisted as
  trusted data; consent is persisted separately (section 6).

## 6. Consent

Consent is required before the controller entry is mounted, and is requested
again whenever the capability surface widens. It is shown for every plugin,
including first-party plugins served from the shell origin.

### Identity

A plugin's identity is `${manifestOrigin}::${id}`, using the final origin after
redirects. Consent records, settings and the runtime registry key on it. Two
entries in one workspace may resolve to the same identity only if they are the
same plugin: the shell loads the earlier declaration and reports the later entry
as `duplicate-identity`, with no consent prompt and no frame. The same `id` on a
different origin is a different plugin.

### Displayed to the user

- Plugin `name`, `id`, `version`, `publisher.name` (verbatim, quoted).
- The **exact origin** the manifest was loaded from: scheme, host and port.
- The controller entry URL and the plugin root, plus each declared editor entry.
- Each declared panel with its title and primary, secondary or bottom location,
  and each declared content view with its title and that it opens as a read-only
  tab.
- Each declared command with its title, whether it acts on the active editor, a
  panel or a content view, and where it can appear (palette, explorer context
  menu, editor action row).
- Whether each editor renders its own frame or stays headless.
- The requested permissions in plain language, including directory listing as
  permission to list folder contents and file names in the workspace, including
  files the plugin has not opened, and general file operations as permission to
  create, replace and delete workspace files outside the open-document save flow
  and the Save As dialog.
- The declared file-editor glob patterns and labels.
- Whether the plugin can write to the workspace when saving and whether it can
  create, replace and delete workspace files outside that flow. The general
  file-operation warning states that the permission covers every non-reserved
  workspace path the plugin can reach, not only a cache directory.
- Whether the plugin can ask to open files or views when the user invokes it.
- Whether the plugin shares the shell origin. In that case the dialog states that
  it runs without storage access and cannot be isolated by origin.
- A link to `homepage` when present.

The dialog must not summarize the origin as a name, logo or domain suffix only.
It shows the URL text the browser used.

### Fingerprint

```ts
fingerprint = "v1:" + hex(sha256(JSON.stringify({
  id,
  entryOrigin,
  // Absolute path of the approved directory tree, not individual pages.
  root: pluginRootPath,
  permissions: [...permissions].sort(),
  fileEditors: contributes.fileEditors
    .map(e => ({
      glob: e.glob,
      priority: e.priority ?? 0,
      ...(e.rendering === 'frame' ? { rendering: 'frame' } : {}),
    }))
    .sort((a, b) => a.glob.localeCompare(b.glob) || a.priority - b.priority),
})))
```

`name`, `description`, `version`, `icon`, `publisher`, individual page paths,
`contributes.configuration`, `contributes.panels`, `contributes.contentViews`,
`contributes.commands` and `contributes.newFiles` are excluded: they are display
metadata, user-edited shell state or user-invoked surfaces inside the
already-approved root. The `rendering` flag is
included only when it is `"frame"`, so existing hidden manifests keep their stored
consent and a hidden-to-frame change re-prompts. Changing the origin, the approved
root, a permission or a declared glob changes the fingerprint and re-prompts.
Adding, removing or renaming a page inside the root does not, because the user
approved the directory tree (D14). The input list is exhaustive: a new manifest
field that changes what the plugin can do autonomously must be added to the
fingerprint in the same change, or consent would silently cover behaviour the
user never saw. Panels, content views, commands and new-file templates only
change what the user can invoke or confirm, so they are a deliberate exclusion,
recorded in the security review.
`workspace:list` and `workspace:files` are separate permissions for this reason:
a plugin that previously declared only `workspace:read` gains a different sorted
permissions input when it adds either, so it re-prompts, while a read-only
plugin keeps its stored consent. `workspace:files` is not folded into
`workspace:write` because the consent disclosure differs: save writes only the
open document, while general file operations can create, replace and delete
other paths.

### Storage

`localStorage["exo.consent.v1"]` holds one JSON object:

```ts
type ConsentStore = Record<string, ConsentRecord> // key: `${manifestOrigin}::${pluginId}`

interface ConsentRecord {
  manifestOrigin: string
  pluginId: string
  manifestUrl: string
  version: string
  fingerprint: string
  grantedAt: string // ISO 8601
}
```

- Consent is machine-wide, not per workspace (the user consents to an origin, not
  to a folder).
- A record with a different fingerprint is treated as absent and re-prompted;
  the old record is replaced only on approval.
- "Deny" is remembered for the session and re-asked on the next load; it is not
  persisted. Revoking a stored consent removes the record and tears down the
  plugin immediately.
- The store is namespaced by key; a malformed store is discarded, not repaired.

## 7. Versioning

- `schemaVersion` is the manifest format version. The shell accepts exactly `1`
  in this release. A future version requires a new OpenSpec change and a consent
  UI that can explain new fields.
- `engines.exo` is checked against the shell version. A plugin that requires a
  newer shell is listed as incompatible rather than attempted. A manifest that
  uses `workspace:list` or `workspace:files` should set a range that includes a
  shell that supports the permission; the shell checks `engines.exo` before the
  permission vocabulary, so an older shell reports `incompatible-engine` instead
  of rejecting a correctly versioned plugin as `invalid-manifest`.
- The protocol version is separate from both and is negotiated in the handshake
  (see [`plugin-protocol.md`](./plugin-protocol.md)).
- The SDK does not parse, validate or rewrite a manifest, and it does not infer
  capabilities from `engines.exo` or the shell version. Its compatibility policy
  is in [`plugin-sdk.md`](./plugin-sdk.md#9-compatibility-and-deprecation-policy).
- The release communication plan and the breaking-change upgrade-note rule are
  in [`releases.md`](../releases.md).

## 8. Out of scope for v1

- Integrity hashes, signatures or publisher verification beyond displaying
  metadata.
- Automatic or background plugin updates.
- Marketplace discovery, ratings or install counts.
- Multiple manifests per plugin, or a plugin that declares another plugin.
- Contributions other than file editors and configuration.
