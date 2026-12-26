import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {compileFunction} from 'node:vm'
import {allowedMediaTypes, formatDuration} from '../common/media.js'
import {extnameMap, resolveFileType, getFileAttributes, transformPreviewMediaList} from '../common/upload-helper.js'

test('六种音频格式在选择、拖拽和粘贴时使用相同的扩展名', () => {
  const types = {mp3: 'audio/mpeg', wav: 'audio/x-wav', m4a: 'audio/mp4', aac: 'audio/aac', ogg: 'application/ogg', flac: 'audio/x-flac'}
  for (const [fileType, mime] of Object.entries(types)) {
    const expected = {mediaType: 'audio', fileType}
    const name = '录音.01.' + fileType.toUpperCase()
    assert.ok(extnameMap.all.includes('.' + fileType))
    assert.ok(extnameMap.audio.includes('.' + fileType))
    for (const type of [mime, '', 'application/octet-stream']) {
      assert.deepEqual(resolveFileType({name, type}), expected)
    }
    assert.deepEqual(resolveFileType({type: mime}), expected)
  }
  assert.deepEqual(resolveFileType({type: 'video/mp4', name: 'a.m4a'}), {mediaType: 'audio', fileType: 'm4a'})
  assert.deepEqual(resolveFileType({type: 'audio/opus', name: 'a.opus', duration: 8}), {})
  assert.deepEqual(resolveFileType({name: 'a.txt', duration: 1}), {})
})

test('选择器的分类限制和图片、视频识别保持有效', () => {
  assert.deepEqual(allowedMediaTypes([]), ['image', 'video', 'audio'])
  assert.deepEqual(allowedMediaTypes(['all']), allowedMediaTypes([]))
  for (const tabs of [['audio'], ['image'], ['video'], ['image', 'video'], ['image', 'audio']]) {
    assert.deepEqual(allowedMediaTypes(tabs), tabs)
  }
  assert.deepEqual(resolveFileType({name: 'a.jpg', type: 'image/jpeg'}), {mediaType: 'image', fileType: 'jpg'})
  assert.deepEqual(resolveFileType({name: 'b.mov', type: 'video/quicktime'}), {mediaType: 'video', fileType: 'mov'})
  assert.deepEqual(resolveFileType({name: 'v.mp4', type: ''}), {mediaType: 'video', fileType: 'mp4'})
})

test('音频使用秒数，无需封面和分辨率，视频保留宽高', async () => {
  const [audio, video] = await transformPreviewMediaList([
    {name: 'clip.mp3', path: 'blob:a', size: 42, duration: 63.25},
    {name: 'clip.mp4', path: 'blob:v', size: 120, duration: 4, width: 240, height: 150}
  ])
  assert.deepEqual(audio, {type: 'audio', name: 'clip.mp3', src: 'blob:a', size: 42, fileType: 'mp3', duration: 63.25})
  assert.equal(video.width, 240)
  assert.equal(video.height, 150)
  assert.equal(formatDuration(audio.duration), '1:03')
  assert.equal(formatDuration(3662.9), '1:01:02')
  assert.equal(formatDuration(0), '-')
  assert.equal(formatDuration(0, '视频'), '视频')
})

test('H5 元数据加载成功、失败和超时后都释放播放器', async t => {
  const original = globalThis.document
  t.after(() => {
    if (original) globalThis.document = original
    else delete globalThis.document
  })
  let timer
  t.mock.method(globalThis, 'setTimeout', callback => { timer = callback })
  let player
  globalThis.document = {
    createElement(tag) {
      assert.equal(tag, 'audio')
      player = {
        removeAttribute(key) { delete this[key] },
        load() { this.released = true }
      }
      return player
    }
  }
  for (const event of ['success', 'invalid', 'error', 'timeout']) {
    const result = getFileAttributes({path: 'blob:sample'}, 'audio')
    assert.equal(player.preload, 'metadata')
    assert.equal(player.src, 'blob:sample')
    player.duration = event === 'invalid' ? Infinity : 9.7
    if (event === 'timeout') timer()
    else if (event === 'error') player.onerror()
    else player.onloadedmetadata()
    assert.deepEqual(await result, event === 'success' ? {duration: 9.7} : {})
    assert.ok(player.released)
    assert.equal(player.src, undefined)
    assert.equal(player.onerror, null)
    assert.equal(player.onloadedmetadata, null)
  }
})

const cloudFile = path => readFileSync(new URL('../uniCloud/' + path, import.meta.url), 'utf8')
function loadCloudModule(path, uniCloud, modules = {}) {
  const module = {}
  compileFunction(cloudFile(path), ['module', 'uniCloud', 'require'])(module, uniCloud, id => modules[id])
  return module.exports
}

test('启用缩略图时跳过音频，图片和视频仍有缩略图规则', () => {
  const schema = JSON.parse(cloudFile('database/uni-media-library.schema.json'))
  assert.ok(schema.properties.type.enum.includes('audio'))
  const {trigger} = loadCloudModule('database/uni-media-library.schema.ext.js', {}, {
    'uni-config-center': () => ({config: () => ({cropMediaAssets: true})})
  })
  const data = [
    {type: 'audio', src: 'cloud://a.mp3'}, {type: 'audio', src: 'qiniu://b.m4a'},
    {type: 'image', src: 'cloud://a.jpg'}, {type: 'video', cover: 'qiniu://v.jpg'}
  ]
  trigger.afterRead({result: {data}})
  for (const audio of data.slice(0, 2)) assert.deepEqual(audio.thumbRules, {})
  assert.ok(data[2].thumbRules.listCover)
  assert.ok(data[3].thumbRules.detailCover)
})

test('内置存储和七牛音频保存名称、时长与标签，按存储来源删除原文件', async () => {
  const records = []
  const deleted = []
  const db = {
    command: {in: ids => ids},
    collection: () => ({
      add: item => records.push(item),
      where: () => ({get: () => ({data: records}), remove: () => {}})
    })
  }
  const uniCloud = {database: () => db, deleteFile: ({fileList}) => deleted.push(['internal', fileList])}
  const functions = 'cloudfunctions/uni-media-library-co/functions/'
  const report = loadCloudModule(functions + 'report.js', uniCloud)
  const deleteMedia = loadCloudModule(functions + 'delete-media.js', uniCloud, {
    '../common/config': {getExtStorageManager: () => ({
      deleteFile: ({fileList}) => deleted.push(['ext-qiniu', fileList])
    })}
  })
  for (const [storageProvider, src] of [['internal', 'cloud://a.mp3'], ['ext-qiniu', 'qiniu://b.mp3']]) {
    const item = {storageProvider, src, type: 'audio', duration: 22.8, originalName: '采访.mp3', fileType: 'mp3', tags: ['talk']}
    await report({...item, resolution: {}, cover: 'unused'})
    const saved = records.at(-1)
    for (const key of Object.keys(item)) assert.deepEqual(saved[key], item[key])
    assert.ok(!('cover' in saved) && !('resolution' in saved))
  }
  await deleteMedia({mediaIds: ['a', 'b'], deleteOriginalFile: false})
  assert.deepEqual(deleted, [])
  await deleteMedia({mediaIds: ['a', 'b']})
  assert.deepEqual(deleted, [['internal', ['cloud://a.mp3']], ['ext-qiniu', ['qiniu://b.mp3']]])
})
