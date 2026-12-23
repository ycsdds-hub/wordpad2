import { useEffect, useState } from 'react'
import { addFontsText, type AddFontsKey } from '@genoffice/ui/strings-add-fonts'
import type { FontSettings } from '../../shared/home-api'
import { useI18n } from './locale'

/** wordpad2 fork: Settings > Fonts (apps/shell/src/main/added-fonts.ts) */
export function FontsPane() {
  const { lang } = useI18n()
  const t = (key: AddFontsKey) => addFontsText(lang, key)
  const [fonts, setFonts] = useState<FontSettings | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [result, setResult] = useState<'done' | 'failed' | null>(null)
  const [gotten, setGotten] = useState<readonly string[]>([])

  const refresh = () => window.aiOffice.fontSettings?.().then(setFonts)
  useEffect(() => {
    void refresh()
  }, [])

  const install = async (id: string, run: () => Promise<readonly string[] | null> | undefined) => {
    setBusy(id)
    setResult(null)
    try {
      const families = await run()
      // null: the file dialog was closed
      if (families) setResult(families.length > 0 ? 'done' : 'failed')
      if (families?.length) setGotten((ids) => [...ids, id])
    } catch {
      setResult('failed')
    } finally {
      await refresh()
      setBusy(null)
    }
  }

  if (!fonts) return null
  return (
    <>
      <h3 className="set-pane-title">{t('title')}</h3>
      <p className="set-field-desc">{t('intro')}</p>
      <p className="set-field-desc" role="status">
        {result && t(result)}
      </p>

      <div className="set-field-stack">
        <div className="set-field-label">{t('pcTitle')}</div>
        {fonts.installed.length === 0 && <div className="set-field-desc">{t('pcEmpty')}</div>}
        {fonts.installed.length > 0 && (
          <ul className="set-home-kinds-list set-font-list">
            {fonts.installed.map((font) => (
              <li key={font.family}>
                <label className="set-home-kind">
                  <input
                    type="checkbox"
                    checked={font.added}
                    onChange={(e) =>
                      void window.aiOffice
                        .setFontAdded?.(font.family, e.target.checked)
                        .then(refresh)
                    }
                  />
                  <span
                    className="set-home-kind-name"
                    style={{ fontFamily: `"${font.family.replace(/["\\]/g, '')}", sans-serif` }}
                  >
                    {font.family}
                  </span>
                  {!font.free && <span className="set-field-desc">{t('checkLicense')}</span>}
                </label>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="set-field-stack">
        <div className="set-field-label">{t('dlTitle')}</div>
        <div className="set-field-desc">{t('dlDesc')}</div>
        <ul className="set-home-kinds-list set-font-list">
          {fonts.free.map((font) => (
            <li className="set-home-kind" key={font.id}>
              <span className="set-home-kind-name">{font.label}</span>
              <span className="set-field-desc">{font.megabytes} MB</span>
              <button
                className="set-btn"
                disabled={busy !== null || gotten.includes(font.id)}
                aria-label={`${t('download')}: ${font.label}`}
                onClick={() => void install(font.id, () => window.aiOffice.downloadFont?.(font.id))}
              >
                {t(
                  busy === font.id
                    ? 'downloading'
                    : gotten.includes(font.id)
                      ? 'added'
                      : 'download',
                )}
              </button>
            </li>
          ))}
        </ul>
      </div>

      <div className="set-field-stack">
        <div className="set-field-desc">{t('fileDesc')}</div>
        <div className="set-btn-row">
          <button
            className="set-btn"
            disabled={busy !== null}
            onClick={() => void install('file', () => window.aiOffice.addFontFiles?.())}
          >
            {t('file')}
          </button>
        </div>
      </div>
    </>
  )
}
