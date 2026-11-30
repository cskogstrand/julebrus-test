export interface User {
  id: string
  name: string
  username: string
  role: 'user' | 'admin'
}

export interface Participant {
  id: string
  name: string
  userId: string | null
}

export interface Entry {
  id: string
  name: string
  date: string
  bonus: boolean
  color: string
  sugar: string
  container: string
  photoId?: string
}

export interface Score {
  entryId: string
  participantId: string
  taste: number
  texture: number
  christmas: number
  positive: string
  negative: string
}

export interface Activity {
  id: string
  at: string
  text: string
}

export interface TasteTest {
  id: string
  name: string
  startDate: string
  endDate: string
  ownerId: string | null
  participants: Participant[]
  entries: Entry[]
  scores: Score[]
  activity: Activity[]
}

export interface AppState {
  user: User | null
  setupRequired: boolean
  tests: TasteTest[]
  users: (Pick<User, 'id' | 'name'> & Partial<Pick<User, 'username' | 'role'>>)[]
  tokens: { id: string; name: string; createdAt: string }[]
}
