import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {compileFunction} from 'node:vm'
import crypto from 'node:crypto'
import {extnameMap} from '../common/upload-helper.js'
import * as media from '../common/media.js'
import UploadProvider from '../common/uploader/provider/base.js'

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8')
const quiet = {error() {}}

function cloudFunction(name, collection, storage = {}) {
  const module = {}
  const db = {collection: () => collection, command: {in: ids => ids}}
  const uniCloud = {database: () => db, deleteFile: storage.internal}
  const config = {getExtStorageManager: () => ({deleteFile: storage.qiniu})}
  const code = read('uniCloud/cloudfunctions/uni-media-library-co/functions/' + name + '.js')
  compileFunction(code, ['module', 'uniCloud', 'require', 'console'])(
    module, uniCloud, id => id === 'crypto' ? crypto : config, quiet
  )
  return module.exports
}

// 插件不依赖独立的 Vue 测试运行时，直接加载 Options API 的方法并注入云端替身。
function component(name, {co = {}, db, modules = {}, uniCloud = {}} = {}) {
  const filename = name === 'uni-media-library' ? name : 'index'
  const code = read('components/' + name + '/' + filename + '.vue')
    .split('<script>')[1].split('</script>')[0]
    .replace(/^import (.+?) from (['"].+?['"]);?$/gm, 'const $1 = modules[$2] || {}')
    .replace('export default', 'return')
  const options = compileFunction(code, ['modules', 'uniCloud', 'uni', 'console'])({
    '../../common/upload-helper': {extnameMap},
    '../../common/media': media,
    '../../common/cloud-object': {getMediaLibraryCo: () => co},
    ...modules
  }, {database: () => db, getCurrentUserInfo: () => ({uid: 'u'}), ...uniCloud},
  {showLoading() {}, hideLoading() {}, showToast() {}}, quiet)
  const events = []
  return {
    ...options.data(), ...options.methods, events,
    $set: (object, key, value) => { object[key] = value },
    $nextTick: fn => fn(),
    $emit: (name, data) => events.push([name, data])
  }
}

test('入库响应丢失后仅重试上报，沿用原始标签、存储和记录，不覆盖后续编辑', async () => {
  const rows = new Map()
  const report = cloudFunction('report', {
    add(row) {
      if (rows.has(row._id)) throw Error('duplicate')
      rows.set(row._id, row)
    },
    doc: id => ({get: () => ({data: [rows.get(id)]})})
  })
  let transfers = 0
  let reports = 0
  class Uploader {
    on(event, fn) { this[event] = fn }
    add(files) { this.files = files }
    async upload() {
      transfers++
      await this.success(this.files.map(file => ({...file, status: 'uploaded', url: 'cloud://a.wav'})))
    }
  }
  const co = {async report(item) {
    const res = await report(item)
    if (++reports === 1) throw Error('response lost')
    return res
  }}
  const vm = component('media-upload', {co, modules: {'../../common/uploader': {FromFileUploader: Uploader}}})
  vm.currentStorageProvider = 'internal'
  vm.selectedTagIds = ['travel']
  vm.fileList = [{type: 'audio', uploadId: 'a', file: {uploadId: 'a'}, name: 'a.wav'}]
  await vm.startUpload()
  assert.equal(vm.fileList[0].status, 'failed')
  const row = [...rows.values()][0]
  row.description = '已编辑'
  vm.selectedTagIds[0] = 'podcast'
  vm.currentStorageProvider = 'ext-qiniu'
  await vm.retryFile(0)
  assert.equal(vm.allDone, true)
  assert.deepEqual([transfers, reports, rows.size], [1, 2, 1])
  assert.equal(row.storageProvider, 'internal')
  assert.deepEqual(row.tags, ['travel'])
  assert.equal(rows.get(row._id).description, '已编辑')
  assert.deepEqual(vm.events.filter(([name]) => name === 'tagsChanged'), [
    ['tagsChanged', {type: 'batch-count', addedTagCounts: {travel: 1}}]
  ])
})

test('批量上传中改动输入值不影响本批标签和存储，统计只包含成功项', async () => {
  const saved = []
  const vm = component('media-upload', {co: {async report(item) {
    saved.push(item)
    return {errCode: item.uploadId === 'a' ? 0 : 'FAILED'}
  }}})
  vm.selectedTagIds = ['travel']
  vm.currentStorageProvider = 'internal'
  vm.fileList = ['a', 'b'].map(uploadId => ({uploadId, type: 'audio'}))
  vm.transferFile = async (item, batch) => {
    vm.selectedTagIds[0] = 'podcast'
    vm.currentStorageProvider = 'ext-qiniu'
    return {uploadId: item.uploadId, tags: batch.tags, storageProvider: batch.storageProvider}
  }
  await vm.startUpload()
  assert.deepEqual(saved.map(item => item.tags), [['travel'], ['travel']])
  assert.deepEqual(saved.map(item => item.storageProvider), ['internal', 'internal'])
  assert.deepEqual(vm.events.at(-2)[1].addedTagCounts, {travel: 1})
  assert.deepEqual(vm.events.at(-1)[1], {state: 'failed', saved: 1})
})

test('并发配置只下发正整数，未配置或无效时默认为 3，保留原存储选项数组', async () => {
  const code = read('uniCloud/cloudfunctions/uni-media-library-co/functions/get-storage-config.js')
  for (const [input, expected] of [[1, 1], [5, 5], [undefined, 3], [0, 3], [-1, 3], [1.5, 3], ['4', 3]]) {
    const module = {}
    const config = {uploadConcurrency: input, hasExtStorage: () => ({exists: true})}
    compileFunction(code, ['module', 'require'])(module, () => config)
    const result = await module.exports()
    assert.equal(result.uploadConcurrency, expected)
    assert.deepEqual(result.data.map(option => option.provider), ['internal', 'ext-qiniu'])
  }
})

test('同一毫秒并发上传原文件、视频封面和免费素材时存储路径不重复', async t => {
  t.mock.method(Date, 'now', () => 1700000000000)
  const paths = []
  for (let i = 0; i < 10; i++) {
    const provider = new UploadProvider()
    paths.push(provider.createCloudPath('mp4'), provider.createCloudPath('jpg', 'video-cover-'))
  }
  const uploadFile = async ({cloudPath}) => {
    paths.push(cloudPath)
    return {fileID: cloudPath}
  }
  const uniCloud = {
    getCloudInfos: () => [{provider: 'aliyun'}],
    httpclient: {request: async () => ({status: 200, headers: {}, data: Buffer.alloc(1)})},
    request: async () => ({statusCode: 200, data: Buffer.alloc(1)}),
    uploadFile
  }
  const config = {getExtStorageManager: () => ({uploadFile})}
  for (const name of ['internal-uploader', 'ext-qiniu-uploader']) {
    const module = {}
    const code = read('uniCloud/cloudfunctions/uni-media-library-co/functions/image-library/' + name + '.js')
    compileFunction(code, ['module', 'uniCloud', 'require'])(module, uniCloud, id => id === 'crypto' ? crypto : config)
    await Promise.all(Array.from({length: 10}, () => module.exports({url: 'sample.jpg'})))
  }
  assert.equal(paths.length, 40)
  assert.equal(new Set(paths).size, paths.length)
  for (const path of paths) assert.match(path, /^uni-media-library\/[\w-]+\.(mp4|jpg|jpeg)$/)
})

test('本地文件和素材共用并发额度，单项失败立即补位，慢任务不会阻塞其他文件入库', async () => {
  const tick = () => new Promise(resolve => setImmediate(resolve))
  const started = []
  const saved = []
  const release = {}
  let finishConfig, finishReport
  const co = {
    getStorageConfig: () => new Promise(resolve => { finishConfig = resolve }),
    async report(item) {
      saved.push(item.uploadId)
      if (item.uploadId === 'b') await new Promise(resolve => { finishReport = resolve })
      return {errCode: 0}
    }
  }
  class Uploader {
    on(event, fn) { this[event] = fn }
    add([file]) { this.file = file }
    async upload() {
      const id = this.file.uploadId
      started.push(id)
      this.progress({percent: id === 'a' ? 20 : 40})
      await new Promise(resolve => { release[id] = resolve })
      if (id === 'c') throw Error('failed')
      this.success([{status: 'uploaded', url: 'cloud://' + id}])
    }
  }
  class UrlUploader extends Uploader {
    cloudUpload() { return this.upload() }
  }
  const vm = component('media-upload', {co, modules: {
    '../../common/uploader': {FromFileUploader: Uploader, FromURLUploader: UrlUploader}
  }})
  vm.storageConfigReady = vm.loadStorageOptions()
  vm.fileList = ['a', 'b', 'c', 'd'].map(uploadId => ({
    name: uploadId + '.jpg', type: 'image', uploadId, file: {uploadId}, isUrlFile: uploadId === 'b'
  }))
  const uploading = vm.startUpload()
  await tick()
  assert.deepEqual(started, [])
  finishConfig({uploadConcurrency: 2})
  await tick()
  assert.deepEqual(started, ['a', 'b'])
  assert.deepEqual(vm.fileList.slice(0, 2).map(item => item.percent), [20, 40])
  release.b()
  await tick()
  assert.deepEqual(saved, ['b'])
  assert.deepEqual(started, ['a', 'b'])
  finishReport()
  await tick()
  assert.deepEqual(started, ['a', 'b', 'c'])
  release.c()
  await tick()
  assert.deepEqual(started, ['a', 'b', 'c', 'd'])
  release.d()
  await tick()
  assert.equal(vm.uploading, true)
  release.a()
  await uploading
  assert.deepEqual(saved, ['b', 'd', 'a'])
  assert.deepEqual(vm.fileList.map(item => item.status), ['uploaded', 'uploaded', 'failed', 'uploaded'])
  assert.equal(vm.uploading, false)
  assert.deepEqual(vm.events.at(-1)[1], {state: 'failed', saved: 3})
})

test('数据库删除失败时不触碰源文件', async () => {
  const row = {_id: 'x', type: 'audio', src: 'cloud://x.wav'}
  let calls = 0
  const remove = cloudFunction('delete-media', {
    where: () => ({get: () => ({data: [row]}), remove() { throw Error('database unavailable') }})
  }, {internal() { calls++ }})
  await assert.rejects(remove({mediaIds: ['x']}), /database unavailable/)
  assert.equal(calls, 0)
})

test('部分删除失败时只恢复失败记录，视频封面失败时保留原视频', async () => {
  const rows = [
    {_id: 'a', type: 'audio', src: 'cloud://a'},
    {_id: 'b', type: 'audio', src: 'cloud://b'},
    {_id: 'c', type: 'video', src: 'cloud://c', cover: 'cloud://cover'},
    {_id: 'd', type: 'audio', src: 'qiniu://d', storageProvider: 'ext-qiniu'}
  ]
  const restored = []
  const calls = []
  const remove = cloudFunction('delete-media', {
    where: () => ({get: () => ({data: rows}), remove: () => ({deleted: rows.length})}),
    add: items => restored.push(...items)
  }, {
    internal({fileList}) {
      calls.push(...fileList)
      return {fileList: fileList.map(fileID => ({fileID, status: fileID === 'cloud://a' ? 0 : -1}))}
    },
    qiniu() { throw Error('storage unavailable') }
  })
  const res = await remove({mediaIds: rows.map(row => row._id)})
  assert.equal(res.errCode, 'DELETE_FILE_FAILED')
  assert.deepEqual(restored.map(item => item._id).sort(), ['b', 'c', 'd'])
  assert.ok(!calls.includes('cloud://c'))
})

test('源文件删除和数据库恢复同时失败时返回明确的恢复错误', async () => {
  const row = {_id: 'x', type: 'image', src: 'cloud://x'}
  const remove = cloudFunction('delete-media', {
    where: () => ({get: () => ({data: [row]}), remove: () => ({deleted: 1})}),
    add() { throw Error('database unavailable') }
  }, {internal: () => ({errCode: 'storage unavailable'})})
  assert.equal((await remove({mediaIds: ['x']})).errCode, 'RESTORE_FAILED')
})

test('创建和移除标签时切换选中项，后续写入仍针对原媒体', async () => {
  const a = {_id: 'a', tags: ['old']}
  const b = {_id: 'b', tags: ['old']}
  const requests = []
  const db = {collection: () => ({
    add: async () => {},
    where: () => ({get: () => ({result: {data: [{_id: 'new', name: '新标签'}]}})})
  })}
  const request = async ({mediaId}) => {
    requests.push(mediaId)
    return {errCode: 0}
  }
  const vm = component('media-info', {db, co: {addTagToMedia: request, removeTagFromMedia: request}})
  Object.assign(vm, {currentMedia: a, tags: [], tagSearchKeyword: '新标签'})
  const create = vm.createAndAddTag()
  vm.currentMedia = b
  await create
  vm.currentMedia = a
  const remove = vm.removeTag('old')
  vm.currentMedia = b
  await remove
  assert.deepEqual(requests, ['a', 'a'])
  assert.deepEqual(a.tags, ['new'])
  assert.deepEqual(b.tags, ['old'])
})

test('后台上传保存后刷新面板，移除当前筛选标签时刷新列表', () => {
  let reloads = 0
  const panel = component('media-panel')
  panel.tagFilter = 't1'
  panel.$refs = {mediaList: {loadMediaList(reset) { if (reset) reloads++ }}}
  const library = component('uni-media-library')
  library.$refs = {mediaPanel: panel}
  library.onUploadStateChange({state: 'idle', saved: 2})
  assert.equal(reloads, 1)
  panel.onMediaTagsChanged({type: 'count', tagId: 't2', delta: -1})
  assert.equal(reloads, 1)
  panel.onMediaTagsChanged({type: 'count', tagId: 't1', delta: -1})
  assert.equal(reloads, 2)
})

test('列表出错后允许重试，筛选结果变少后 Shift 选择不会越界', async () => {
  const vm = component('media-list', {uniCloud: {getTempFileURL() { throw Error('offline') }}})
  vm.onQueryError(Error('offline'))
  assert.equal(vm.processing, false)
  assert.ok(vm.loadError)
  vm.mediaList = []
  vm.$refs = {mediaUdb: {loadData() {}}}
  vm.loadMediaList(true)
  assert.equal(vm.loadError, '')
  await vm.onMediaListLoad([{src: 'cloud://a'}])
  assert.equal(vm.processing, false)
  assert.ok(vm.loadError)
  vm.lastSelectedIndex = 4
  vm.loadMediaList(true)
  assert.equal(vm.lastSelectedIndex, null)
  vm.mediaList = [{_id: 'only'}]
  vm.shiftKey = true
  vm.onSelect(0)
  assert.deepEqual(vm.events.at(-1), ['onSelect', vm.mediaList])
})
