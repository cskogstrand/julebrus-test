// A request the server refused. `status` tells a conflict (409) from the rest.
export class ApiError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

// POST JSON to the app's API. `path` is relative to /api/ ("tests/abc/scores"); a leading "/api/" is accepted too.
// Rejects with an ApiError carrying the server's Norwegian message.
export async function post<T = { id?: string }>(path: string, body: object = {}): Promise<T> {
  let response: Response
  try {
    response = await fetch('/api/' + path.replace(/^\/?(api\/)?/, ''), {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
  } catch {
    throw new Error('Fikk ikke kontakt med serveren. Sjekk tilkoblingen og prøv igjen.')
  }
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new ApiError(data.error || 'Kunne ikke lagre. Prøv igjen.', response.status)
  return data
}

// Makes a load where only the newest call counts. A call overtaken by a newer one resolves with that
// one, so whoever waits for it finds the newest state in place.
export function newestOnly(load: (isNewest: () => boolean) => Promise<void>) {
  let calls = 0
  let newest: Promise<void> | undefined
  return () => {
    const call = ++calls
    const isNewest = () => call === calls
    const done: Promise<void> = load(isNewest).then(() => (isNewest() ? undefined : newest))
    newest = done
    return done
  }
}
