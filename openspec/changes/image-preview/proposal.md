# Proposal

## Why

Opening an image file without a matching plugin editor currently falls into the
binary no-editor state: the shell reads or sniffs the file only as text, then
shows "No editor for this file". Images are common workspace files and a static
browser already knows how to decode the standard web formats safely in an
`<img>` element, so the default shell surface should preview them read-only
instead of refusing them.

## What Changes

- Add a shell-owned, read-only image preview surface for extension-identified
  browser image formats: `png`, `jpg`/`jpeg`/`jfif`, `gif`, `webp`, `avif`,
  `bmp`, `ico` and `svg`, matched case-insensitively by the file's final
  extension.
- Select the image surface after plugin-editor matching (a registered editor
  still wins and the shell still does not read first) and before the binary,
  UTF-8 and text-size verdicts. Images use the same 10 MiB shell read cap.
- Read the exact bytes through the workspace session, create a Blob object URL
  with the extension-derived MIME type, render it as an `<img>` with an
  accessible name, and revoke the URL on close, reload, delete, editor switch
  and workspace reset. A data-URL fallback keeps non-browser tests working.
- Keep image documents clean and read-only: no textarea, no save path, no dirty
  state. Missing previews show an explicit decode-failure state; oversized
  images keep the existing too-large no-editor state.
- Never render SVG as a document, frame or HTML: the image element loads the
  bytes with scripts and external resources inert under the existing CSP.
- Keep the surface, notices and filesystem access shell-internal. No plugin
  message, manifest field, permission, consent-fingerprint input, capability
  bit, provider method or SDK API changes.
- Shell `0.16.0`; protocol `1`, manifest schema `1`, marketplace feed schema `1`
  and SDK `1.12.0` are unchanged.

**BREAKING**: none.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `editor-shell`: the shell's default fallback surface adds a read-only image
  preview for supported image extensions while keeping the no-editor state for
  other binary, undecodable and oversized files, and keeps plugin precedence.
- `plugin-file-editors`: a document with no matching plugin editor opens in the
  shell's default surface instead of always in the text editor; handler
  selection remains format-agnostic and unchanged.

## Impact

- Shell: image MIME/URL helper, document store load and cleanup paths, document
  area image render surface and styles, version/changelog/release docs.
- Tests: extension mapping and URL helpers, document-store open/save/cleanup and
  size-limit cases, plugin precedence and fallback, App integration with an
  image file, and an accessibility scan of the image surface.
- Docs and OpenSpec: contracts/guide wording, accessibility scope, security
  review control map, changelog, releases, roadmap/AGENTS follow-up and the
  `image-preview` change artifacts.
- No plugin-facing API, message, manifest field, provider method, storage or SDK
  change.
