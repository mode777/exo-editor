# Tasks

## 1. Save lifecycle events

- [x] 1.1 Add a discriminated `SaveEvent` (`started`, `succeeded`, `failed`, `cancelled`) and an `onSaveEvent` option to `DocumentStore`; emit `started` before the text write and exactly one terminal event for it. Verify in `apps/shell/src/workspace/documents.test.ts` that event order is started → succeeded, the path is exact, and a coalesced second save emits no second started event.
- [x] 1.2 Emit the same events from the plugin save path, including the `shell/request-save` wait, plugin timeout, write conflict and successful write. Verify in `apps/shell/src/workspace/documents.plugin.test.ts` that a slow plugin request stays in started until the response and that timeout/conflict emit one failed event.
- [x] 1.3 Emit `cancelled` exactly once when an in-flight save is aborted by close, delete, rename, reload, editor switch or workspace clear, and never emit success afterwards. Verify with document-store tests that aborting a deferred write leaves no pending promise that can publish success.

## 2. Save toast controller

- [x] 2.1 Add `apps/shell/src/workbench/save-toasts.ts` with a path-keyed controller: immediate `Saving <path>`, transition to `Saved <path>`, a 2,000 ms success timer, manual dismissal that suppresses the current save's result, a three-entry cap that drops settled entries before pending ones, and `reset()` that clears timers and entries. Verify with fake-timer unit tests covering long progress, fast success, dismissal, cap and reset.
- [x] 2.2 Wire the controller into `WorkspaceRuntime` (construct it, pass `onSaveEvent`, expose it, clear it in `deactivate()` after `documents.clear()` and in `dispose()`), and add `useSaveToasts` to `workspace/context.tsx`. Verify in a runtime test that a save reaches the snapshot, a workspace switch clears it, and a late result from the old workspace creates no entry.

## 3. Shared toast UI

- [x] 3.1 Replace the `CommandNotices` presentation with a `ShellToasts` component that renders save toasts and command notices in one `role="status"` stack, keeping the existing command notice markup, attribution, 200-character bound and auto-dismiss. Verify the existing command notice tests still pass through `ShellToasts`, plus a test that a save toast and a command notice render together in one stack without overlap.
- [x] 3.2 Add save toast markup and styles: progress/success variants, a decorative spinner, wrapped or truncated paths, a keyboard-focusable dismiss button with an accessible name naming the path, pointer events only on items, and a `prefers-reduced-motion` rule. Verify with component tests for saving/saved states, manual dismissal, auto-dismiss and an axe scan; inspect the reduced-motion rule in `app.css`.
- [x] 3.3 Mount `ShellToasts` in `App.tsx` in place of `CommandNotices` and add an App integration test that edits a file, saves, sees `Saving` while a deferred write is pending, sees `Saved` when it resolves, and sees no toast when the write fails with a conflict while the document banner remains. Verify the test runs with fake timers for the success dismissal.

## 4. Accessibility, versions and budget

- [x] 4.1 Add `ShellToasts` to `src/a11y.test.tsx` with an axe scan and update `docs/accessibility.md` scope, automated-check list and manual script for save progress, live-region announcement, keyboard dismissal and reduced motion. Verify `npm test --workspace @exo/shell -- --run src/a11y.test.tsx src/workbench/CommandNotices.test.tsx` passes and the documented command matches the script.
- [x] 4.2 Bump shell to `0.15.0` in `apps/shell/package.json`, `apps/shell/src/version.ts`, `package-lock.json` if it records the workspace version, `CHANGELOG.md` and `docs/releases.md`; keep protocol `1`, manifest schema `1`, marketplace feed `1` and SDK `1.12.0` unchanged. Verify `npm test --workspace @exo/shell -- --run src/version.test.ts` passes and no other version axis changed.
- [x] 4.3 Build and measure the bundle; if the new module and styles exceed `apps/shell/budget.json`, raise the JS/CSS limits by the smallest justified amount, update the budget comment and record the measured bytes and reason in `docs/performance.md`. Verify `npm run build` and `node apps/shell/scripts/check-bundle-budget.mjs apps/shell/dist apps/shell/budget.json` pass.

## 5. Integration gate and deployed verification

- [x] 5.1 Run the full local gate from `AGENTS.md`: lint, format check, typecheck, unit tests, build, bundle budget, CSP/elements/no-SDK/no-Monaco checks, template and code-plugin builds and copies, marketplace copy and check, dist-secrets check, and `openspec validate --all`. Verify every command exits zero.
- [ ] 5.2 Push to `main`, wait for the CI `verify` job and deploy, and record the deployed commit and JS asset. On the deployed URL, open a workspace with a small file and a large text file (for example 8 MiB), and verify: a small save shows `Saving` then `Saved` and auto-dismisses; the large or remote save keeps `Saving` visible while it runs and switching tabs does not hide it; dismissing a pending toast does not cancel the write and no result toast returns; close-prompt and plugin-editor saves show the same feedback; a forced conflict removes the toast and leaves the inline conflict banner and dirty tab; a plugin command failure shares the stack; and a workspace switch during a save leaves no toast.
- [ ] 5.3 Confirm the deployed keyboard and assistive-technology behavior: the stack is announced through its polite live region, a dismiss control is keyboard reachable with a name that includes the file, focus stays in the editor on save, and reduced motion removes the spinner animation. Verify with the browser accessibility tree and a 200% zoom/narrow viewport pass.
- [ ] 5.4 Add the `save-toasts` follow-up paragraph to `ROADMAP.md` and the post-layer summary to `AGENTS.md` with the deployed commit, asset, version and verification evidence; confirm each link and version reference and run `openspec validate --all` again.

## Workflow follow-up

- Archive the change after review and deployed verification, and sync the `shell-notifications` delta into the main specs.
- Confirm the archived capability purpose is present and the roadmap/AGENTS notes point at the archived change.
