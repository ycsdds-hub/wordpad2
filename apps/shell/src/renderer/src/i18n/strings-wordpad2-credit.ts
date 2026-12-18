// wordpad2 fork: the first-run note on the app wordpad2 is built from.
// Written outside the upstream string tables on purpose: those tables swap the
// upstream product name for "wordpad2", and this note has to keep the real names.
import type { Lang } from '@genoffice/i18n'

interface CreditText {
  title: string
  body: string
  licenses: string
}

const KO: CreditText = {
  title: '바탕이 된 앱',
  body:
    'wordpad2는 오픈소스 문서 편집기 이음오피스(IeumOffice)를 바탕으로 만들었습니다. ' +
    '이음오피스는 GenOffice에서 갈라져 나온 앱이며, 두 앱 모두 Apache License 2.0으로 공개되어 있습니다. ' +
    'wordpad2는 두 앱과 별개의 앱이며, 그 개발자들의 후원이나 보증을 받지 않습니다.',
  licenses: '라이선스 고지 보기',
}

const EN: CreditText = {
  title: 'Built on',
  body:
    'wordpad2 is built on the open-source office app IeumOffice, ' +
    'itself a fork of GenOffice; both are released under the Apache License 2.0. ' +
    'wordpad2 is a separate app, not sponsored or endorsed by their developers.',
  licenses: 'View license notices',
}

export function creditText(lang: Lang): CreditText {
  return lang === 'ko' ? KO : EN
}
