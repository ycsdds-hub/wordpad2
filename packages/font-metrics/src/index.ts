export { advanceWidths, fileAdvanceWidths, type AdvanceStyle } from './advance'
export { findFontCovering, findSystemFont, isFamilyInstalled, isTruetype } from './font-locate'
export { configureMetricsCache, familyVerticalMetrics, type FaceVerticalMetrics } from './metrics'
// wordpad2 fork: what the font pickers may offer
export {
  allowedFontFamilies,
  allowedFontNames,
  extraFonts,
  familyInfoFor,
  fontFileFamilies,
  rescanFonts,
  setAddedFonts,
  type ExtraFont,
  type FamilyInfo,
} from './family-info'
export {
  familyAllowed,
  isFreeLicense,
  isWindowsFamily,
  WINDOWS_FONT_FAMILIES,
} from './font-license' // wordpad2 fork
export { localFontNamesFor, type LocalFontFaceQuery, type LocalFontNames } from './local-font-names'
export { appleFontAssetRoots, configureExtraFontDirs } from './sfnt'
export { isWoff2, woff2ToSfnt } from './woff2'
