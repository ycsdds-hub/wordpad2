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
    const id = newAssetId()
    const asset: Asset = {
      id,
      name: nextAssetName(list, '그림판'),
      file: assetFileFor(id, 'png'),
      width: Math.max(1, Math.round(size.width)),
      height: Math.max(1, Math.round(size.height)),
      kind: 'drawing',
    }
    await store.writeBytes(asset.file, png)
    await store.write(ASSETS_FILE, serializeAssets({ assets: [...list.assets, asset] }))
    return asset.file
  })
}
