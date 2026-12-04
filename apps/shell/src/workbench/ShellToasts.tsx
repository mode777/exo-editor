import { useCommandNotices, useSaveToasts, useWorkspaceRuntime } from '../workspace/context'

/**
 * One shell-owned notification stack. Save feedback and plugin command notices
 * share the region so they never overlap; each source owns its own state, text
 * and timing, and this component is presentation only.
 */
export function ShellToasts() {
  const runtime = useWorkspaceRuntime()
  const saves = useSaveToasts()
  const commands = useCommandNotices()
  if (saves.toasts.length === 0 && commands.notices.length === 0) return null

  return (
    <section className="exo-toasts" role="status" aria-label="Notifications">
      {saves.toasts.map((toast) => {
        const saving = toast.state === 'saving'
        return (
          <div className={`exo-toast is-${toast.state}`} key={`save:${toast.path}`}>
            {saving ? (
              <span className="exo-toast-spinner" aria-hidden="true" />
            ) : (
              <span className="exo-toast-check" aria-hidden="true">
                ✓
              </span>
            )}
            <span className="exo-toast-text">
              {saving ? `Saving ${toast.path}…` : `Saved ${toast.path}`}
            </span>
            <button
              type="button"
              className="exo-toast-dismiss"
              aria-label={`Dismiss save notification for ${toast.path}`}
              onClick={() => runtime.saveToasts.dismiss(toast.path)}
            >
              Dismiss
            </button>
          </div>
        )
      })}
      {commands.notices.map((notice) => (
        <div className="exo-command-notice" key={`command:${notice.id}`}>
          <span className="exo-command-notice-text">{notice.message}</span>
          <button
            type="button"
            className="exo-command-notice-dismiss"
            aria-label={`Dismiss notice from ${notice.pluginName}`}
            onClick={() => runtime.commands.dismissNotice(notice.id)}
          >
            Dismiss
          </button>
        </div>
      ))}
    </section>
  )
}
