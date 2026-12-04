# Proposal

## Why

Saving gives no feedback beyond the tab's dirty dot. A save that takes noticeable
time — a large file, a slow device or a remote workspace — looks like it did
nothing, and the user cannot tell whether the write is still running, succeeded
or failed. The shell already has a bottom-right notice stack, but it only serves
plugin command failures; there is no general toast surface and no save state.

## What Changes

- Add a shell-owned toast stack that hosts save feedback and the existing plugin
  command failure notices in one bottom-right region, so they never overlap.
- Show a toast immediately for every save started through the shell, whether it
  comes from Save, the close prompt, plugin management or a plugin's id-less
  `plugin/request-save`.
  - While the write is in flight the toast says `Saving <path>…` and stays
    visible; it does not auto-dismiss.
  - On success the same toast becomes `Saved <path>` and auto-dismisses after
    about two seconds.
  - The toast is dismissible; dismissing it does not cancel the write.
- Track save lifecycle in the document store and feed a workspace-scoped
  notification controller, so save progress covers shell text documents and
  plugin-backed documents through the same path.
- Keep save failures inline. A failed, cancelled or aborted save removes the
  toast and leaves the existing document banner, error and dirty state as the
  authoritative report. No global error toast is added.
- Clear save toasts and their timers on workspace switch, disconnect, document
  close and shell disposal; a late save result from a released workspace cannot
  create a toast.
- Keep the stack shell-owned and non-blocking: no plugin message can create,
  update or dismiss a toast. Plugin command failures keep their existing
  bounded text, attribution, cap and eight-second auto-dismiss.
- Keep the protocol, manifest schema, marketplace schema and SDK unchanged.
  Shell `0.15.0`.

**BREAKING**: none.

## Capabilities

### New Capabilities

- `shell-notifications`: the shell-owned transient toast stack, save progress and
  success feedback, coexistence with plugin command notices, dismissal, timing,
  workspace lifecycle and accessibility. It is not a plugin API and does not
  replace document-local errors.

### Modified Capabilities

None. The existing save mechanics, dirty-state protection and scoped-failure
requirements are unchanged; the new capability adds presentation and lifecycle
requirements around them.

## Impact

- Shell: `DocumentStore` save events, a save-toast controller, `WorkspaceRuntime`
  wiring and teardown, the shared toast component and styles, and the shell
  entry point.
- Tests: document-store save events, controller timing and dismissal, component
  rendering and accessibility, and an App integration path for text and plugin
  saves.
- Docs and versioning: accessibility scope and manual script, performance
  measurement and bundle budget if needed, changelog, releases, roadmap follow-up
  and the `AGENTS.md` post-layer note.
- No plugin-facing API, message, manifest field, provider method or SDK change.
