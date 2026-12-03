# Tasks

## 1. Manifest permission and consent

- [x] 1.1 Add `workspace:files` to `schema/exo.schema.json` (permission enum and `maxItems: 5`), `PLUGIN_PERMISSIONS`, the permission parser and the read-dependency check in `apps/shell/src/plugins/manifest.ts`; verify with `npm test --workspace @exo/shell -- manifest.test.ts`.
- [x] 1.2 Add `hasWorkspaceFiles()` and use it at the handler boundary; add manifest, consent-fingerprint and rejected-dependency cases to `manifest.test.ts` and `consent.test.ts`; verify the new tests fail when the permission is removed from the vocabulary.
- [x] 1.3 Update `ConsentDialog.tsx` with the create/replace/delete copy and the broad-scope warning, and add DOM assertions in `ConsentDialog.test.tsx` and `consent.test.ts`; verify the prompt names `workspace:files` and re-prompts only when it is added.
- [x] 1.4 Update `docs/contracts/plugin-manifest.md` permission table, consent text and engine guidance; verify `openspec validate plugin-workspace-files --type change --strict` still passes.

## 2. Workspace error and provider parity

- [x] 2.1 Add `not-empty` and `quota-exceeded` handling to `WORKSPACE_ERROR_CODES`, the shell protocol `ShellErrorCode`, the SDK `ShellErrorCode`, `workspaceErrorMessage` and `shellCodeFor`; verify with `npm test --workspace @exo/shell -- contract.test.ts` and the SDK protocol tests.
- [x] 2.2 Return `not-empty` from the memory provider's non-recursive directory removal and map the folder/Stratofold non-empty cases to it; add conformance and provider tests that fail if the code regresses to `io`.
- [x] 2.3 Update `docs/contracts/workspace-api.md` error taxonomy, provider notes and quota scope, and `docs/providers/stratofold.md`; verify the documents name `not-empty`, `too-large`, `quota-exceeded` consistently with the code.

## 3. Broker, protocol and runtime

- [x] 3.1 Add `apps/shell/src/plugins/workspace-files.ts` with the shared per-plugin broker: path-safe operations, create/replace/`expectedVersion` mapping, empty-directory delete, per-plugin mutation queue, 8 MiB per-file cap, 64 MiB tracked budget and change results; verify with a new `workspace-files.test.ts` covering create, replace, conflict, delete, quota, replacement delta, failed reservation and concurrent same-version writes.
- [x] 3.2 Add the five correlated messages (`plugin/mkdir`, `plugin/write-file`, `plugin/delete-file`, `plugin/delete-directory`, `plugin/stat`), exact-shape validation, editor/view phase routing, `workspace:files` checks, path resolution, reserved-path denial, 64 in-flight and 20/s limits in `frame-session.ts` and `protocol.ts`; verify with `handler.test.ts` and `view-session.test.ts` cases for every message and denial path.
- [x] 3.3 Advertise `capabilities.workspaceFiles` in editor and view init and keep absence false in the SDK parser; verify `handler.test.ts`, `view-session.test.ts` and the SDK conformance test see the bit.
- [x] 3.4 Instantiate one broker per workspace generation in `WorkspaceRuntime`, pass it to both handler and view pools, route successful changes through `documents.applyExternal` plus `publishShellChange`, and reset it in `deactivate()`; verify handler/view topic events, targeted `shell/file-changed`, no tab or dirty state, and no late write after a workspace switch.
- [x] 3.5 Extend the runtime/pool tests for workspace-switch reset, plugin removal, quota reset and late replies; verify `runtime.test.ts`, `handlers.test.ts`, `view-session.test.ts` and `command-invocation-grant.test.ts` still pass.
- [x] 3.6 Update `docs/contracts/plugin-protocol.md` message sections, capabilities, phase tables, limits and error list; update `docs/contracts/events.md` producer and observable-scope text; verify the documents match the implemented messages and limits.
- [x] 3.7 Bump the shell to `0.14.0` in `apps/shell/package.json`, `apps/shell/src/version.ts` and the version pins; verify with `npm test --workspace @exo/shell -- version.test.ts`.

## 4. SDK

- [x] 4.1 Add `WorkspaceFileStat`, write options/result types, the six helpers and `exists` mapping to `packages/plugin-sdk/src/protocol.ts` and `client.ts`; add `workspaceFiles` to `EditorCapabilities` and the init parser; verify `npm run typecheck --workspace @exo/plugin-sdk`.
- [x] 4.2 Add SDK tests for text/bytes, copy semantics, create/replace flags, `expectedVersion`, local size/permission/support preflights, delete, stat, `exists` and view relative-path denial; verify `npm test --workspace @exo/plugin-sdk`.
- [x] 4.3 Add the shell/SDK conformance cases for the new messages, capability bit, error mapping and disposal; verify `npm test --workspace @exo/shell -- sdk-conformance.test.ts`.
- [x] 4.4 Bump `SDK_VERSION`, `packages/plugin-sdk/package.json`, `package-lock.json` and the `@exo/plugin-sdk` dependency pins in the shell, template and code plugin to `1.12.0`, update `docs/contracts/plugin-sdk.md` and `packages/plugin-sdk/README.md` with the additive compatibility notes; verify `npm ci` installs the workspace copy and all version references agree.

## 5. Fixture, guide and security evidence

- [x] 5.1 Extend the plugin-host fixture manifest with `workspace:files` and a `**/*.files.txt` visible handler page that exercises mkdir, create, replace, create-only collision, conflict, delete, stat/exists and a quota loop; update the fixture README and `fixture.test.ts`; verify the page records each result in `#observation`.
- [x] 5.2 Update `docs/guide/protocol.md`, `docs/guide/sdk.md`, `docs/guide/manifest.md`, `docs/guide/consent.md`, `docs/guide/testing.md` and the guide index with the file-operation page, error rows and broad-write warning; verify `npm test --workspace @exo/shell -- guide.test.ts`.
- [x] 5.3 Update `.agents/skills/create-exo-plugin/SKILL.md` with the permission, create/replace example and deployed verification step; verify the skill still has no reference to a cache-specific API.
- [x] 5.4 Update `docs/security-review.md` with the new permission, path/reserved/quota controls, mutation evidence that fails when a check is removed, and the documented broad-write tradeoff; verify the review names every control required by the spec.
- [x] 5.5 Add the `0.14.0` changelog entry with shell `0.14.0`, protocol `1`, manifest schema `1`, SDK `1.12.0` and no breaking changes; verify `npm test --workspace @exo/shell -- changelog.test.ts` and `quality/changelog.test.ts`.
- [ ] 5.6 Add the change to the post-layer summary in `ROADMAP.md` and `AGENTS.md` after implementation, including the new permission and SDK version; verify the text agrees with `docs/releases.md` and the changelog.

## 6. Integration and deployed acceptance

- [x] 6.1 Run the full local gate: `npm ci`, `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm test`, `npm run build`, budget/CSP/elements/dist checks, plugin builds and copies, marketplace check and `openspec validate --all`.
- [ ] 6.2 Push `main` and wait for the CI `verify` job to deploy `apps/shell/dist` to `https://mode777.github.io/exo-editor/`; record the deployed commit and URL.
- [ ] 6.3 On the deployed shell with the fixture manifest, verify the permission prompt, mkdir, create, replace, create-only collision, version conflict, file delete, empty-directory delete and `not-empty`, quota/`too-large`, concurrent writes, change events and workspace-switch reset; capture the observations in the change design or `ROADMAP.md`.
- [ ] 6.4 Verify the SDK/template and reference code plugin still load on the deployed shell with their existing permissions and that a manifest without `workspace:files` sees no file-operation UI or capability bit.

## Workflow follow-up

- Archive the change after implementation, deployed acceptance and review are complete.
- Sync the delta specs into the main specs and verify the archived result.
