// POST JSON to the app's API. `path` is relative to /api/ ("tests/abc/scores"); a leading "/api/" is accepted too.
// Rejects with an Error carrying the server's Norwegian message.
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
  if (!response.ok) throw new Error(data.error || 'Kunne ikke lagre. Prøv igjen.')
  return data
}
