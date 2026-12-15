# Spec Delta

## ADDED Requirements

### Requirement: Default image preview

The shell SHALL open files whose final filename extension is a supported browser image format in a shell-owned, read-only image preview when no plugin editor handles them, and SHALL NOT treat them as text or as a binary no-editor failure. Supported extensions SHALL be `png`, `jpg`, `jpeg`, `jfif`, `gif`, `webp`, `avif`, `bmp`, `ico` and `svg`, matched case-insensitively, with MIME types derived from the extension.

The preview SHALL read exact bytes through the workspace session with the 10 MiB shell read limit, render them only through an image element with a descriptive accessible name, never expose an editable text buffer or save/dirty path, and revoke any object URL when the document closes, reloads, is deleted, changes surface or the workspace resets. SVG SHALL be loaded only as an image source, never as a document, HTML or frame.

#### Scenario: Supported image opens as a preview

- **WHEN** the user opens `photo.png` and no registered plugin editor matches it
- **THEN** the document opens with the image surface, shows the image bytes in an image element named for the file, and shows no textarea, dirty state or save write path

#### Scenario: Extension matching is case-insensitive

- **WHEN** the user opens `PHOTO.JPEG`, `anim.gif`, `modern.webp`, `next.avif`, `icon.ico` or `vector.svg`
- **THEN** the shell maps it to the corresponding image MIME type and renders the preview

#### Scenario: Plugin editor still takes precedence

- **WHEN** a registered plugin editor matches an image file
- **THEN** the shell mounts the plugin editor without reading or decoding the file first and does not show the image preview

#### Scenario: Oversized image shows no editor

- **WHEN** an image file exceeds the 10 MiB limit and no registered plugin editor matches it
- **THEN** the shell does not read the bytes and shows the too-large no-editor state naming the limit

#### Scenario: Non-image binary remains no-editor

- **WHEN** a binary file with an unsupported or absent image extension opens without a matching plugin editor
- **THEN** the existing binary/no-editor state is unchanged

#### Scenario: Decode failure is explicit

- **WHEN** an image extension maps to the preview but the browser cannot decode the bytes
- **THEN** the document shows an image decode-failure message instead of a text editor or blank frame

#### Scenario: Preview URLs are released

- **WHEN** an image preview is closed, reloaded, deleted or the workspace switches
- **THEN** the shell revokes the created object URL and no preview from the old document remains

## MODIFIED Requirements

### Requirement: Unsupported document content has no editor

The shell SHALL present an explicit no-editor state for non-image binary, undecodable or oversized files when no plugin editor handles them, and SHALL never write them through the shell text surface. Supported image files use the default image preview instead of the binary no-editor state, while images above the read limit keep the too-large no-editor state.

#### Scenario: Binary file shows no editor

- **WHEN** a non-image file contains NUL bytes in its initial sample and no registered plugin editor matches it
- **THEN** the tab shows a binary/no-editor state with the path and size

#### Scenario: Oversized file shows no editor

- **WHEN** a file exceeds the shell's read limit and no registered plugin editor matches it
- **THEN** the tab shows a too-large state naming the limit and no content is loaded

#### Scenario: Undecodable file shows no editor

- **WHEN** a non-image file cannot be decoded as UTF-8 and no registered plugin editor matches it
- **THEN** the tab shows the no-editor state instead of replacement characters

#### Scenario: Plugin editor takes precedence

- **WHEN** a file is binary, an image, undecodable or larger than the shell limit but a registered plugin editor matches it
- **THEN** the shell mounts the plugin editor and does not show a shell no-editor or preview state

#### Scenario: No-editor files are never written

- **WHEN** a binary, image or oversized file opens in the shell surface
- **THEN** no save action writes it and no editable buffer is offered
