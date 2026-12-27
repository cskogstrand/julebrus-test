export interface User {
  id: string
  // firstName and lastName joined.
  name: string
  firstName: string
  lastName: string
  username: string
  role: 'user' | 'admin'
  // The sha256 of the account's picture. Absent without a picture.
  avatar?: string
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
  // One of its product's photos, shown before the product photo.
  photoId?: string
  // A linked entry: name is "<brand> <productName>", and name, brand, productName, color, sugar and
  // container are a copy of the product, refreshed on every read.
  productId?: string
  brand?: string
  productName?: string
  // Set only on entries redacted for the viewer. Never stored.
  hidden?: true
}

// The specific soda on the shelf. Unique by all five values, compared without regard to case.
export interface Product {
  id: string
  brand: string
  name: string
  color: string
  sugar: string
  container: string
  // The photos the viewer may see, newest first: the first is the product photo. Only in AppState.
  photos?: ProductPhoto[]
}

// A photo of a product. `date` orders them: a soda's date, or the day the photo was added on the
// product. testId and entryId name the soda it came from.
export interface ProductPhoto {
  id: string
  date: string
  testId?: string
  entryId?: string
}

export interface Score {
  entryId: string
  participantId: string
  taste: number
  texture: number
  // Absent in calendars without julescore.
  christmas?: number
  // Lukt, added in 2026. Absent on older scores, which are averaged over the other three.
  smell?: number
  positive: string
  negative: string
}

// A ten given up on another soda, sent with the score that takes it over. `previous` is that soda's score
// as the sender saw it.
export interface Lowered {
  entryId: string
  values: Partial<Record<'taste' | 'texture' | 'christmas' | 'smell', number>>
  previous: Score
}

// A participant who sits a soda out: not asked for points, and counted as done. Undone by
// removing it, or by the participant scoring the soda after all.
export interface Skip {
  entryId: string
  participantId: string
}

export interface Activity {
  id: string
  at: string
  text: string
}

// hidden: the server keeps future sodas secret from participants.
// peek: everything is sent, and the client keeps future doors closed until asked.
// open: everything is visible.
export type Reveal = 'hidden' | 'peek' | 'open'
// An API key sees what its account sees ('full') or what a participant sees ('participant').
export type TokenAccess = 'full' | 'participant'

export interface TasteTest {
  id: string
  name: string
  startDate: string
  endDate: string
  reveal: Reveal
  // The header picture, stored with the sodas' photos.
  photoId?: string
  ownerId: string | null
  participants: Participant[]
  entries: Entry[]
  scores: Score[]
  // Absent in tests saved before skips existed.
  skips?: Skip[]
  // The soda picked as winner among those sharing first place. Counts only while it is one of them.
  winnerId?: string
  // Each participant may give one ten per criterion. Absent, as in older calendars, means off.
  singleTen?: boolean
  // false leaves julescore out, for tastings that are not about Christmas. Absent, as in older calendars, means on.
  christmasScore?: boolean
  activity: Activity[]
}

// The values a test leader can pick for a soda, shared by the whole installation.
export interface SodaOptions {
  // hex is "#rrggbb": the soda's ribbon colour.
  colors: { name: string; hex: string }[]
  sugars: { name: string; sugarFree: boolean }[]
  containers: { name: string; shape: 'glass' | 'plastic' | 'can' }[]
}

export interface AppState {
  user: User | null
  setupRequired: boolean
  options: SodaOptions
  // Every product for admins and test leaders, otherwise those behind the sodas the viewer can see.
  products: Product[]
  tests: TasteTest[]
  // apiKeys is how many keys the account has, for administrators only.
  users: (Pick<User, 'id' | 'name' | 'firstName' | 'lastName'> &
    Partial<Pick<User, 'username' | 'role' | 'avatar'>> & { apiKeys?: number })[]
  tokens: { id: string; name: string; access: TokenAccess; createdAt: string }[]
}
