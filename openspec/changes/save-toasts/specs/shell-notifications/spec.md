# Spec Delta

## Purpose

Defines the shell-owned transient toast stack and its save feedback: immediate
progress, a brief success confirmation, dismissible non-blocking presentation,
workspace-scoped cleanup and accessible announcements. The stack is shell chrome,
not a plugin API, and never replaces document-local failure reporting.

## ADDED Requirements

### Requirement: Shell-owned toast stack

The shell SHALL render one non-blocking, shell-owned toast stack above the status bar at the workbench root. The stack SHALL host save feedback and the existing plugin command failure notices in the same region, so they never overlap, and SHALL remain visible while the user switches tabs. It SHALL NOT cover or replace document-local errors and SHALL NOT take focus.

#### Scenario: Toast survives a tab switch

- **WHEN** a save toast is visible and the user switches to another tab
- **THEN** the toast remains visible over the workbench and the newly active document keeps focus

#### Scenario: Save and command notices share one stack

- **WHEN** a save toast and a plugin command failure notice are both visible
- **THEN** both appear in the same bottom-right stack, in a stable order, without overlapping each other

#### Scenario: Stack does not steal focus

- **WHEN** a save starts or completes while the user is typing
- **THEN** focus stays in the editor and no control in the stack receives focus automatically

### Requirement: Save progress is immediate

Every save started by the shell SHALL show a save toast immediately, before the write settles, naming the file by its workspace path. The toast SHALL remain visible while the write is pending and SHALL NOT auto-dismiss during that time. Saves started by the Save action, the close prompt, plugin management, or an id-less `plugin/request-save` SHALL all use this path.

#### Scenario: Text save shows progress

- **WHEN** the user saves an edited shell text document
- **THEN** a `Saving <path>` toast appears before the write completes and stays until the write settles

#### Scenario: Plugin save shows progress

- **WHEN** a plugin-backed document saves through `plugin/request-save`
- **THEN** the same `Saving <path>` toast appears and stays until the plugin response and write settle

#### Scenario: Slow save stays visible

- **WHEN** a save takes several seconds to write
- **THEN** the progress toast remains visible for the whole write and is not replaced by an error or silently removed

#### Scenario: Repeated save coalesces

- **WHEN** a second save is requested for the same path while the first is pending
- **THEN** the shell keeps one save toast for that path and both callers await the same write

#### Scenario: Concurrent saves stack boundedly

- **WHEN** more than three different paths have visible save toasts
- **THEN** the stack keeps at most three save toasts, dropping the oldest settled one before any pending save is hidden

### Requirement: Save success is confirmed

When a save's write succeeds, the shell SHALL change the same save toast to a saved state naming the path and SHALL auto-dismiss it after about two seconds. A successful fast save SHALL still produce a saved toast. The toast SHALL be dismissible without cancelling the save, and dismissing a pending save's toast SHALL suppress that save's result toast.

#### Scenario: Holding save completes

- **WHEN** a pending save writes successfully
- **THEN** its toast changes from `Saving <path>` to `Saved <path>` and dismisses after about two seconds

#### Scenario: Fast save still confirms

- **WHEN** a save writes in a few milliseconds
- **THEN** the shell still shows the `Saved <path>` toast for its normal duration

#### Scenario: Dismiss does not cancel

- **WHEN** the user dismisses a `Saving <path>` toast
- **THEN** the write continues, the document's dirty state clears only when the write succeeds, and no result toast reappears for that save

#### Scenario: Next save confirms again

- **WHEN** the user saves the same file after a dismissed save has settled
- **THEN** a new save toast appears for the new save

### Requirement: Save failures stay with the document

When a save fails, conflicts, is aborted or loses its document to close or workspace switch, the shell SHALL remove that save's toast and SHALL NOT show a global error toast. The document's existing inline banner, error and dirty state SHALL remain the authoritative failure report.

#### Scenario: Conflict removes progress

- **WHEN** a save fails with `conflict`
- **THEN** the `Saving` toast disappears, no saved toast appears, and the document shows the existing conflict banner and stays dirty

#### Scenario: Close aborts and removes

- **WHEN** the document is closed while its save is pending
- **THEN** the save is aborted and its toast is removed

#### Scenario: No global failure toast

- **WHEN** any save fails
- **THEN** no toast reports the failure away from the document that owns it

### Requirement: Toast lifecycle is workspace-scoped

Save toasts and their timers SHALL be scoped to the active workspace. A workspace switch, disconnect or shell disposal SHALL clear every save toast from the previous workspace, and a late save completion from that workspace SHALL NOT create a toast in the next one.

#### Scenario: Switch clears save toasts

- **WHEN** the user switches workspaces while a save toast is visible
- **THEN** no save toast, timer or pending result from the previous workspace remains

#### Scenario: Late result is ignored

- **WHEN** a save from a released workspace settles after the next workspace is active
- **THEN** the shell creates no toast and changes no new-workspace state

#### Scenario: Disposal clears timers

- **WHEN** the shell is disposed while saved toasts are waiting to auto-dismiss
- **THEN** every pending timer is cleared and no callback runs afterwards

### Requirement: Toast accessibility

The toast stack SHALL be a polite live region that announces save progress and completion without moving focus. Each save toast SHALL expose its state and workspace path to assistive technology, each dismiss control SHALL have an accessible name that includes the path, and progress animation SHALL respect `prefers-reduced-motion`. Long paths SHALL wrap or truncate visually without losing their accessible text.

#### Scenario: Screen reader hears save state

- **WHEN** a save starts and then succeeds
- **THEN** the polite live region announces the saving state and the saved state once each, without an alert interruption

#### Scenario: Keyboard dismissal

- **WHEN** the user reaches a save toast's dismiss control with the keyboard
- **THEN** it has an accessible name naming the file and activating it removes the toast

#### Scenario: Reduced motion

- **WHEN** the user prefers reduced motion
- **THEN** the saving indicator does not animate while the `Saving` text still communicates progress

### Requirement: Notifications are not a plugin API

The toast stack SHALL remain shell-owned. No plugin message SHALL create, update, dismiss or style a toast, and no plugin SHALL receive toast state. The only plugin-originated content in the stack SHALL be the existing bounded command-failure notice, whose attribution, 200-character cap and auto-dismiss behavior remain unchanged.

#### Scenario: Plugin cannot create a toast

- **WHEN** a plugin sends a message that is not part of the protocol, or attempts to name a toast
- **THEN** the shell ignores it and no toast is created

#### Scenario: Command failure notice is unchanged

- **WHEN** a plugin command reports failure or times out
- **THEN** the stack shows the same bounded plain-text notice naming the plugin, and the save-toast rules do not alter its text or dismissal
