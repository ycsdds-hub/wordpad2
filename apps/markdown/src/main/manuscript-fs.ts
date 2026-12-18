/**
 * wordpad2: a manuscript folder on disk as a `ProjectStore`. Every path comes
 * from the screen, so it must stay inside the folder; a write lands in a
 * temporary file first and is renamed over the target, so a crash never leaves
 * half a chapter (the same rule as the old wordpad app's Rust writer).
 */
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { basename, dirname, isAbsolute, relative, resolve } from 'node:path'
import type { ProjectStore } from '@wordpad2/manuscript'

/**
 * The absolute path of `rel` inside `root`, or null when `rel` is not a plain
 * relative path (absolute, a drive or UNC path, an empty, `.` or `..` part, a
 * NUL) or would land outside the folder.
 */
export function resolveInside(root: string, rel: unknown): string | null {
  if (typeof rel !== 'string' || rel === '' || rel.includes('\0')) return null
  if (isAbsolute(rel) || /^[a-zA-Z]:/.test(rel) || rel.startsWith('\\\\')) return null
  const parts = rel.split(/[\\/]/)
  if (parts.some((part) => part === '' || part === '.' || part === '..')) return null
  const base = resolve(root)
  const full = resolve(base, ...parts)
  const back = relative(base, full)
  if (back === '' || back.startsWith('..') || isAbsolute(back)) return null
  return full
}

function inside(root: string, rel: unknown): string {
  const full = resolveInside(root, rel)
  if (!full) throw new Error('manuscript: path outside the manuscript folder')
  return full
}

function isMissing(error: unknown): boolean {
  return (error as NodeJS.ErrnoException | null)?.code === 'ENOENT'
}

let tmpCounter = 0

/** errors Windows gives while another program (a reader, antivirus, the search indexer) has the file open */
const BUSY = new Set(['EPERM', 'EACCES', 'EBUSY'])

/**
 * rename, tried again for about a second while the target is busy: on Windows a
 * file another program is reading cannot be replaced for that moment.
 */
export async function renameRetrying(
  from: string,
  to: string,
  run: (from: string, to: string) => Promise<void> = rename,
  stepMs = 25,
): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    try {
      await run(from, to)
      return
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code
      if (!code || !BUSY.has(code) || attempt >= 8) throw error
      await new Promise((done) => setTimeout(done, stepMs * (attempt + 1)))
    }
  }
}

async function atomicWrite(full: string, data: string | Uint8Array): Promise<void> {
  await mkdir(dirname(full), { recursive: true })
  const tmp = `${full}.${process.pid}.${Date.now()}.${tmpCounter++}.tmp`
  try {
    await writeFile(tmp, data)
    await renameRetrying(tmp, full)
  } catch (error) {
    await rm(tmp, { force: true })
    throw error
  }
}

export function folderStore(root: string): ProjectStore {
  return {
    label: basename(resolve(root)),
    async read(path) {
      try {
        return await readFile(inside(root, path), 'utf8')
      } catch (error) {
        if (isMissing(error)) return null
        throw error
      }
    },
    async write(path, text) {
      if (typeof text !== 'string') throw new Error('manuscript: text must be a string')
      await atomicWrite(inside(root, path), text)
    },
    async remove(path) {
      await rm(inside(root, path), { force: true })
    },
    async readBytes(path) {
      try {
        return new Uint8Array(await readFile(inside(root, path)))
      } catch (error) {
        if (isMissing(error)) return null
        throw error
      }
    },
    async writeBytes(path, bytes) {
      if (!(bytes instanceof Uint8Array)) throw new Error('manuscript: bytes must be a Uint8Array')
      await atomicWrite(inside(root, path), bytes)
    },
  }
}
