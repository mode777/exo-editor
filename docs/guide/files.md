# Workspace files

A plugin can maintain its own workspace data without opening a document or using
the Save As dialog. Declare `workspace:read` and `workspace:files` in the
manifest; `workspace:files` is separate from `workspace:write` (open-document
saves and `requestNewFile`) and covers any non-reserved workspace path the
plugin can reach.

The normative messages, limits and errors are in
[`docs/contracts/plugin-protocol.md`](../contracts/plugin-protocol.md#524-general-workspace-file-operations);
the SDK surface is in
[`docs/contracts/plugin-sdk.md`](../contracts/plugin-sdk.md#74-workspace-file-operations).

## Example

```ts
const cache = '/.tenon/generators'

await editor.mkdir(cache, { recursive: true })
const wrote = await editor.writeFile(`${cache}/index.json`, JSON.stringify(index))
await editor.writeFile(`${cache}/index.json`, JSON.stringify(next), {
  expectedVersion: wrote.version,
})
if (await editor.exists(`${cache}/stale.json`)) {
  await editor.deleteFile(`${cache}/stale.json`)
}
await editor.deleteDirectory(`${cache}/empty`)
```

`writeFile` accepts text, an `ArrayBuffer` or an `ArrayBufferView`. It defaults to
upsert; use `{ create: true, replace: false }` for create-only and
`{ create: false }` for replace-only. A mismatch with `expectedVersion` returns
`conflict` and leaves the newer file in place. A write does not open a tab, mark a
document dirty or use the Save As dialog.

## Paths and deletion

Paths follow the read rules: an editor resolves a relative path against its open
file's directory, a view uses a `/`-rooted path, and `/` means the workspace
root. Traversal, URL, drive-letter, UNC and backslash forms are rejected.
`/exo.json` and `/.exo/**` are shell-only and always denied.

`deleteDirectory` removes only an empty directory and returns `not-empty`
otherwise; there is no recursive plugin delete. `deleteFile` rejects a directory
with `not-a-file`.

## Limits and change events

A write is capped at 8 MiB or the provider's lower maximum, and each plugin
identity has a 64 MiB live-byte budget per workspace session. The shell returns
`too-large` or `quota-exceeded` before writing; deleting a tracked file releases
its bytes. A successful mutation emits `workspace/file-changed` (`created`,
`changed` or `deleted`) and informs any open handler for the changed document.
External changes are still only observed through the shell's provider watcher or
open-document refresh, so a file that is neither open nor written by the shell is
not watched.

## Security tradeoff

This is **broad write access**: the plugin can create, replace and delete any
non-reserved workspace file it can reach, not just a cache directory. The shell
keeps path containment, reserved-path denial, size/rate limits and the write
budget, but the permission is an integrity risk and the user sees it in consent.
Do not treat `workspace:files` as a cache-specific or low-risk grant.
