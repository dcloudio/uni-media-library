const db = uniCloud.database()

async function report (params) {
  const {
    src,
    cover,
    type,
    originalName,
    fileType,
    size,
    resolution = {},
    duration,
    uploadUser,
    description,
    alt,
    storageProvider,
    tags
  } = params

  const collection = db.collection('uni-media-library')
  const record = {
    src,
    type,
    originalName,
    fileType,
    size,
    ...(type === 'audio' ? {} : {cover, resolution}),
    duration,
    uploadUser,
    description,
    alt,
    storageProvider: storageProvider || 'internal',
    tags: tags || [],
    createDate: Date.now()
  }

  // 重试复用同一上传任务的主键。旧调用方未传 uploadId 时仍由数据库生成主键。
  if (params.uploadId) {
    record._id = require('crypto').createHash('sha256')
      .update(JSON.stringify([record.storageProvider, src, params.uploadId]))
      .digest('hex').slice(0, 24)
  }

  try {
    const result = await collection.add(record)
    if (result && result.errCode) throw new Error(result.errMsg || '保存媒体记录失败')
  } catch (error) {
    if (!record._id) throw error
    // 首次写入可能已提交但响应丢失，不能覆盖后续的标签或描述修改。
    const { data } = await collection.doc(record._id).get()
    const saved = data && data[0]
    if (!saved || saved.src !== src || saved.storageProvider !== record.storageProvider) throw error
  }

  return {
    errCode: 0
  }
}

module.exports = report
