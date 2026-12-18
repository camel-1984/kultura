export type PhotoEntry = { id: string; addedAt: number; date: string; ratio: number }
type PhotoChoice = { id: string; name: string }
export type GalleryResult = { allowed: boolean; items: { id: string; date: number | null }[]; total: number }
export type PhotoImport = { entry?: PhotoEntry; name: string; error?: string }
export type BludoBridge = { drop: (...files: File[]) => Promise<PhotoChoice[]> }
export const bludoDropChannel = 'kultura:bludo:drop'
