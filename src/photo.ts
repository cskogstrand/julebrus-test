import { jpegPrefix, maxPhotoBytes } from '../shared/photo'

const maxLength = jpegPrefix.length + Math.ceil(maxPhotoBytes / 3) * 4

// Encodes the picture as a JPEG small enough for the server. It is scaled down to fit 960px, or with
// `square` cropped around its centre to a square of at most that many pixels.
export function makePhoto(
  source: CanvasImageSource,
  width: number,
  height: number,
  square?: number,
) {
  if (!width || !height) throw new Error('Bildet er ikke klart ennå. Prøv igjen.')
  const side = Math.min(width, height)
  const [w, h] = square ? [side, side] : [width, height]
  const scale = Math.min(1, (square ?? 960) / Math.max(w, h))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(w * scale))
  canvas.height = Math.max(1, Math.round(h * scale))
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Bildet kunne ikke brukes. Prøv et annet bilde.')
  // JPEG has no transparency: see-through pictures get a white backdrop.
  ctx.fillStyle = 'white'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(source, (width - w) / 2, (height - h) / 2, w, h, 0, 0, canvas.width, canvas.height)
  for (const quality of [0.76, 0.6, 0.45]) {
    const jpeg = canvas.toDataURL('image/jpeg', quality)
    if (jpeg.startsWith(jpegPrefix) && jpeg.length <= maxLength) return jpeg
  }
  throw new Error('Bildet er for stort. Prøv et mindre bilde.')
}

export async function readPhoto(file: File, square?: number) {
  if (file.size > 32 * 1024 * 1024) throw new Error('Velg et bilde under 32 MB.')
  const image = new Image()
  const url = URL.createObjectURL(file)
  try {
    image.src = url
    await image.decode().catch(() => {
      throw new Error('Kunne ikke lese bildet. Prøv en JPEG- eller PNG-fil.')
    })
    return makePhoto(image, image.naturalWidth, image.naturalHeight, square)
  } finally {
    URL.revokeObjectURL(url)
  }
}
