import type { WorkspacePath } from './contract'
import { basename } from './paths'

/** Shell-owned image previews read the full file once; keep the same cap as text. */
export const MAX_IMAGE_FILE_BYTES = 10 * 1024 * 1024

const IMAGE_MIME_TYPES: Readonly<Record<string, string>> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  jfif: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  bmp: 'image/bmp',
  ico: 'image/x-icon',
  svg: 'image/svg+xml',
}

/**
 * The shell's default preview surface is extension-based, so it matches the
 * default text surface's lack of content sniffing. The image element itself
 * verifies that the bytes decode. SVG is rendered only as an image source, never
 * as a document or frame, so scripts and external resources stay inert.
 */
export function imageMimeTypeForPath(path: WorkspacePath): string | undefined {
  const name = basename(path)
  const dot = name.lastIndexOf('.')
  if (dot < 0 || dot === name.length - 1) return undefined
  return IMAGE_MIME_TYPES[name.slice(dot + 1).toLowerCase()]
}

function base64(bytes: Uint8Array): string {
  let binary = ''
  const chunk = 0x8000
  for (let offset = 0; offset < bytes.byteLength; offset += chunk) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunk))
  }
  return btoa(binary)
}

/**
 * A blob URL keeps large previews out of the DOM string and lets the store
 * revoke it on close, reload, delete or workspace switch. Browsers always have
 * createObjectURL; the data URL fallback covers jsdom and other non-browser
 * tests.
 */
export function createImagePreviewUrl(bytes: Uint8Array, mimeType: string): string {
  if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    return URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: mimeType }))
  }
  return `data:${mimeType};base64,${base64(bytes)}`
}

export function revokeImagePreviewUrl(url: string | undefined): void {
  if (
    !url?.startsWith('blob:') ||
    typeof URL === 'undefined' ||
    typeof URL.revokeObjectURL !== 'function'
  ) {
    return
  }
  URL.revokeObjectURL(url)
}
