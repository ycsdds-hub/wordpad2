import * as CFB from 'cfb'

/** wordpad2 fork: builds small Outlook mails (.msg) for the tests; no real mail is in the repository. */
export function buildMsg(options: {
  strings?: Record<string, string>
  streams?: Record<string, Uint8Array>
  internetCodepage?: number
  sent?: Date
  attachments?: { name: string; mime?: string; id?: string; data: Uint8Array }[]
}): Uint8Array {
  const cfb = CFB.utils.cfb_new()
  const add = (path: string, data: Uint8Array): void => {
    CFB.utils.cfb_add(cfb, `/${path}`, data)
  }
  const wide = (text: string): Uint8Array => Buffer.from(text, 'utf16le')
  const fixed = Buffer.alloc(32 + 32)
  fixed.writeUInt16LE(0x0003, 32)
  fixed.writeUInt16LE(0x3fde, 34)
  fixed.writeUInt32LE(options.internetCodepage ?? 65001, 40)
  if (options.sent) {
    fixed.writeUInt16LE(0x0040, 48)
    fixed.writeUInt16LE(0x0039, 50)
    fixed.writeBigUInt64LE(BigInt(options.sent.getTime() + 11644473600000) * 10000n, 56)
  }
  add('__properties_version1.0', fixed)
  for (const [id, text] of Object.entries(options.strings ?? {}))
    add(`__substg1.0_${id}001F`, wide(text))
  for (const [name, data] of Object.entries(options.streams ?? {})) add(`__substg1.0_${name}`, data)
  options.attachments?.forEach((file, index) => {
    const folder = `__attach_version1.0_#0000000${index}`
    add(`${folder}/__substg1.0_3707001F`, wide(file.name))
    if (file.mime) add(`${folder}/__substg1.0_370E001F`, wide(file.mime))
    if (file.id) add(`${folder}/__substg1.0_3712001F`, wide(file.id))
    add(`${folder}/__substg1.0_37010102`, file.data)
  })
  return new Uint8Array(CFB.write(cfb, { type: 'buffer' }) as Buffer)
}

/** RTF stored without compression, as [MS-OXRTFCP] allows; `rtf` holds one byte per character */
export function storedRtf(rtf: string): Uint8Array {
  const body = Buffer.from(rtf, 'latin1')
  const head = Buffer.alloc(16)
  head.writeUInt32LE(body.length + 12, 0)
  head.writeUInt32LE(body.length, 4)
  head.writeUInt32LE(0x414c454d, 8)
  return Buffer.concat([head, body])
}
