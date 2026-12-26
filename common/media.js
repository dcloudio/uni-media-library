export const mediaTypes = [
  {value: 'image', label: '图片'},
  {value: 'video', label: '视频'},
  {value: 'audio', label: '音频'}
]

export function allowedMediaTypes(tabs) {
  const types = mediaTypes.map(item => item.value)
  if (!tabs.length || tabs.includes('all')) return types
  return types.filter(type => tabs.includes(type))
}

export function formatDuration(duration, fallback = '-') {
  const seconds = Number(duration)
  if (!Number.isFinite(seconds) || seconds <= 0) return fallback
  const total = Math.floor(seconds)
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor(total / 60) % 60
  const pad = value => String(value).padStart(2, '0')
  return `${hours ? hours + ':' + pad(minutes) : minutes}:${pad(total % 60)}`
}
