// wordpad2 fork: chapter drawings are PNG files in the manuscript's assets/, listed in assets.json
// (wordpad-assets/1, kind "drawing", named "그림판 N"), the same as the old wordpad writes them.
import {
  ASSETS_FILE,
  assetFileFor,
  newAssetId,
  nextAssetName,
  parseAssets,
  serializeAssets,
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
 * Saves a drawing's PNG. `file` is the picture it was drawn over: a PNG already in the list is
 * written in place; anything else (a new drawing, a JPG, a picture not in the list) becomes a new
 * drawing file and the original stays. Returns the file the picture should now point at.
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
    if (listed && listed.file.endsWith('.png')) {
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
