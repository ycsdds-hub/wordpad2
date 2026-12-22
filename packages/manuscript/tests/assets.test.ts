// wordpad2 fork: ported from wordpad src/domain/assets.test.ts (the list part)
import { describe, expect, it } from 'vitest'
import {
  assetUsage,
  assetFileFor,
  newAssetId,
  nextAssetName,
  parseAssets,
  serializeAssets,
  type AssetList,
} from '../src/assets'

describe('assetUsage', () => {
  it('counts the texts that name the file: a picture, a merged picture record, an <img>', () => {
    const file = 'assets/a1.png'
    expect(
      assetUsage(
        [
          '![그림|30](assets/a1.png) ![x](assets/a1.png)',
          '![x](assets/b.png "wp-layers assets/c.png@base assets/a1.png@1,2,3,4")',
          '<img src="assets/a1.png">',
          '![x](assets/a10.png)',
          '글',
        ],
        file,
      ),
    ).toBe(3)
  })
})

describe('에셋 목록', () => {
  const list: AssetList = {
    assets: [{ id: 'a1', name: '그림 2', file: 'assets/a1.png', width: 10, height: 20 }],
  }

  it('저장한 것을 그대로 읽는다, 없으면 빈 목록', () => {
    expect(parseAssets(serializeAssets(list))).toEqual({ ok: true, list })
    expect(parseAssets(null)).toEqual({ ok: true, list: { assets: [] } })
  })

  it('망가졌거나 폴더 밖 파일을 가리키면 오류', () => {
    expect(parseAssets('{').ok).toBe(false)
    const bad = serializeAssets({ assets: [{ ...list.assets[0]!, file: '../x.png' }] })
    expect(parseAssets(bad).ok).toBe(false)
  })

  it('다음 이름은 가장 큰 번호 + 1', () => {
    expect(nextAssetName({ assets: [] })).toBe('그림 1')
    expect(nextAssetName(list)).toBe('그림 3')
    expect(nextAssetName(list, '그림판')).toBe('그림판 1')
    expect(
      nextAssetName(
        { assets: [{ ...list.assets[0]!, name: '그림판 4', kind: 'drawing' }] },
        '그림판',
      ),
    ).toBe('그림판 5')
  })
})

describe('새 그림 파일', () => {
  it('id는 12자, 파일은 assets/<id>.png', () => {
    const id = newAssetId()
    expect(id).toMatch(/^[a-f0-9]{12}$/)
    expect(assetFileFor(id, 'png')).toBe(`assets/${id}.png`)
  })
})
