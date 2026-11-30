import { useRef, useState } from 'react'
import { ImagePlus } from 'lucide-react'
import { avatarSrc } from '../model'
import { readPhoto } from '../photo'
import { Avatar, Button, ErrorNote } from '../ui'

// An account's picture with its actions. `picture` is the unsaved choice: a new JPEG, or null to remove.
export function PictureField({
  name,
  userId,
  picture,
  onPicture,
}: {
  name: string
  userId: string
  picture?: string | null
  onPicture: (picture: string | null) => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const [reading, setReading] = useState(false)
  const [error, setError] = useState('')
  const has = picture === undefined ? !!avatarSrc(userId) : picture !== null

  async function pick() {
    const file = input.current?.files?.[0]
    if (!file) return
    input.current!.value = ''
    setReading(true)
    setError('')
    try {
      onPicture(await readPhoto(file, 256))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Kunne ikke lese bildet. Prøv igjen.')
    } finally {
      setReading(false)
    }
  }

  return (
    <div className="picture-field" role="group" aria-label="Profilbilde" aria-busy={reading || undefined}>
      <Avatar name={name} userId={userId} picture={picture} />
      <div className="row">
        <label className="button secondary file-button">
          <ImagePlus size={18} aria-hidden="true" />
          {has ? 'Bytt bilde' : 'Velg bilde'}
          <input
            ref={input}
            className="sr-only"
            type="file"
            accept="image/*"
            disabled={reading}
            onChange={() => void pick()}
          />
        </label>
        {has && (
          <Button
            variant="secondary"
            disabled={reading}
            onClick={() => {
              setError('')
              onPicture(null)
              input.current?.focus()
            }}
          >
            Fjern bilde
          </Button>
        )}
      </div>
      <ErrorNote>{error}</ErrorNote>
    </div>
  )
}
