const collectionName = 'uni-media-library'

function deletionFailed(result) {
  if (!result) return false
  const code = result.errCode || result.code || result.status
  // 重试时源文件已经不存在也视为清理完成。
  return result.success === false || (code && !['0', '200', 'SUCCESS', 'FILE_NOT_EXIST', 'FILE_NOT_FOUND'].includes(String(code)))
}

// 云存储既可能整批抛错，也可能在成功响应里逐个返回失败状态。
async function deleteFiles(storage, ids) {
  const fileList = [...new Set(ids.filter(Boolean))]
  const failed = new Set()
  if (!fileList.length) return failed
  try {
    const result = await storage.deleteFile({ fileList })
    if (deletionFailed(result)) throw new Error(result.errMsg || '删除文件失败')
    const files = (result && result.fileList) || []
    files.forEach((file, index) => {
      if (deletionFailed(file)) {
        failed.add(fileList.includes(file.fileID) ? file.fileID : fileList[index])
      }
    })
    return failed
  } catch (error) {
    console.error('删除云存储文件失败', error)
    return new Set(fileList)
  }
}

async function cleanupFiles(storage, records) {
  // 先处理视频封面。封面删除失败时保留原视频，避免留下只有封面的记录。
  const covers = records.filter(item => item.type === 'video' && item.cover && item.cover !== item.src)
  const failedCovers = await deleteFiles(storage, covers.map(item => item.cover))
  const retry = covers.filter(item => failedCovers.has(item.cover))
  const ready = records.filter(item => !retry.includes(item))
  const failedSources = await deleteFiles(storage, ready.map(item => item.src))
  for (const item of ready) {
    if (!failedSources.has(item.src)) continue
    const record = { ...item }
    if (covers.includes(item)) delete record.cover
    retry.push(record)
  }
  return retry
}

module.exports = async function deleteMedia({ mediaIds = [], deleteOriginalFile = true }) {
  const ids = [...new Set(mediaIds.filter(Boolean))]
  for (let i = 0; i < ids.length; i += 50) {
    const result = await deleteBatch(ids.slice(i, i + 50), deleteOriginalFile)
    if (result.errCode) return result
  }
  return { errCode: 0 }
}

async function deleteBatch(ids, deleteOriginalFile) {
  const db = uniCloud.database()
  const collection = db.collection(collectionName)
  const query = collection.where({ _id: db.command.in(ids) })
  const { data: records, errCode, errMsg } = await query.get()
  if (errCode) return { errCode, errMsg }
  if (!records || !records.length) return { errCode: 0 }

  const internal = records.filter(item => !item.storageProvider || item.storageProvider === 'internal')
  const qiniu = records.filter(item => item.storageProvider === 'ext-qiniu')
  const ext = deleteOriginalFile && qiniu.length ? require('../common/config').getExtStorageManager() : null

  // 数据库删除未确认时不做不可逆的文件操作。
  const result = await collection.where({ _id: db.command.in(records.map(item => item._id)) }).remove()
  if (result && (result.errCode || (result.deleted != null && result.deleted !== records.length))) {
    return { errCode: 'REMOVE_FAILED', errMsg: '媒体记录未全部删除，未清理源文件，请刷新后重试' }
  }
  if (!deleteOriginalFile) return { errCode: 0 }

  const [failedInternal, failedQiniu] = await Promise.all([
    cleanupFiles(uniCloud, internal),
    ext ? cleanupFiles(ext, qiniu) : []
  ])
  const retry = failedInternal.concat(failedQiniu)
  if (!retry.length) return { errCode: 0 }

  // 只恢复清理失败的记录，保留原主键，便于用户在列表中再次删除。
  try {
    const restored = await collection.add(retry)
    if (restored && restored.errCode) throw new Error(restored.errMsg)
  } catch (error) {
    console.error('恢复媒体记录失败，需核对云存储', retry.map(({ _id, src, cover }) => ({ _id, src, cover })), error)
    return { errCode: 'RESTORE_FAILED', errMsg: '文件清理和记录恢复失败，请根据云对象日志核对云存储' }
  }
  return { errCode: 'DELETE_FILE_FAILED', errMsg: retry.length + ' 项媒体的文件清理失败，已恢复记录，请重试' }
}
