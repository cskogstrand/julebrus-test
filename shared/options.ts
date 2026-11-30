import type { SodaOptions } from './types.ts'

// In use until an administrator saves other lists.
export const defaultSodaOptions: SodaOptions = {
  colors: [
    { name: 'Rød', hex: '#e5484d' },
    { name: 'Brun', hex: '#9a5b2e' },
    { name: 'Oransje', hex: '#f08a24' },
    { name: 'Lilla', hex: '#8e5bd0' },
  ],
  sugars: [
    { name: 'Ja', sugarFree: false },
    { name: 'Nei', sugarFree: true },
  ],
  containers: [
    { name: 'Glassflaske', shape: 'glass' },
    { name: 'Plastflaske', shape: 'plastic' },
    { name: 'Aluboks', shape: 'can' },
  ],
}
