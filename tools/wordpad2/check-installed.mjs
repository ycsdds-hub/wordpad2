// wordpad2: launch the INSTALLED app (C:\Users\Chan\Programs\wordpad2) with a throwaway user-data dir and check it starts.
// usage: node tools/wordpad2/check-installed.mjs <repo root> <screenshot.png>
import { createRequire } from 'node:module'
import { mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
const require = createRequire(join(process.argv[2], 'package.json'))
const { _electron } = require('playwright')
const ud = mkdtempSync(join(tmpdir(), 'wp2-installed-'))
const app = await _electron.launch({ executablePath: 'C:/Users/Chan/Programs/wordpad2/wordpad2.exe', args: [`--user-data-dir=${ud}`] })
const page = await app.firstWindow()
await page.waitForSelector('img.logo-lockup', { timeout: 30000 })
await page.waitForTimeout(1500)
const name = await app.evaluate(({ app }) => app.getName())
const credit = await page.locator('.onb-credit').count()
console.log('name', name, 'credit', credit, 'title', await page.title())
await page.screenshot({ path: process.argv[3] })
await app.close()
