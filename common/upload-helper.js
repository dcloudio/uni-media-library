const imageExtname = ['.jpg', '.jpeg', '.png', '.gif', '.bmp', '.webp']
const videoExtname = ['.mp4', '.avi', '.mov', '.rmvb', '.rm', '.flv', '.3gp', '.wmv', '.mkv']
const audioExtname = ['.mp3', '.wav', '.m4a', '.aac', '.ogg', '.flac']
export const extnameMap = {
  all: [...imageExtname, ...videoExtname, ...audioExtname],
  image: imageExtname,
  video: videoExtname,
  audio: audioExtname
}

const mimeExtensions = {
  'image/jpeg': 'jpg',
  'video/quicktime': 'mov',
  'audio/mpeg': 'mp3',
  'audio/mp4': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/x-wav': 'wav',
  'audio/wave': 'wav',
  'audio/x-aac': 'aac',
  'audio/x-flac': 'flac',
  'application/ogg': 'ogg'
}

// 文件选择、拖放和粘贴共用同一套规则，云端路径和上报的扩展名保持一致。
export function resolveFileType(file) {
  const name = file.name || (file.path || '').split(/[?#]/)[0]
  const ext = name.match(/\.([a-z0-9]+)$/i)?.[1].toLowerCase()
  const mime = (file.type || file.fileType || file.mediaType || '').toLowerCase().split(';')[0]
  const [type, subtype] = mime.split('/')
  const fallback = mimeExtensions[mime] || subtype
  // 部分浏览器将 M4A 标为 video/mp4，或完全不提供 MIME。
  if (type === 'audio' || mime === 'application/ogg' || (type === 'video' && ext === 'm4a')) {
    const fileType = ext || fallback
    return audioExtname.includes('.' + fileType) ? {mediaType: 'audio', fileType} : {}
  }
  if (type === 'image' || type === 'video') {
    return {mediaType: type, fileType: extnameMap[type].includes('.' + ext) ? ext : fallback}
  }
  if (audioExtname.includes('.' + ext)) return {mediaType: 'audio', fileType: ext}
  if (imageExtname.includes('.' + ext)) return {mediaType: 'image', fileType: ext}
  if (videoExtname.includes('.' + ext)) return {mediaType: 'video', fileType: ext}
  if (file.duration && file.width) return {mediaType: 'video', fileType: ext}
  return {}
}

export async function getFileAttributes(file, mediaType) {
  if (mediaType === 'image') {
    return new Promise(resolve => {
      uni.getImageInfo({
        src: file.path,
        success: ({width, height}) => resolve({width, height}),
        fail: () => resolve({})
      })
    })
  }
  if (mediaType !== 'audio' && mediaType !== 'video') return {}

  const attributes = {}
  if (mediaType === 'video') {
    attributes.width = file.width
    attributes.height = file.height
  }
  if (Number.isFinite(file.duration) && file.duration > 0) {
    attributes.duration = file.duration
    return attributes
  }

  // #ifdef H5
  // 编码不受浏览器支持时仍可保存原文件，避免阻塞后续上传。
  return new Promise(resolve => {
    const media = document.createElement(mediaType)
    const timer = setTimeout(finish, 5000)
    function finish() {
      clearTimeout(timer)
      media.onloadedmetadata = media.onerror = null
      media.removeAttribute('src')
      media.load()
      resolve(attributes)
    }
    media.preload = 'metadata'
    media.onloadedmetadata = () => {
      if (Number.isFinite(media.duration) && media.duration > 0) {
        attributes.duration = media.duration
      }
      if (mediaType === 'video') {
        attributes.width = media.videoWidth
        attributes.height = media.videoHeight
      }
      finish()
    }
    media.onerror = finish
    media.src = file.path
  })
  // #endif
  // #ifndef H5
  return attributes
  // #endif
}

export async function transformPreviewMediaList(tempFiles = []) {
  const files = []
  for (const tempFile of tempFiles) {
    const {mediaType, fileType} = resolveFileType(tempFile)
    files.push({
      src: tempFile.path,
      size: tempFile.size,
      type: mediaType,
      fileType,
      name: tempFile.name,
      ...await getFileAttributes(tempFile, mediaType)
    })
  }
  return files
}

export function cropImg(file) {
  return new Promise((resolve, reject) => {
    let ext
    let filePathProcessed = file.path // 处理结果
    // #ifdef H5
    ext = file.name.split('.').pop()
    resolve({
      path: filePathProcessed,
      ext,
      fileType: file.fileType
    })
    // #endif
    // #ifndef H5
    uni.getImageInfo({
      src: file.path,
      success(info) {
        ext = info.type.toLowerCase()
        resolve({
          path: filePathProcessed,
          ext,
          fileType: file.fileType
        })
      },
      fail(err) {
        reject(new Error(err.errMsg || '未能获取图片类型'))
      }
    })
    // #endif
  })
}
