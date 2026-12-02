import { useEffect, useRef, useState } from 'react'
import { Camera, ImagePlus, Trash2 } from 'lucide-react'
import { makePhoto, readPhoto } from '../photo'
import { Bottle, Button, ErrorNote } from '../ui'

// Phones offer the camera in the file picker itself, so only a mouse-driven screen gets the webcam button.
export const webcam = () =>
  !window.matchMedia('(pointer: coarse)').matches &&
  typeof navigator.mediaDevices?.getUserMedia === 'function'

// The soda's portrait with its photo actions. `photo` is the unsaved choice: a new JPEG, or null to remove.
export function PhotoCell({
  testId,
  color,
  container,
  photoId,
  productId,
  photo,
  about,
  onPhoto,
  onCamera,
  onError,
}: {
  testId?: string
  color: string
  container: string
  photoId?: string
  productId?: string
  photo?: string | null
  // What the photo belongs to, for the button labels: "luke 5, Coop Julebrus".
  about: string
  onPhoto: (photo: string | null) => void
  // Opens the webcam preview. Phones pick "Ta bilde" in the file picker instead.
  onCamera: () => void
  onError: (message: string) => void
}) {
  const gallery = useRef<HTMLInputElement>(null)
  const [reading, setReading] = useState(false)
  const has = photo === undefined ? !!photoId : photo !== null

  async function pick(input: HTMLInputElement) {
    const file = input.files?.[0]
    input.value = ''
    if (!file) return
    setReading(true)
    try {
      onPhoto(await readPhoto(file))
    } catch (cause) {
      onError(cause instanceof Error ? cause.message : 'Kunne ikke lese bildet. Prøv igjen.')
    } finally {
      setReading(false)
    }
  }

  const choose = has ? 'Bytt bilde' : 'Velg bilde'
  return (
    <div className="photo-cell" aria-busy={reading || undefined}>
      {photo ? (
        <img className="bottle" src={photo} alt="" />
      ) : (
        <Bottle
          entry={{ color, container, productId, photoId: photo === null ? undefined : photoId }}
          testId={testId}
        />
      )}
      <div className="photo-actions">
        <button
          type="button"
          className="row-action"
          aria-label={`${choose} for ${about}`}
          title={choose}
          disabled={reading}
          onClick={() => gallery.current?.click()}
        >
          <ImagePlus size={16} aria-hidden="true" />
          <span>{choose}</span>
        </button>
        {webcam() && (
          <button
            type="button"
            className="row-action"
            aria-label={`Ta bilde av ${about}`}
            title="Ta bilde"
            disabled={reading}
            onClick={onCamera}
          >
            <Camera size={16} aria-hidden="true" />
            <span>Ta bilde</span>
          </button>
        )}
        {has && (
          <button
            type="button"
            className="row-action quiet"
            aria-label={`Fjern bildet av ${about}`}
            title="Fjern bilde"
            disabled={reading}
            onClick={() => onPhoto(null)}
          >
            <Trash2 size={16} aria-hidden="true" />
            <span>Fjern bilde</span>
          </button>
        )}
      </div>
      <input
        type="file"
        hidden
        ref={gallery}
        accept="image/*"
        onChange={(event) => void pick(event.currentTarget)}
      />
    </div>
  )
}

export function Webcam({
  about,
  onPhoto,
  onClose,
}: {
  about: string
  onPhoto: (photo: string) => void
  onClose: () => void
}) {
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
      .catch(() =>
        setError('Kunne ikke åpne kameraet. Gi nettleseren kameratilgang, eller velg et bilde.'),
      )
    return () => {
      closed = true
      stream?.getTracks().forEach((track) => track.stop())
    }
  }, [])
  return (
    <div className="webcam">
      <p className="webcam-title">Bilde av {about}</p>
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
      {!ready && !error && (
        <p className="muted small" role="status">
          Venter på kameraet …
        </p>
      )}
      <ErrorNote>{error}</ErrorNote>
      <div className="row">
        {!error && (
          <Button
            compact
            disabled={!ready}
            onClick={() => {
              const frame = video.current!
              try {
                onPhoto(makePhoto(frame, frame.videoWidth, frame.videoHeight))
              } catch (cause) {
                setError(
                  cause instanceof Error ? cause.message : 'Kunne ikke ta bildet. Prøv igjen.',
                )
              }
            }}
          >
            <Camera size={16} aria-hidden="true" />
            Ta bildet
          </Button>
        )}
        <Button variant="secondary" compact onClick={onClose}>
          Lukk kameraet
        </Button>
      </div>
    </div>
  )
}
