import { useEffect, useRef, useState } from 'react'
import { Camera, ImagePlus } from 'lucide-react'
import { jpegPrefix, maxPhotoBytes } from '../shared/photo'

function makePhoto(source: HTMLImageElement | HTMLVideoElement, width: number, height: number) {
  if (!width || !height) throw new Error('Bildet er ikke klart ennå.')
  const scale = Math.min(1, 960 / Math.max(width, height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width * scale))
  canvas.height = Math.max(1, Math.round(height * scale))
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Nettleseren kunne ikke klargjøre bildet.')
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height)
  const jpeg = canvas.toDataURL('image/jpeg', 0.76)
  if (
    !jpeg.startsWith(jpegPrefix) ||
    jpeg.length > jpegPrefix.length + Math.ceil(maxPhotoBytes / 3) * 4
  )
    throw new Error('Bildet er for stort. Prøv et mindre bilde.')
  return jpeg
}

async function readPhoto(file: File) {
  if (file.size > 32 * 1024 * 1024) throw new Error('Velg et bilde under 32 MiB.')
  const image = new Image()
  const url = URL.createObjectURL(file)
  try {
    image.src = url
    await image.decode().catch(() => {
      throw new Error('Kunne ikke lese bildet. Prøv en JPEG- eller PNG-fil.')
    })
    return makePhoto(image, image.naturalWidth, image.naturalHeight)
  } finally {
    URL.revokeObjectURL(url)
  }
}

function Webcam({ onPhoto, onClose }: { onPhoto: (photo: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    let closed = false
    let stream: MediaStream | undefined
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })
      .then((result) => {
        if (closed) result.getTracks().forEach((track) => track.stop())
        else {
          stream = result
          video.current!.srcObject = result
        }
      })
      .catch(() => setError('Kunne ikke åpne kameraet. Sjekk kameratilgangen eller velg et bilde.'))
    return () => {
      closed = true
      stream?.getTracks().forEach((track) => track.stop())
    }
  }, [])
  return (
    <>
      {!ready && !error && (
        <p className="jf-hint" role="status">
          Venter på kameraet …
        </p>
      )}
      {!error && (
        <video
          ref={video}
          autoPlay
          playsInline
          muted
          onLoadedData={() => setReady(true)}
          aria-label="Forhåndsvisning fra kameraet"
        />
      )}
      {error && (
        <p role="alert" className="jf-error">
          {error}
        </p>
      )}
      <div className="jf-photo-actions">
        {!error && (
          <button
            type="button"
            className="jf-button jf-primary"
            disabled={!ready}
            onClick={() => {
              const frame = video.current!
              try {
                onPhoto(makePhoto(frame, frame.videoWidth, frame.videoHeight))
              } catch (cause) {
                setError(cause instanceof Error ? cause.message : 'Kunne ikke ta bildet.')
              }
            }}
          >
            <Camera size={17} /> Ta bildet
          </button>
        )}
        <button type="button" className="jf-button" onClick={onClose}>
          Lukk kamera
        </button>
      </div>
    </>
  )
}

interface Props {
  preview?: string | null
  cameraOpen: boolean
  setCameraOpen: (open: boolean) => void
  onPhoto: (photo: string | null) => void
  run: (work: () => Promise<void>) => Promise<void>
}

export function EntryPhoto({ preview, cameraOpen, setCameraOpen, onPhoto, run }: Props) {
  const camera = useRef<HTMLInputElement>(null)
  const gallery = useRef<HTMLInputElement>(null)
  const mobile = window.matchMedia('(pointer: coarse)').matches
  function pick(input: HTMLInputElement) {
    const file = input.files?.[0]
    input.value = ''
    if (file) void run(async () => onPhoto(await readPhoto(file)))
  }
  return (
    <fieldset className="jf-photo">
      <legend>
        Bilde av brusen <small>(valgfritt)</small>
      </legend>
      {cameraOpen ? (
        <Webcam
          onClose={() => setCameraOpen(false)}
          onPhoto={(image) => {
            onPhoto(image)
            setCameraOpen(false)
          }}
        />
      ) : (
        <div className="jf-photo-row">
          {preview && <img src={preview} alt="Valgt bilde av brusen" />}
          <div className="jf-photo-actions">
            {(mobile || typeof navigator.mediaDevices?.getUserMedia === 'function') && (
              <button
                type="button"
                className="jf-button"
                onClick={() => (mobile ? camera.current?.click() : setCameraOpen(true))}
              >
                <Camera size={17} /> Ta bilde
              </button>
            )}
            <button type="button" className="jf-button" onClick={() => gallery.current?.click()}>
              <ImagePlus size={17} /> Velg bilde
            </button>
            {preview && (
              <button type="button" className="jf-link" onClick={() => onPhoto(null)}>
                Fjern bilde
              </button>
            )}
          </div>
          <input
            type="file"
            hidden
            ref={camera}
            accept="image/*"
            capture="environment"
            onChange={(e) => pick(e.currentTarget)}
          />
          <input
            type="file"
            hidden
            ref={gallery}
            accept="image/*"
            onChange={(e) => pick(e.currentTarget)}
          />
        </div>
      )}
    </fieldset>
  )
}
