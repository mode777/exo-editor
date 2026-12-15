# Tasks

## 1. Image preview loader

- [x] 1.1 Add `apps/shell/src/workspace/image-preview.ts` with the extension-to-MIME allowlist, case-insensitive matching, the 10 MiB `MAX_IMAGE_FILE_BYTES` cap, Blob/data-URL creation and blob-only revocation. Verify table, fallback and revoke cases in `apps/shell/src/workspace/image-preview.test.ts`.
- [x] 1.2 Add `surface: 'image'` and `mimeType`/`imageUrl` document state, load image bytes after plugin matching and before binary/UTF-8 checks, keep the preview read-only and never save it, and revoke URLs on close, reload, delete, editor switch and workspace reset. Verify in `apps/shell/src/workspace/documents.test.ts`, including the oversized limit and plugin precedence.

## 2. Document surface UI

- [x] 2.1 Render the image preview in `DocumentArea.tsx` with an accessible image name, decode-failure state, no textarea/save path, image-specific fallback notice/button labels and the image preview styles. Verify with an App workspace integration test, an axe scan in `a11y.test.tsx` and the existing binary no-editor test.
- [x] 2.2 Update the contracts/guide text that describes the shell's default fallback surface, keeping plugin-editor selection format-agnostic.

## 3. Versions, docs and local gate

- [x] 3.1 Bump the shell to `0.16.0` in `apps/shell/package.json`, `apps/shell/src/version.ts`, `package-lock.json`, `CHANGELOG.md` and `docs/releases.md`; keep protocol `1`, manifest schema `1`, marketplace feed `1` and SDK `1.12.0` unchanged. Verify with `version.test.ts` and `changelog.test.ts`.
- [x] 3.2 Update accessibility, security-review and performance notes and record the measured bundle budget if needed.
- [x] 3.3 Run the local CI gate from `AGENTS.md`, including `openspec validate --all`.
- [x] 3.4 Push to `main` and confirm CI verify and Pages deploy (CI run `49640784388`); the deployed document serves the `0.16.0` shell asset `assets/index-De1S15po.js` and CSS `assets/index-qjYqmcTT.css`.
- [ ] 3.5 Inspect the image preview in a browser against the deployed URL and record the result; leave this open until that browser-level acceptance check runs.
