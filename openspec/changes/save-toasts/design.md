# Design

## Context

Saves live in `DocumentStore`: `save()` handles the shell text surface and
`savePlugin()` handles a plugin editor, and both currently return a boolean with
no transient state. `WorkspaceRuntime` owns the store and resets workspace-scoped
controllers in `deactivate()`. The only current toast-like surface is
`CommandNotices`, a fixed bottom-right `role="status"` stack fed by
`PluginCommandController`; `App.tsx` renders it beside the workbench. There is no
general notification API and no save feedback beyond the tab dirty dot.

The new capability and requirements are in
[`specs/shell-notifications/spec.md`](./specs/shell-notifications/spec.md). This
document chooses the implementation shape.

## Goals / Non-Goals

**Goals:**

- One shell-owned stack that renders save progress/success and existing command
  failure notices without changing plugin-command semantics.
- Deterministic save lifecycle events that work for text and plugin documents and
  survive coalesced saves.
- Correct cleanup on close, abort, workspace switch and disposal.
- Accessible, non-blocking feedback that does not move focus.
- No plugin-facing API, message, manifest field, provider method or SDK change.

**Non-Goals:**

- A notification center, history, actions, severity icons beyond progress/success,
  or user-configurable notification settings.
- Save error toasts; failures stay in the document.
- Byte-level write progress. The workspace API has no progress channel, so the
  indicator is indeterminate.
- Autosave or changes to when the shell writes a document.

## Decisions

### D1: Save lifecycle comes from `DocumentStore` events

Add a discriminated `SaveEvent` callback to `DocumentStoreOptions`
(`started`, `succeeded`, `failed`, `cancelled`) and emit it from both save
paths. `started` fires after the document is known to be saveable and before the
provider write or plugin request; `succeeded`/`failed` fire only for the save that
owns the pending promise; `cancelled` fires when an in-flight save is aborted.
`pendingSaves` already coalesces duplicate calls, so a second caller emits no
second `started` event.

Alternatives considered:

- Add `saving` to `DocumentState` and derive the toast from subscriptions. This
  would re-render document consumers and still lacks success duration, failure
  suppression and cancel semantics; those would leak into the document model.
- Let the toast component wrap `runtime.documents.save()`. Save is called from
  commands, the close prompt, plugin management and the handler, so every call
  site would have to duplicate feedback and the plugin path would be missed.

### D2: A dedicated `SaveToastController` outside React

Add a small path-keyed controller that owns the toast entries, state transitions
and timers. It is constructed once by `WorkspaceRuntime`, receives save events,
and exposes a snapshot plus a subscribe function for `useSyncExternalStore`. It
uses injected `now`/timer functions so tests can use fake timers. Entries are keyed
by path so repeated saves update one toast; `dismiss()` records a suppression
marker for the current save so a later success does not recreate it, while the
next `started` clears the marker.

Alternatives considered:

- React state in `App`. Saves start from runtime code too, and the controller must
  survive tab switches and clear on workspace reset; a runtime store is simpler.
- A generic notification store for all sources. The command controller already
  owns plugin notice text, bounds, timers and cap. Duplicating that state in a
  second store would create two sources of truth.

### D3: One stack, two sources

Replace the `CommandNotices` section with a `ShellToasts` component that renders
the save-toast snapshot and the existing command-notice snapshot inside one
`role="status"` section. Reuse the existing command item markup/classes for
command notices and add save-specific markup. Mount `ShellToasts` at the same
place `CommandNotices` is mounted today.

Alternatives considered:

- Two independent stacks. They would overlap at the bottom-right and produce two
  live regions.
- Moving command notices into the save controller. That would change their cap,
  timing and workspace-reset behavior for no user benefit and enlarge the diff.

### D4: Every save, immediate progress, two-second success

Per the chosen behavior, `started` immediately creates a `Saving <path>` toast
with no show delay. `succeeded` changes the same entry to `Saved <path>` and
starts a 2,000 ms dismissal timer. There is no "slow save only" threshold, so a
very fast save can flash progress, but the success toast is the stable state the
user sees. The stack keeps at most three save toasts; when over the cap, the
oldest settled entry is dropped first, and a pending save is never hidden while a
settled one exists. Command notices keep their own cap and eight-second timer.

Alternatives considered:

- Delaying progress by 200-300 ms to avoid flashes. It hides the indicator exactly
  when a provider stalls just under the threshold and was rejected in favour of
  predictable feedback.
- A single merged "Saved N files" summary. It complicates wording and loses the
  per-file path the user needs when several saves run.

### D5: Failures remove the toast and stay inline

`failed` and `cancelled` remove the entry. No error toast is created. The document
store already writes the error code to `DocumentState`, and `DocumentArea` renders
the conflict/error/deleted banners; that remains the only failure report. This
keeps the existing `editor-shell` requirement that workspace failures stay in the
surface they affect.

Alternative considered: a non-blocking failure toast with a "Show" action. It
would duplicate the document banner and weaken the scoped-failure contract, so it
is out of scope.

### D6: Dismissal suppresses only the current save

The dismiss control removes the toast and marks the current save as suppressed.
The save continues, and its success/failure does not recreate the toast. A later
`started` for the same path clears the marker and shows fresh feedback. Closing or
deleting the document aborts the save through the existing `abortSave()` path,
which emits `cancelled` and removes the toast.

### D7: Lifecycle follows the workspace

`WorkspaceRuntime.deactivate()` clears the save-toast controller after
`documents.clear()` aborts in-flight saves; `dispose()` clears it as well. The
controller drops all timers and entries, so a late provider or plugin result from
the old generation cannot publish a toast into the next workspace.

### D8: Accessibility and presentation

The stack is one polite live region (`role="status"`) labelled as notifications.
Save items include the state and full workspace path in their text, so the
accessible name is meaningful even when CSS wraps or truncates long paths. The
spinner is decorative (`aria-hidden`) and animation is disabled under
`prefers-reduced-motion`; the text still says `Saving`. Dismiss buttons are
ordinary buttons with an accessible name that includes the path. Only the toast
items receive pointer events, so the stack's gaps do not block the editor or
status bar.

### D9: Versioning and documentation

Shell `0.15.0`; protocol `1`, manifest schema `1`, marketplace feed schema `1`
and SDK `1.12.0` are unchanged. Record the change in `CHANGELOG.md`,
`docs/releases.md`, `docs/accessibility.md`, `docs/performance.md` and the
post-layer notes in `ROADMAP.md`/`AGENTS.md`. No contract file changes are needed
because no plugin-facing surface changes.

## Risks / Trade-offs

- **Toast noise on every save** → Two-second success dismissal, at most three save
  toasts, a manual dismiss control, and no sound or focus change.
- **Fast saves flash progress** → Accepted trade-off of the chosen "every save"
  behavior; the success state is what remains visible.
- **Overlap with the status bar or content** → Keep the existing bottom offset
  above the status bar, cap width to `min(420px, viewport - 32px)`, wrap paths,
  and make only the items pointer-interactive.
- **Two notification sources drift** → The stack only presents snapshots; the
  command controller remains the sole owner of command notice text, bounds and
  timing.
- **Timer leaks or late callbacks** → The controller owns every timer and clears
  them in `reset()`; runtime teardown calls it on switch and dispose; generation
  guards in `DocumentStore` already drop stale saves.
- **Save event races** → Emit `started` only when this call owns the pending save,
  use a local settled flag so exactly one terminal event is emitted, and let
  `cancelled` win over late success/failure.
- **Bundle budget** → The feature adds a small controller and CSS. Measure after
  the build; if the committed limits are exceeded, raise them minimally and record
  the measured bytes and reason in `docs/performance.md` and `apps/shell/budget.json`.

## Migration Plan

Ship as one additive change on `main`. There is no data migration, protocol
change or plugin compatibility step. Rollback is the revert of the change: save
behaviour is unchanged when no toast controller is wired, and command notices
return to their current component.

## Open Questions

None. The product choices (every save, inline failures, one shared stack) are
fixed by the proposal and the spec.
