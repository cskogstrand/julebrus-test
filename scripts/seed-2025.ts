import { resolve } from 'node:path'
import { seedArchive } from '../server/archive.ts'
import { openStore } from '../server/store.ts'

const path = process.env.JULEBRUS_DB || resolve('data/julebrus.sqlite')
if (path === ':memory:') throw new Error('Sett JULEBRUS_DB til en fil for å beholde 2025-arkivet.')
const db = openStore(path)
try {
  const { created } = seedArchive(db)
  console.log(
    created ? 'Importerte julebrustesten fra 2025.' : 'Julebrustesten fra 2025 finnes allerede.',
  )
} finally {
  db.close()
}
