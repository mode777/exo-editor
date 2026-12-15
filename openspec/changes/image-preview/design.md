# Design

## Context

`DocumentStore` chooses the shell surface only after trying matching plugin
editors. Without a matching editor, it reads bytes up to 10 MiB, then treats NUL
bytes as binary and requires fatal UTF-8 decoding. Image files are binary, so
they currently end in `no-editor`. `DocumentArea` renders either a textarea for
a ready text document or a plugin surface/placeholder.

The normative requirements for this change are in
[`specs/editor-shell/spec.md`](./specs/editor-shell/spec.md) and
[`specs/plugin-file-editors/spec.md`](./specs/plugin-file-editors/spec.md).

## Goals / Non-Goals

**Goals:**

- Preview standard browser image formats in the shell when no plugin editor
  matches, read-only and with no save path.
- Keep plugin selection format-agnostic and first; the shell never reads an
  image before a matching handler is mounted.
- Bound the read, avoid HTML/SVG injection, and release object URLs on every
  document teardown path.
- Match the existing no-editor, external-change, rename and workspace-reset
  lifecycle.

**Non-Goals:**

- Image editing, metadata inspection, zoom/crop controls, image dimensions or
  animation playback controls.
- New provider methods, remote thumbnail transforms, plugin preview APIs or
  content sniffing by magic bytes.
- Previewing formats the browser cannot decode reliably (for example TIFF,
  HEIC or RAW).

## Decisions

### D1: Extension-based allowlist with explicit MIME mapping

The shell maps the final filename extension, case-insensitively, to one of
`image/png`, `image/jpeg`, `image/gif`, `image/webp`, `image/avif`,
`image/bmp`, `image/x-icon` and `image/svg+xml`. This mirrors the existing
extension-derived language hint and default text surface: no content sniffing
is added to the shell, and the browser's image decoder verifies the bytes.
An invalid `.png` shows a decode-failure preview state instead of being treated
as text.

### D2: Add an `image` document surface with the existing read cap

`DocumentSurface` gains `image`. Ready image documents carry `mimeType` and
`imageUrl`, have empty text buffers, `readOnly: true` and `dirty: false`, and
use `MAX_IMAGE_FILE_BYTES = 10 MiB`, the same shell read bound as text. The
preview branch runs before binary/UTF-8 detection and after plugin matching.
Oversized images use the existing `too-large` no-editor state without reading.

### D3: Blob URLs with a store-owned revoke path

Bytes are wrapped in a typed `Blob` and exposed with `URL.createObjectURL`.
The store is the only lifecycle owner: closing, reloading, deleting, switching
editors or clearing the workspace revokes the URL; rename carries the URL to
the new path. A base64 data-URL fallback is used when `createObjectURL` is
unavailable in a test environment, and `revokeImagePreviewUrl` only touches
`blob:` URLs.

Alternatives considered:

- Data URLs everywhere: simpler but duplicates the image in a base64 string and
  inflates memory by a third for large previews.
- Revoking in the React component: tab switches unmount the document surface
  while the document stays open, so component cleanup would break returning to
  the tab. The store outlives the mounted surface.

### D4: Safe image element, not a document or frame

The preview uses one `<img>` with alt text `Preview of <name>` and
`onError` decode-failure copy. SVG is served as `image/svg+xml` through the same
element, so the browser loads it in image mode with scripts, external
resources and shell DOM access disabled. The existing CSP is unchanged.

### D5: Plugin precedence and shell fallback

The existing candidate check runs first and returns without reading the file.
The frame-cap, startup-failure and `openInText` fallback paths still resolve to
the shell's default surface; for image paths their notice says "image preview"
and the failed-plugin button says "Open image preview". Text files keep their
existing wording and behavior.
