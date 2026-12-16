export interface GalleryPhoto {
  id: string
  url: string
  storagePath: string
  width: number
  height: number
}

export interface EventGallery {
  published: boolean
  consentAt: string | null
  photos: GalleryPhoto[]
}

export const EMPTY_GALLERY: EventGallery = { published: false, consentAt: null, photos: [] }

export const GALLERY_MAX_PHOTOS = 7
export const GALLERY_MIN_WIDTH = 1080
export const GALLERY_MIN_HEIGHT = 1350
// Input limit only: every photo is re-encoded to 1080×1350 WebP before upload.
export const GALLERY_MAX_BYTES = 15 * 1024 * 1024
export const GALLERY_ACCEPT = 'image/jpeg,image/png,image/webp'

const TARGET_RATIO = 4 / 5
// A phone export of a 4:5 crop is rarely exact to the pixel.
const RATIO_TOLERANCE = 0.02

export type PhotoVerdict = 'ok' | 'recorte' | 'pequena' | 'pesada' | 'formato'

export interface PhotoCheck {
  verdict: PhotoVerdict
  blocking: boolean
  label: string
}

function ratioLabel(width: number, height: number): string {
  const ratio = width / height
  const known: [number, string][] = [
    [4 / 5, '4:5'],
    [1, '1:1'],
    [3 / 4, '3:4'],
    [2 / 3, '2:3'],
    [9 / 16, '9:16'],
    [4 / 3, '4:3'],
    [3 / 2, '3:2'],
    [16 / 9, '16:9'],
  ]
  const match = known.find(([value]) => Math.abs(ratio - value) / value <= RATIO_TOLERANCE)
  return match ? match[1] : ratio > 1 ? 'horizontal' : 'vertical'
}

export function checkPhoto(type: string, bytes: number, width: number, height: number): PhotoCheck {
  if (!GALLERY_ACCEPT.split(',').includes(type)) {
    return { verdict: 'formato', blocking: true, label: 'Formato no permitido. Usa JPG, PNG o WebP.' }
  }
  if (bytes > GALLERY_MAX_BYTES) {
    return { verdict: 'pesada', blocking: true, label: 'Supera 15 MB. Usa una versión más liviana.' }
  }
  const off = Math.abs(width / height - TARGET_RATIO) / TARGET_RATIO > RATIO_TOLERANCE
  // Size is judged on what remains after the centered 4:5 crop.
  const cropWidth = off ? Math.round(Math.min(width, height * TARGET_RATIO)) : width
  const cropHeight = off ? Math.round(Math.min(height, width / TARGET_RATIO)) : height
  if (cropWidth < GALLERY_MIN_WIDTH || cropHeight < GALLERY_MIN_HEIGHT) {
    return {
      verdict: 'pequena',
      blocking: true,
      label: off
        ? `Muy pequeña: al recortarla a 4:5 queda de ${cropWidth} × ${cropHeight} px. Mínimo ${GALLERY_MIN_WIDTH} × ${GALLERY_MIN_HEIGHT} px.`
        : `Muy pequeña. Mínimo ${GALLERY_MIN_WIDTH} × ${GALLERY_MIN_HEIGHT} px.`,
    }
  }
  if (off) {
    return {
      verdict: 'recorte',
      blocking: false,
      label: `Proporción ${ratioLabel(width, height)}. Se recortará al centro en formato 4:5.`,
    }
  }
  return { verdict: 'ok', blocking: false, label: 'Lista: formato 4:5.' }
}

export function readImageSize(file: File): Promise<{ width: number; height: number; url: string }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight, url })
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('No se pudo leer la imagen.'))
    }
    img.src = url
  })
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality))
}

// Center-crops to 4:5 and re-encodes at exactly 1080×1350, so every stored
// photo weighs ~150–400 KB regardless of what the camera produced. Falls
// back to JPEG where the browser can't encode WebP.
export async function optimizePhoto(objectUrl: string): Promise<Blob> {
  const img = new Image()
  img.src = objectUrl
  await img.decode()

  const sourceRatio = img.naturalWidth / img.naturalHeight
  const sw = sourceRatio > TARGET_RATIO ? img.naturalHeight * TARGET_RATIO : img.naturalWidth
  const sh = sourceRatio > TARGET_RATIO ? img.naturalHeight : img.naturalWidth / TARGET_RATIO
  const sx = (img.naturalWidth - sw) / 2
  const sy = (img.naturalHeight - sh) / 2

  const canvas = document.createElement('canvas')
  canvas.width = GALLERY_MIN_WIDTH
  canvas.height = GALLERY_MIN_HEIGHT
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('No se pudo procesar la imagen.')
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height)

  const webp = await canvasToBlob(canvas, 'image/webp', 0.82)
  if (webp && webp.type === 'image/webp') return webp
  const jpeg = await canvasToBlob(canvas, 'image/jpeg', 0.85)
  if (!jpeg) throw new Error('No se pudo procesar la imagen.')
  return jpeg
}

export function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}
