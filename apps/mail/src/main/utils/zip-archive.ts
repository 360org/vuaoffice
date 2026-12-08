import { deflateRawSync } from 'node:zlib'

// ponytail: Pure Node stdlib ZIP writer (CRC32 + deflateRawSync, ZIP32 limit <= 4GB, không cần thêm npm package ngoài).
// Nâng cấp sang streaming ZIP64 nếu cần đóng gói tệp đính kèm > 4GB.

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let i = 0; i < 256; i++) {
    let c = i
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    }
    table[i] = c >>> 0
  }
  return table
})()

export function crc32(buf: Buffer): number {
  let crc = 0xffffffff
  for (let i = 0; i < buf.length; i++) {
    crc = CRC32_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

export interface ZipEntryInput {
  name: string
  data: Buffer
}

/**
 * Đóng gói danh sách file thành ZIP buffer chuẩn (tương thích macOS Archive Utility / Windows Explorer / unzip).
 */
export function createZipBuffer(entries: ZipEntryInput[]): Buffer {
  const usedNames = new Set<string>()
  const localParts: Buffer[] = []
  const centralParts: Buffer[] = []
  let offset = 0

  const now = new Date()
  const dosTime =
    ((now.getHours() & 0x1f) << 11) |
    ((now.getMinutes() & 0x3f) << 5) |
    ((now.getSeconds() >> 1) & 0x1f)
  const dosDate =
    (((Math.max(1980, now.getFullYear()) - 1980) & 0x7f) << 9) |
    (((now.getMonth() + 1) & 0x0f) << 5) |
    (now.getDate() & 0x1f)

  for (const entry of entries) {
    // Khử path traversal & trùng tên file trong ZIP
    // eslint-disable-next-line no-control-regex
    const baseName = (entry.name || 'file.bin').replace(/^.*[\\/]/, '').replace(/[<>:"|?*\x00-\x1f]/g, '_') || 'file.bin'
    let uniqueName = baseName
    let suffix = 2
    while (usedNames.has(uniqueName.toLowerCase())) {
      const dot = baseName.lastIndexOf('.')
      uniqueName =
        dot > 0
          ? `${baseName.slice(0, dot)} (${suffix})${baseName.slice(dot)}`
          : `${baseName} (${suffix})`
      suffix++
    }
    usedNames.add(uniqueName.toLowerCase())

    const nameBuf = Buffer.from(uniqueName, 'utf8')
    const raw = entry.data
    const checksum = crc32(raw)
    const deflated = deflateRawSync(raw)
    const useDeflate = deflated.length < raw.length
    const compressed = useDeflate ? deflated : raw
    const method = useDeflate ? 8 : 0

    // Local file header (30 bytes)
    const localHeader = Buffer.alloc(30)
    localHeader.writeUInt32LE(0x04034b50, 0)
    localHeader.writeUInt16LE(20, 4) // version needed
    localHeader.writeUInt16LE(0x0800, 6) // UTF-8 filename flag
    localHeader.writeUInt16LE(method, 8)
    localHeader.writeUInt16LE(dosTime, 10)
    localHeader.writeUInt16LE(dosDate, 12)
    localHeader.writeUInt32LE(checksum, 14)
    localHeader.writeUInt32LE(compressed.length, 18)
    localHeader.writeUInt32LE(raw.length, 22)
    localHeader.writeUInt16LE(nameBuf.length, 26)
    localHeader.writeUInt16LE(0, 28)

    localParts.push(localHeader, nameBuf, compressed)

    // Central directory header (46 bytes)
    const centralHeader = Buffer.alloc(46)
    centralHeader.writeUInt32LE(0x02014b50, 0)
    centralHeader.writeUInt16LE(20, 4) // version made by
    centralHeader.writeUInt16LE(20, 6) // version needed
    centralHeader.writeUInt16LE(0x0800, 8) // UTF-8 flag
    centralHeader.writeUInt16LE(method, 10)
    centralHeader.writeUInt16LE(dosTime, 12)
    centralHeader.writeUInt16LE(dosDate, 14)
    centralHeader.writeUInt32LE(checksum, 16)
    centralHeader.writeUInt32LE(compressed.length, 20)
    centralHeader.writeUInt32LE(raw.length, 24)
    centralHeader.writeUInt16LE(nameBuf.length, 28)
    centralHeader.writeUInt16LE(0, 30) // extra len
    centralHeader.writeUInt16LE(0, 32) // comment len
    centralHeader.writeUInt16LE(0, 34) // disk start
    centralHeader.writeUInt16LE(0, 36) // internal attr
    centralHeader.writeUInt32LE(0, 38) // external attr
    centralHeader.writeUInt32LE(offset, 42)

    centralParts.push(centralHeader, nameBuf)
    offset += localHeader.length + nameBuf.length + compressed.length
  }

  const centralBuf = Buffer.concat(centralParts)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(0, 4)
  eocd.writeUInt16LE(0, 6)
  eocd.writeUInt16LE(entries.length, 8)
  eocd.writeUInt16LE(entries.length, 10)
  eocd.writeUInt32LE(centralBuf.length, 12)
  eocd.writeUInt32LE(offset, 16)
  eocd.writeUInt16LE(0, 20)

  return Buffer.concat([...localParts, centralBuf, eocd])
}
