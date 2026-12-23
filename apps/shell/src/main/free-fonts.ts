/**
 * wordpad2 fork: the free fonts Settings > Fonts can download. Every one is under the SIL
 * Open Font License, from Google Fonts' own repository at one fixed commit; a file is
 * installed only when its git blob hash is the one listed here.
 */
export interface FreeFontFile {
  readonly name: string
  readonly size: number
  /** git blob hash: sha1 of "blob <size>\0" and the file */
  readonly sha: string
}

export interface FreeFont {
  /** the folder under ofl/ */
  readonly id: string
  readonly label: string
  readonly files: readonly FreeFontFile[]
}

const COMMIT = 'ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9'

export const freeFontUrl = (font: FreeFont, file: FreeFontFile): string =>
  `https://raw.githubusercontent.com/google/fonts/${COMMIT}/ofl/${font.id}/${file.name}`

export const FREE_FONTS: readonly FreeFont[] = [
  {
    id: 'nanumgothic',
    label: '나눔고딕',
    files: [
      {
        name: 'NanumGothic-Bold.ttf',
        size: 2073868,
        sha: '79a9bdc1fa190b5786b247bb5db6a00893e620fb',
      },
      {
        name: 'NanumGothic-ExtraBold.ttf',
        size: 2112720,
        sha: '71421fa852cec6dd4ebac084d5f790f933dd1b6c',
      },
      {
        name: 'NanumGothic-Regular.ttf',
        size: 2054744,
        sha: '2aa2b20905b4136808a0126d8e36e5c0f576715c',
      },
    ],
  },
  {
    id: 'nanummyeongjo',
    label: '나눔명조',
    files: [
      {
        name: 'NanumMyeongjo-Bold.ttf',
        size: 3074720,
        sha: '23b79de4816b8a302e2e1b9276d22a41ba1757c4',
      },
      {
        name: 'NanumMyeongjo-ExtraBold.ttf',
        size: 3180888,
        sha: '563257513ddac64b1fe1d4423bbd9cacb85bbeb3',
      },
      {
        name: 'NanumMyeongjo-Regular.ttf',
        size: 3058408,
        sha: '8c1bb666acfac3668c6b433b8419cd70d9140045',
      },
    ],
  },
  {
    id: 'nanumgothiccoding',
    label: '나눔고딕코딩',
    files: [
      {
        name: 'NanumGothicCoding-Bold.ttf',
        size: 2246168,
        sha: '1e7e29dc53b54994d8e4b525028632c1fcac7751',
      },
      {
        name: 'NanumGothicCoding-Regular.ttf',
        size: 2315852,
        sha: '9346104092819297f6adb86b00f627fe571a8a91',
      },
    ],
  },
  {
    id: 'nanumpenscript',
    label: '나눔손글씨 펜',
    files: [
      {
        name: 'NanumPenScript-Regular.ttf',
        size: 3201664,
        sha: '565747d0573126bb057d0675151c894bf019d7a5',
      },
    ],
  },
  {
    id: 'nanumbrushscript',
    label: '나눔손글씨 붓',
    files: [
      {
        name: 'NanumBrushScript-Regular.ttf',
        size: 3564804,
        sha: 'ddebf3ab673d384dad7fa09475887e750563f52f',
      },
    ],
  },
  {
    id: 'gowunbatang',
    label: '고운바탕',
    files: [
      {
        name: 'GowunBatang-Bold.ttf',
        size: 8178712,
        sha: '5c89211eaffc15f718f050269e0ee8f76eefd644',
      },
      {
        name: 'GowunBatang-Regular.ttf',
        size: 8433296,
        sha: 'f466518a681280c0d8ee1b35de520c4ea3127630',
      },
    ],
  },
  {
    id: 'gowundodum',
    label: '고운돋움',
    files: [
      {
        name: 'GowunDodum-Regular.ttf',
        size: 7229088,
        sha: '2d87cc83583a37bd7828c638eb9bab6df3cf596c',
      },
    ],
  },
  {
    id: 'ibmplexsanskr',
    label: 'IBM Plex Sans KR',
    files: [
      {
        name: 'IBMPlexSansKR-Bold.ttf',
        size: 2875584,
        sha: 'b2d9d12b0639f4e37ec3387db727a32e54bb1563',
      },
      {
        name: 'IBMPlexSansKR-ExtraLight.ttf',
        size: 2860324,
        sha: 'd062a6eac42d7bc1bc0f25166222ca0777b4d618',
      },
      {
        name: 'IBMPlexSansKR-Light.ttf',
        size: 2803868,
        sha: '3d7dab09b1f40aa5e246c9e7893024b13061181a',
      },
      {
        name: 'IBMPlexSansKR-Medium.ttf',
        size: 2866736,
        sha: '4f646f9e23a82ec8e8fd2eae4c24ff9446eb2880',
      },
      {
        name: 'IBMPlexSansKR-Regular.ttf',
        size: 2797100,
        sha: '71f8a43b5763be2bc881c6d957c3111bd842d783',
      },
      {
        name: 'IBMPlexSansKR-SemiBold.ttf',
        size: 2854744,
        sha: '860bf04b2e79a1714f3dbeb725bc077620998fc5',
      },
      {
        name: 'IBMPlexSansKR-Thin.ttf',
        size: 2519952,
        sha: '3919256a94a9db8000e74d478652bed9e429b52f',
      },
    ],
  },
  {
    id: 'gothica1',
    label: 'Gothic A1',
    files: [
      {
        name: 'GothicA1-Black.ttf',
        size: 2260752,
        sha: '0b40efc3639b27819baa80eb897d8d0df756e16a',
      },
      { name: 'GothicA1-Bold.ttf', size: 2287068, sha: '2513d58d80eae549ed176e0dfa9718e5e9899713' },
      {
        name: 'GothicA1-ExtraBold.ttf',
        size: 2281144,
        sha: '9a3e9394466fa002a334d53bd29a995769f1b121',
      },
      {
        name: 'GothicA1-ExtraLight.ttf',
        size: 2298392,
        sha: 'd6379329ac0adf7939fd51e24b81e5cb473c24d6',
      },
      {
        name: 'GothicA1-Light.ttf',
        size: 2298100,
        sha: '0f950e30755ef429fe870eeb1bd71400db800823',
      },
      {
        name: 'GothicA1-Medium.ttf',
        size: 2288824,
        sha: '0b3719130f3ec47889a0527747726970992d8a3d',
      },
      {
        name: 'GothicA1-Regular.ttf',
        size: 2295400,
        sha: 'f35bc30260e15fc76c97c79fbbc40d86b452c9f2',
      },
      {
        name: 'GothicA1-SemiBold.ttf',
        size: 2288560,
        sha: '1f943221d9fa845191bbd14a2fdd45ca6924200c',
      },
      { name: 'GothicA1-Thin.ttf', size: 2308312, sha: 'fa7084ac287434de08b415f335149b8190d5310d' },
    ],
  },
  {
    id: 'blackhansans',
    label: '검은고딕',
    files: [
      {
        name: 'BlackHanSans-Regular.ttf',
        size: 998424,
        sha: 'e0d7584294610df5ca721096e03a5c0b1dd2894e',
      },
    ],
  },
  {
    id: 'dohyeon',
    label: '도현',
    files: [
      {
        name: 'DoHyeon-Regular.ttf',
        size: 879764,
        sha: '25a2bec000b834f57887fe2b64225cd076b244d3',
      },
    ],
  },
  {
    id: 'jua',
    label: '주아',
    files: [
      { name: 'Jua-Regular.ttf', size: 2119352, sha: 'b2ac41e5b128d1455f3b49262a10a795f09f66d7' },
    ],
  },
  {
    id: 'songmyung',
    label: '송명',
    files: [
      {
        name: 'SongMyung-Regular.ttf',
        size: 2035300,
        sha: 'b0732bf5c8d8cb25fdadc2320299e7bb84d757b4',
      },
    ],
  },
  {
    id: 'gaegu',
    label: '개구',
    files: [
      { name: 'Gaegu-Bold.ttf', size: 2962664, sha: 'ac7bdfe501dddf0d3fc59a6063d2ce8542f85d13' },
      { name: 'Gaegu-Light.ttf', size: 3213004, sha: '5cfd840e5cd1bba7383b5281699a1ccfd15435e2' },
      { name: 'Gaegu-Regular.ttf', size: 3165816, sha: '1e28823982ecd330be1efa62c1ee56495ddae419' },
    ],
  },
  {
    id: 'himelody',
    label: '하이멜로디',
    files: [
      {
        name: 'HiMelody-Regular.ttf',
        size: 12623412,
        sha: '8724c5746b6b7255633e6cc97c06bdb96bba0b2a',
      },
    ],
  },
  {
    id: 'gamjaflower',
    label: '감자꽃',
    files: [
      {
        name: 'GamjaFlower-Regular.ttf',
        size: 12615444,
        sha: '02753cf3210529d630cf8bfeb1fde3e7895fb649',
      },
    ],
  },
  {
    id: 'sunflower',
    label: '해바라기',
    files: [
      { name: 'Sunflower-Bold.ttf', size: 746300, sha: '46be6991b1041bedc913848abbc7c1764f1c2783' },
      {
        name: 'Sunflower-Light.ttf',
        size: 758332,
        sha: '04567713aab64923688806184e1414016823a699',
      },
      {
        name: 'Sunflower-Medium.ttf',
        size: 770536,
        sha: '8caaeeb5aa106659c266809c02c56ace7125ee7d',
      },
    ],
  },
]
