export function generateCoverURL (url, cropRule) {
  if (!cropRule) return url

  const isQuery = url.includes('?')
  const separator = isQuery ? '&' : '?'

  return url + separator + cropRule
}
