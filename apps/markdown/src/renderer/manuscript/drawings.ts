// wordpad2 fork: chapter drawings are PNG files in the manuscript's assets/, listed in assets.json
// (wordpad-assets/1, kind "drawing", named "그림판 N"), the same as the old wordpad writes them.
import {
  ASSETS_FILE,
  MANIFEST_FILE,
  allScenes,
  assetFileFor,
  assetUsage,
  listedAssets,
  newAssetId,
  nextAssetName,
  parseAssets,
  parseManifest,
  serializeAssets,
  snapshotPath,
  type Asset,
  type AssetKind,
  type AssetList,
  type ProjectStore,
} from '@wordpad2/manuscript'

/** a new drawing's canvas (old wordpad NEW_DRAWING) */
export const NEW_DRAWING = { width: 600, height: 320 }

// one assets.json change at a time per store, so quick saves do not lose each other's entry
const tails = new WeakMap<ProjectStore, Promise<unknown>>()
function queued<T>(store: ProjectStore, run: () => Promise<T>): Promise<T> {
  const next = (tails.get(store) ?? Promise.resolve()).catch(() => {}).then(run)
  tails.set(store, next)
  return next
}

async function readList(store: ProjectStore): Promise<AssetList> {
  const parsed = parseAssets(await store.read(ASSETS_FILE))
  if (!parsed.ok) throw new Error(`${ASSETS_FILE}을 읽지 못해 저장하지 않았습니다: ${parsed.error}`)
  return parsed.list
}

/**
 * Saves a drawing's PNG. `file` is the picture it was drawn over: a drawing is
 * written in place; anything else (a new drawing, a pasted original, a picture not in the list)
 * becomes a new drawing file and the original stays: other pictures may be made from it. Returns the file the picture should now point at.
 */
export function saveDrawingFile(
  store: ProjectStore,
  file: string | null,
  png: Uint8Array,
  size: { width: number; height: number },
): Promise<string> {
  return queued(store, async () => {
    const list = await readList(store)
    const listed = file ? list.assets.find((a) => a.file === file) : undefined
    if (listed?.kind === 'drawing') {
      await store.writeBytes(listed.file, png)
      const assets = list.assets.map((a) => (a.id === listed.id ? { ...a, ...size } : a))
      await store.write(ASSETS_FILE, serializeAssets({ assets }))
      return listed.file
    }
    const asset = newAsset(list, 'png', size, true)
    await store.writeBytes(asset.file, png)
    await store.write(ASSETS_FILE, serializeAssets({ assets: [...list.assets, asset] }))
    return asset.file
  })
}

/** a new entry: "그림판 N" (a drawing, always PNG) or "그림 N" (a pasted picture as it came) */
function newAsset(
  list: AssetList,
  kind: AssetKind,
  size: { width: number; height: number },
  drawing: boolean,
): Asset {
  const id = newAssetId()
  return {
    id,
    name: nextAssetName(list, drawing ? '그림판' : '그림'),
    file: assetFileFor(id, kind),
    width: Math.max(1, Math.round(size.width)),
    height: Math.max(1, Math.round(size.height)),
    ...(drawing ? { kind: 'drawing' as const } : {}),
  }
}

/**
 * Saves a picture pasted or dropped into a chapter the old wordpad way: the original as "그림 N"
 * (shown in the picture list) and a PNG copy as the drawing "그림판 N", which the chapter shows and
 * the paint window draws on. Returns the drawing's file.
 */
export function savePastedPicture(
  store: ProjectStore,
  original: { bytes: Uint8Array; kind: AssetKind },
  png: Uint8Array,
  size: { width: number; height: number },
): Promise<string> {
  return queued(store, async () => {
    const list = await readList(store)
    const kept = newAsset(list, original.kind, size, false)
    const drawing = newAsset({ assets: [...list.assets, kept] }, 'png', size, true)
    await store.writeBytes(kept.file, original.bytes)
    await store.writeBytes(drawing.file, png)
    await store.write(ASSETS_FILE, serializeAssets({ assets: [...list.assets, kept, drawing] }))
    return drawing.file
  })
}

/**
 * Saves a spreadsheet's picture as a listed picture, not a drawing: drawing on it then makes a new
 * file and the workbook inside this one stays. Returns the file.
 */
export function saveSheetFile(
  store: ProjectStore,
  png: Uint8Array,
  size: { width: number; height: number },
): Promise<string> {
  return queued(store, async () => {
    const list = await readList(store)
    const asset = newAsset(list, 'png', size, false)
    await store.writeBytes(asset.file, png)
    await store.write(ASSETS_FILE, serializeAssets({ assets: [...list.assets, asset] }))
    return asset.file
  })
}

/** the pictures the paint window's list shows (the pasted originals, not the drawings) */
export const listPictures = async (store: ProjectStore): Promise<Asset[]> =>
  listedAssets(await readList(store))

/** where a picture is still used: how many chapters, and how many chapters' snapshots */
export interface PictureUse {
  chapters: number
  snapshots: number
}

/**
 * Deletes a listed picture and its file, unless a chapter, a snapshot or `openText` (the open
 * chapter as it is on screen, maybe not saved yet) still names it: then nothing changes and where
 * it is used comes back. Throws when that cannot be told (a broken wordpad.json or assets.json).
 */
export function removePicture(
  store: ProjectStore,
  file: string,
  openText: string,
): Promise<PictureUse | null> {
  return queued(store, async () => {
    const manifest = parseManifest((await store.read(MANIFEST_FILE)) ?? '')
    if (!manifest.ok) throw new Error(`${MANIFEST_FILE}: ${manifest.error}`)
    const scenes = allScenes(manifest.manifest.tree)
    const read = async (path: string) => (await store.read(path)) ?? ''
    const chapters = assetUsage(await Promise.all(scenes.map((s) => read(s.file))), file)
    const snapshots = assetUsage(
      await Promise.all(scenes.map((s) => read(snapshotPath(s.id)))),
      file,
    )
    const open = assetUsage([openText], file)
    if (chapters || snapshots || open) return { chapters: Math.max(chapters, open), snapshots }
    const list = await readList(store)
    // the list first: a crash in between leaves a spare file, not an entry without its picture
    await store.write(
      ASSETS_FILE,
      serializeAssets({ assets: list.assets.filter((a) => a.file !== file) }),
    )
    await store.remove(file)
    return null
  })
}
