/** Packs files into a zip without pressing them smaller, which every system can open. */
const TABLE = Uint32Array.from({ length: 256 }, (_, i) => { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0 })
export const crc32 = (d: Uint8Array) => { let c = 0xffffffff; for (const b of d) c = TABLE[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }
export function zip(files: { name: string; data: string | Uint8Array }[], when = new Date()): Uint8Array {
  const enc = new TextEncoder(), parts: Uint8Array[] = [], list: Uint8Array[] = [], date = ((Math.max(1980, when.getFullYear()) - 1980) << 9) | ((when.getMonth() + 1) << 5) | when.getDate(), time = (when.getHours() << 11) | (when.getMinutes() << 5) | (when.getSeconds() >> 1)
  let at = 0
  const head = (n: number, set: [number, 2 | 4, number][]) => { const b = new Uint8Array(n), v = new DataView(b.buffer); for (const [p, s, x] of set) if (s === 2) v.setUint16(p, x, true); else v.setUint32(p, x, true); return b }
  for (const f of files) {
    const name = enc.encode(f.name), data = typeof f.data === 'string' ? enc.encode(f.data) : f.data, crc = crc32(data), same: [number, 2 | 4, number][] = [[0, 2, 20], [2, 2, 0x800], [4, 2, 0], [6, 2, time], [8, 2, date], [10, 4, crc], [14, 4, data.length], [18, 4, data.length], [22, 2, name.length], [24, 2, 0]]
    parts.push(head(30, [[0, 4, 0x04034b50], ...same.map(([p, s, x]): [number, 2 | 4, number] => [p + 4, s, x])]), name, data)
    list.push(head(46, [[0, 4, 0x02014b50], [4, 2, 20], ...same.map(([p, s, x]): [number, 2 | 4, number] => [p + 6, s, x]), [42, 4, at]]), name)
    at += 30 + name.length + data.length
  }
  const size = list.reduce((s, b) => s + b.length, 0), all = [...parts, ...list, head(22, [[0, 4, 0x06054b50], [8, 2, files.length], [10, 2, files.length], [12, 4, size], [16, 4, at]])], out = new Uint8Array(at + size + 22)
  let p = 0
  for (const b of all) { out.set(b, p); p += b.length }
  return out
}
