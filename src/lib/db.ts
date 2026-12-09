import { openDB, type DBSchema } from 'idb'
import {
  DEFAULT_SETTINGS,
  SHAPE_PALETTE,
  captionFontOf,
  introWhenOf,
  wallMotionOf,
  themeOf,
  rollWallSeed,
  shapeOf,
  type AnimationStyle,
  type ProjectRecord,
  type Settings,
  type ShapeColor,
  type ShapeColors,
  type ShapeKind,
} from './types'

interface Schema extends DBSchema {
  projects: { key: string; value: ProjectRecord }
  logos: { key: string; value: Blob }
}

function knownStyle(style: AnimationStyle | undefined): AnimationStyle {
  if (style === 'arrows' || style === 'wall') return style
  return 'pen'
}

function knownWallSeed(value: unknown): number {
  const n = typeof value === 'number' ? Math.round(value) : 0
  if (Number.isFinite(n) && n > 0) return n
  return rollWallSeed()
}

function knownShapeColors(value: unknown): ShapeColors {
  if (!value || typeof value !== 'object') return {}
  const source = value as Record<string, unknown>
  const colors: ShapeColors = {}
  for (const shape of ['arrow', 'heart', 'star'] as const satisfies readonly ShapeKind[]) {
    const id = source[shape]
    if (typeof id === 'string' && SHAPE_PALETTE.some((color) => color.id === id)) colors[shape] = id as ShapeColor
  }
  return colors
}

const dbPromise = openDB<Schema>('logo-loops', 1, {
  upgrade(db) {
    db.createObjectStore('projects', { keyPath: 'id' })
    db.createObjectStore('logos')
  },
})

export async function listProjects(): Promise<ProjectRecord[]> {
  const db = await dbPromise
  const all = await db.getAll('projects')
  return all.sort((a, b) => b.updatedAt - a.updatedAt)
}

export async function getProject(id: string): Promise<ProjectRecord | undefined> {
  const db = await dbPromise
  const p = await db.get('projects', id)
  if (!p) return undefined
  // Fill in any settings added after this project was created.
  return {
    ...p,
    settings: {
      ...DEFAULT_SETTINGS,
      ...p.settings,
      style: knownStyle(p.settings.style),
      shape: shapeOf(p.settings.shape),
      shapeColors: knownShapeColors(p.settings.shapeColors),
      wallSeed: knownWallSeed(p.settings.wallSeed),
      introWhen: introWhenOf(p.settings.introWhen),
      captionFont: captionFontOf(p.settings.captionFont),
      wallMotion: wallMotionOf(p.settings.wallMotion),
      theme: themeOf(p.settings.theme),
    },
  }
}

export async function createProject(name: string): Promise<ProjectRecord> {
  const now = Date.now()
  const project: ProjectRecord = {
    id: crypto.randomUUID(),
    name: name.trim() || 'Untitled',
    createdAt: now,
    updatedAt: now,
    settings: { ...DEFAULT_SETTINGS, wallSeed: rollWallSeed() },
    logoName: null,
    thumbnail: null,
  }
  const db = await dbPromise
  await db.put('projects', project)
  return project
}

export async function updateProject(
  id: string,
  patch: Partial<Omit<ProjectRecord, 'id' | 'settings'>> & { settings?: Settings },
): Promise<void> {
  const db = await dbPromise
  const tx = db.transaction('projects', 'readwrite')
  const existing = await tx.store.get(id)
  if (!existing) return
  await tx.store.put({ ...existing, ...patch, updatedAt: Date.now() })
  await tx.done
}

export async function deleteProject(id: string): Promise<void> {
  const db = await dbPromise
  const tx = db.transaction(['projects', 'logos'], 'readwrite')
  await tx.objectStore('projects').delete(id)
  await tx.objectStore('logos').delete(id)
  await tx.done
}

/** "Name" → "Name Copy", then "Name Copy 1", "Name Copy 2", skipping names already used. */
export function nextCopyName(sourceName: string, existingNames: Iterable<string>): string {
  const base = sourceName.replace(/ (?:[Cc]opy)+(?: \d+)?$/, '')
  const taken = new Set(existingNames)
  if (!taken.has(`${base} Copy`)) return `${base} Copy`
  let n = 1
  while (taken.has(`${base} Copy ${n}`)) n += 1
  return `${base} Copy ${n}`
}

export async function duplicateProject(id: string): Promise<ProjectRecord | undefined> {
  const db = await dbPromise
  const now = Date.now()
  const tx = db.transaction(['projects', 'logos'], 'readwrite')
  const projects = tx.objectStore('projects')
  const source = await projects.get(id)
  if (!source) {
    await tx.done
    return undefined
  }
  const existing = await projects.getAll()
  const logo = await tx.objectStore('logos').get(id)
  const copy: ProjectRecord = {
    ...source,
    id: crypto.randomUUID(),
    name: nextCopyName(
      source.name,
      existing.map((project) => project.name),
    ),
    createdAt: now,
    updatedAt: now,
    settings: { ...source.settings, wallSeed: rollWallSeed() },
  }
  await projects.put(copy)
  if (logo) await tx.objectStore('logos').put(logo, copy.id)
  await tx.done
  return copy
}

export async function getLogo(id: string): Promise<Blob | undefined> {
  const db = await dbPromise
  return db.get('logos', id)
}

export async function putLogo(id: string, blob: Blob): Promise<void> {
  const db = await dbPromise
  await db.put('logos', blob, id)
}
