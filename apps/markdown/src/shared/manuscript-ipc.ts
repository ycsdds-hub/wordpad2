/**
 * wordpad2: channels between the markdown editor's screen and its back end
 * for a manuscript folder (wordpad.json + scenes/*.md, see
 * packages/manuscript). Paths are relative to the manuscript folder.
 */
export const MANUSCRIPT_CHANNELS = {
  /** invoke → pick a folder in the system dialog; grants it to this tab. ManuscriptFolder | null */
  pick: 'wordpad2:manuscript-pick',
  /** invoke(root) → reopen a folder from the recent list. ManuscriptFolder | null */
  openRecent: 'wordpad2:manuscript-open-recent',
  /** invoke → the recent manuscript folders, newest first (string[]) */
  recent: 'wordpad2:manuscript-recent',
  /** invoke(path) → text, or null when the file does not exist */
  read: 'wordpad2:manuscript-read',
  /** invoke(path, text) */
  write: 'wordpad2:manuscript-write',
  /** invoke(path) */
  remove: 'wordpad2:manuscript-remove',
  /** invoke(path) → Uint8Array, or null */
  readBytes: 'wordpad2:manuscript-read-bytes',
  /** invoke(path, Uint8Array) */
  writeBytes: 'wordpad2:manuscript-write-bytes',
} as const

/** the window property the preload exposes the bridge under */
export const MANUSCRIPT_BRIDGE_KEY = 'wordpad2Manuscript'

export interface ManuscriptFolder {
  /** absolute folder path */
  root: string
  /** the folder's name, shown as the store label */
  label: string
}

export interface ManuscriptBridge {
  pick(): Promise<ManuscriptFolder | null>
  openRecent(root: string): Promise<ManuscriptFolder | null>
  recent(): Promise<string[]>
  read(path: string): Promise<string | null>
  write(path: string, text: string): Promise<void>
  remove(path: string): Promise<void>
  readBytes(path: string): Promise<Uint8Array | null>
  writeBytes(path: string, bytes: Uint8Array): Promise<void>
}

/** how many folders the recent list keeps */
export const RECENT_MANUSCRIPTS_MAX = 10
