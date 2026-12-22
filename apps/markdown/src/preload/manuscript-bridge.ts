/**
 * wordpad2: the manuscript folder bridge the preload exposes to the markdown
 * editor's screen (`window.wordpad2Manuscript`). Only invokes; the back end
 * (src/main/manuscript-main.ts) decides which folder this tab may reach.
 */
import type { IpcRenderer, WebFrame } from 'electron'
import { MANUSCRIPT_CHANNELS, type ManuscriptBridge } from '../shared/manuscript-ipc'

export function manuscriptBridge(
  ipc: Pick<IpcRenderer, 'invoke'>,
  frame: Pick<WebFrame, 'isWordMisspelled' | 'getWordSuggestions'>,
): ManuscriptBridge {
  return {
    pick: () => ipc.invoke(MANUSCRIPT_CHANNELS.pick),
    openRecent: (root) => ipc.invoke(MANUSCRIPT_CHANNELS.openRecent, root),
    recent: () => ipc.invoke(MANUSCRIPT_CHANNELS.recent),
    read: (path) => ipc.invoke(MANUSCRIPT_CHANNELS.read, path),
    write: (path, text) => ipc.invoke(MANUSCRIPT_CHANNELS.write, path, text),
    remove: (path) => ipc.invoke(MANUSCRIPT_CHANNELS.remove, path),
    readBytes: (path) => ipc.invoke(MANUSCRIPT_CHANNELS.readBytes, path),
    writeBytes: (path, bytes) => ipc.invoke(MANUSCRIPT_CHANNELS.writeBytes, path, bytes),
    openChapter: (path, title) => ipc.invoke(MANUSCRIPT_CHANNELS.openChapter, path, title),
    session: (patch) => ipc.invoke(MANUSCRIPT_CHANNELS.session, patch),
    resume: () => ipc.invoke(MANUSCRIPT_CHANNELS.resume),
    chapterTitle: (title) => ipc.invoke(MANUSCRIPT_CHANNELS.chapterTitle, title),
    releaseChapter: () => ipc.invoke(MANUSCRIPT_CHANNELS.releaseChapter),
    misspelled: (words) => words.map((word) => frame.isWordMisspelled(word)),
    suggestions: (word) => frame.getWordSuggestions(word),
  }
}
