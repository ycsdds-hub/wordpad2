export { advanceWidths, fileAdvanceWidths, type AdvanceStyle } from './advance'
export { findFontCovering, findSystemFont, isFamilyInstalled, isTruetype } from './font-locate'
export { configureMetricsCache, familyVerticalMetrics, type FaceVerticalMetrics } from './metrics'
export { allowedFontFamilies, allowedFontNames, familyInfoFor, type FamilyInfo } from './family-info' // wordpad2 fork: allowedFontNames
export { familyAllowed, isFreeLicense, isWindowsFamily, WINDOWS_FONT_FAMILIES } from './font-license' // wordpad2 fork
export { localFontNamesFor, type LocalFontFaceQuery, type LocalFontNames } from './local-font-names'
export { appleFontAssetRoots, configureExtraFontDirs } from './sfnt'
export { isWoff2, woff2ToSfnt } from './woff2'
