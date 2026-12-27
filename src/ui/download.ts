export function save(data: Blob | string, name: string, type = '') {
  const u = typeof data === 'string' && data.startsWith('data:') ? data : URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type })), a = document.createElement('a')
  a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000)
}
