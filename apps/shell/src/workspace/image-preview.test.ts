import { describe, expect, it, vi } from 'vitest'
import { createImagePreviewUrl, imageMimeTypeForPath, revokeImagePreviewUrl } from './image-preview'

describe('image preview helpers', () => {
  it.each([
    ['/photo.png', 'image/png'],
    ['/PHOTO.PNG', 'image/png'],
    ['/dir/photo.jpg', 'image/jpeg'],
    ['/dir/photo.JPEG', 'image/jpeg'],
    ['/anim.gif', 'image/gif'],
    ['/modern.webp', 'image/webp'],
    ['/next.avif', 'image/avif'],
    ['/old.bmp', 'image/bmp'],
    ['/icon.ico', 'image/x-icon'],
    ['/vector.svg', 'image/svg+xml'],
  ])('maps %s to %s', (path, mimeType) => {
    expect(imageMimeTypeForPath(path)).toBe(mimeType)
  })

  it.each(['/notes.txt', '/archive.bin', '/photo', '/photo.', '/photo.png.txt'])(
    'does not preview %s as an image',
    (path) => {
      expect(imageMimeTypeForPath(path)).toBeUndefined()
    },
  )

  it('falls back to a data URL when object URLs are unavailable', () => {
    const target = URL as unknown as {
      createObjectURL?: (blob: Blob) => string
      revokeObjectURL?: (url: string) => void
    }
    const originalCreate = target.createObjectURL
    const originalRevoke = target.revokeObjectURL
    target.createObjectURL = undefined
    target.revokeObjectURL = undefined
    try {
      const url = createImagePreviewUrl(new Uint8Array([1, 2, 3]), 'image/png')
      expect(url).toBe('data:image/png;base64,AQID')
      expect(() => revokeImagePreviewUrl(url)).not.toThrow()
    } finally {
      target.createObjectURL = originalCreate
      target.revokeObjectURL = originalRevoke
    }
  })

  it('uses object URLs when available and revokes only blobs', () => {
    const create = vi.fn(() => 'blob:preview-1')
    const revoke = vi.fn()
    const target = URL as unknown as {
      createObjectURL?: (blob: Blob) => string
      revokeObjectURL?: (url: string) => void
    }
    const originalCreate = target.createObjectURL
    const originalRevoke = target.revokeObjectURL
    target.createObjectURL = create
    target.revokeObjectURL = revoke
    try {
      expect(createImagePreviewUrl(new Uint8Array([1, 2]), 'image/png')).toBe('blob:preview-1')
      expect(create).toHaveBeenCalledWith(expect.any(Blob))
      revokeImagePreviewUrl('blob:preview-1')
      revokeImagePreviewUrl('data:image/png;base64,AQID')
      expect(revoke).toHaveBeenCalledTimes(1)
      expect(revoke).toHaveBeenCalledWith('blob:preview-1')
    } finally {
      target.createObjectURL = originalCreate
      target.revokeObjectURL = originalRevoke
    }
  })
})
