<template>
	<view
		ref="uploadPage"
		class="upload-page"
		:class="{ 'is-dragging': dragging }"
	>
		<view class="config-section">
			<view class="config-grid">
				<view class="config-item" v-if="showStorageSelector">
					<view class="config-label">
						<text>存储位置</text>
						<a
							v-if="extStorageOption && extStorageOption.disabled"
							class="storage-help-link"
							href="https://ext.dcloud.net.cn/plugin?id=12694"
							target="_blank"
							rel="noopener noreferrer"
						>如何启用扩展存储？</a>
					</view>
					<radio-group class="config-options" aria-label="存储位置" @change="onStorageChange">
						<label
							class="radio-item"
							:class="{ active: currentStorageProvider === opt.value, disabled: uploading || opt.disabled }"
							v-for="opt in storageOptions"
							:key="opt.value"
						>
							<radio
								class="option-radio"
								:value="opt.value"
								:checked="currentStorageProvider === opt.value"
								:disabled="uploading || opt.disabled"
							/>
							<text>{{ opt.label }}</text>
						</label>
					</radio-group>
				</view>
				<view class="config-item type-config">
					<view class="config-label">上传类型</view>
					<radio-group class="config-options" aria-label="上传类型" @change="onTypeChange">
						<label class="radio-item" :class="{ active: uploadType === opt.value }" v-for="opt in uploadTypeOptions" :key="opt.value">
							<radio class="option-radio" :value="opt.value" :checked="uploadType === opt.value" />
							<text>{{ opt.label }}</text>
						</label>
					</radio-group>
				</view>
				<view class="config-item tags-config">
					<view class="config-label">标签</view>
					<view class="tag-section">
						<view class="tag-input-wrap">
							<uni-easyinput
								v-model="tagSearchKeyword"
								:disabled="uploading"
								class="tag-search-input"
								suffixIcon="search"
								placeholder="搜索或创建标签..."
								@confirm="onTagInputConfirm"
							></uni-easyinput>
							<scroll-view scroll-y class="tag-dropdown" v-if="!uploading && tagSearchKeyword && filteredTags.length > 0">
								<view
									class="tag-option"
									v-for="tag in filteredTags"
									:key="tag._id"
									@click="selectTag(tag._id)"
								>
									<text>{{ tag.name }}</text>
								</view>
							</scroll-view>
							<view class="tag-dropdown" v-if="!uploading && tagSearchKeyword && filteredTags.length === 0 && !isExistingTag">
								<view class="tag-option create-option" @click="createAndSelectTag">
									<uni-icons type="plus" size="14" color="#1677ff"></uni-icons>
									<text>创建标签「{{ tagSearchKeyword }}」</text>
								</view>
							</view>
						</view>
						<view class="selected-tags" v-if="selectedTagIds.length > 0">
							<view class="tag-chip" v-for="tagId in selectedTagIds" :key="tagId">
								<text>{{ getTagName(tagId) }}</text>
								<uni-icons v-if="!uploading" type="clear" size="14" color="#1677ff" class="tag-remove" @click="deselectTag(tagId)"></uni-icons>
							</view>
						</view>
					</view>
				</view>
			</view>
		</view>

		<view class="file-list" v-if="fileList.length > 0">
			<view class="file-list-header">
				<view class="file-list-title">文件列表</view>
				<view class="file-list-badge">{{ fileList.length }}</view>
			</view>
			<view class="file-item" v-for="(item, index) in fileList" :key="item.uploadId || index">
				<view class="file-preview">
					<image v-if="item.type === 'image'" :src="item.thumbUrl" mode="aspectFill" class="file-thumb"></image>
					<audio-cover v-else-if="item.type === 'audio'" class="file-thumb"></audio-cover>
					<view v-else class="file-thumb video-thumb">
						<uni-icons type="videocam" size="24" color="#8c8c8c"></uni-icons>
					</view>
				</view>
				<view class="file-info">
					<view class="file-name">
						{{ item.name }}
						<text v-if="item.isUrlFile" class="source-badge">素材库</text>
					</view>
					<view class="file-meta">
						<text v-if="item.size > 0">{{ formatSize(item.size) }}</text>
						<uni-icons v-if="item.status === 'uploading' && item.isUrlFile" type="spinner-cycle" size="14" color="#1677ff" class="spinner-icon"></uni-icons>
						<text
							class="file-status"
							:class="{
								active: item.status === 'uploading',
								success: item.status === 'uploaded',
								error: item.status === 'failed'
							}"
						>{{ item.tip }}</text>
					</view>
					<view class="file-progress" v-if="item.status === 'uploading' && !item.isUrlFile">
						<view class="progress-bar">
							<view class="progress-inner" :style="{ width: item.percent + '%' }"></view>
						</view>
						<text class="progress-text">{{ item.percent }}%</text>
					</view>
				</view>
				<view class="file-action">
					<uni-icons
						v-if="item.status === 'failed' && !uploading"
						type="refresh"
						size="18"
						color="#1677ff"
						class="retry-btn"
						@click="retryFile(index)"
					></uni-icons>
					<uni-icons
						v-if="!uploading"
						type="trash"
						size="18"
						color="#8c8c8c"
						class="delete-btn"
						@click="removeFile(index)"
					></uni-icons>
				</view>
			</view>
		</view>

		<view class="upload-drag-area" :class="{ active: dragging }" v-else @click="chooseFiles">
			<view class="upload-icon-box">
				<uni-icons type="upload" size="32" color="#1677ff"></uni-icons>
			</view>
			<view class="upload-tip">选择文件</view>
			<view class="upload-sub-tip">支持点击、拖拽或粘贴上传</view>
			<view v-if="uploadType === 'audio'" class="upload-sub-tip">{{ audioFormats }}</view>
		</view>

		<view class="action-bar" v-if="fileList.length > 0">
			<view class="action-summary">
				<text v-if="uploading">已完成 {{ completedCount }} / {{ fileList.length }}，正在处理 {{ activeCount }} 个文件</text>
				<text v-else>已选择 {{ fileList.length }} 个文件，支持拖拽或粘贴继续添加</text>
			</view>
			<media-button v-if="!uploading && !allDone" type="default" size="small" @click="chooseFiles">继续添加</media-button>
			<media-button v-if="!uploading && !allDone" type="primary" size="small" :disabled="creatingTag" @click="startUpload">开始上传</media-button>
			<media-button v-if="!uploading && allDone" type="primary" size="small" @click="finish">完成</media-button>
		</view>
	</view>
</template>

<script>
import {FromFileUploader, FromURLUploader} from '../../common/uploader'
import {extnameMap, resolveFileType} from '../../common/upload-helper'
import {mediaTypes, allowedMediaTypes} from '../../common/media'
import AudioCover from '../audio-cover/index.vue'
import {getMediaLibraryCo} from '../../common/cloud-object'
import MediaButton from '../media-button/index.vue'

const db = uniCloud.database()

export default {
	name: "media-upload",
	components: {
		AudioCover,
		MediaButton
	},
	emits: ['onUploadSuccess', 'onStorageChange', 'tagsChanged', 'uploadStateChange'],
	expose: ['addUrlFiles'],
	props: {
		visible: { type: Boolean, default: true },
		showStorageSelector: {
			type: Boolean,
			default: false
		},
		currentStorageProvider: {
			type: String,
			default: 'internal'
		},
		mediaTabs: {
			type: Array,
			default: () => []
		},
		tags: {
			type: Array,
			default: () => []
		}
	},
	data() {
		return {
			uploadType: 'all',
			fileList: [],
			uploading: false,
			uploadConcurrency: 3,
			disposed: false,
			choosingFiles: false,
			allDone: false,
			selectedTagIds: [],
			tagSearchKeyword: '',
			creatingTag: false,
			dragging: false,
			dragDepth: 0,
			objectUrls: [],
			uploadIdSeed: 0,
			imageLibraryProvider: null,
			storageOptions: [
				{ label: '扩展存储', value: 'ext-qiniu', disabled: true },
				{ label: '内置存储', value: 'internal' }
			],
			audioFormats: extnameMap.audio.map(ext => ext.slice(1).toUpperCase()).join('、')
		}
	},
	computed: {
		completedCount() {
			return this.fileList.filter(item => item.status === 'uploaded').length
		},
		activeCount() {
			return this.fileList.filter(item => item.status === 'uploading').length
		},
		filteredTags() {
			const selected = this.selectedTagIds
			const keyword = this.normalizeTagName(this.tagSearchKeyword)
			return this.tags.filter(tag => {
				if (selected.includes(tag._id)) return false
				if (keyword) {
					return this.normalizeTagName(tag.name).includes(keyword)
				}
				return true
			})
		},
		isExistingTag() {
			if (!this.tagSearchKeyword) return false
			const keyword = this.normalizeTagName(this.tagSearchKeyword)
			return this.tags.some(tag => this.normalizeTagName(tag.name) === keyword)
		},
		extStorageOption() {
			return this.storageOptions.find(item => item.value === 'ext-qiniu')
		},
		uploadTypeOptions() {
			const options = mediaTypes.filter(item => this.allowedUploadMediaTypes.includes(item.value))
			if (options.length > 1) options.unshift({ label: '全部', value: 'all' })
			return options
		},
		allowedUploadMediaTypes() {
			return allowedMediaTypes(this.mediaTabs)
		}
	},
	watch: {
		mediaTabs() {
			this.ensureAllowedUploadType()
		}
	},
	mounted() {
		this.ensureAllowedUploadType()
		this.storageConfigReady = this.loadStorageOptions()
		// #ifdef H5
		document.addEventListener('paste', this.onPaste)
		this.bindDragEvents()
		// #endif
	},
	beforeUnmount() {
		this.cleanup()
	},
	beforeDestroy() {
		this.cleanup()
	},
	methods: {
		cleanup() {
			this.disposed = true
			// #ifdef H5
			document.removeEventListener('paste', this.onPaste)
			this.unbindDragEvents()
			// 队列中可能还有待读取的文件，等所有任务结束后再释放临时地址。
			if (!this.uploading) this.revokeObjectUrls()
			// #endif
		},
		normalizeTagName(name = '') {
			return String(name).trim().toLowerCase()
		},
		getTagName(tagId) {
			const tag = this.tags.find(t => t._id === tagId)
			return tag ? tag.name : tagId
		},
		selectTag(tagId) {
			if (this.uploading) return
			if (!this.selectedTagIds.includes(tagId)) {
				this.selectedTagIds.push(tagId)
			}
			this.tagSearchKeyword = ''
		},
		deselectTag(tagId) {
			if (this.uploading) return
			const index = this.selectedTagIds.indexOf(tagId)
			if (index > -1) {
				this.selectedTagIds.splice(index, 1)
			}
		},
		onTagInputConfirm() {
			if (this.uploading) return
			if (this.filteredTags.length === 1) {
				this.selectTag(this.filteredTags[0]._id)
			} else if (this.filteredTags.length === 0 && this.tagSearchKeyword && !this.isExistingTag) {
				this.createAndSelectTag()
			}
		},
		async createAndSelectTag() {
			if (this.creatingTag || this.uploading) return
			const name = this.tagSearchKeyword.trim()
			if (!name) return

			uni.showLoading({ title: '创建中...' })
			try {
				this.creatingTag = true
				const normalizedName = this.normalizeTagName(name)
				if (this.tags.some(tag => this.normalizeTagName(tag.name) === normalizedName)) {
					uni.showToast({ title: '标签名称已存在', icon: 'none' })
					return
				}
				await db.collection('uni-media-tags').add({
					name,
					createDate: Date.now()
				})
				const tagRes = await db.collection('uni-media-tags').where({ name }).get()
				const tag = tagRes.result?.data?.[0]
				if (!tag) {
					uni.showToast({ title: '创建标签失败', icon: 'none' })
					return
				}
				this.$emit('tagsChanged', { type: 'create', tag: { ...tag, count: 0 } })
				this.selectTag(tag._id)
			} catch (e) {
				console.error('Failed to create tag', e)
				uni.showToast({ title: '创建标签失败', icon: 'none' })
			} finally {
				this.creatingTag = false
				uni.hideLoading()
			}
		},
		onStorageChange(e) {
			if (this.uploading) return
			const value = e.detail.value
			const option = this.storageOptions.find(item => item.value === value)
			if (option?.disabled) {
				uni.showToast({ title: option.message || '扩展存储未开通', icon: 'none' })
				this.selectDefaultStorageProvider()
				return
			}
			this.$emit('onStorageChange', value)
		},
		selectDefaultStorageProvider() {
			if (this.uploading || this.disposed) return
			const option = this.storageOptions.find(item => !item.disabled)
			if (option && option.value !== this.currentStorageProvider) {
				this.$emit('onStorageChange', option.value)
			}
		},
		async loadStorageOptions() {
			try {
				const res = await getMediaLibraryCo().getStorageConfig()
				if (Number.isSafeInteger(res.uploadConcurrency) && res.uploadConcurrency > 0) {
					this.uploadConcurrency = res.uploadConcurrency
				}
				if (!this.showStorageSelector) return
				const options = (res.data || []).map(item => ({
					label: item.name,
					value: item.provider,
					disabled: item.provider !== 'internal' && item.isOpen === false,
					message: item.message
				}))
				const order = ['ext-qiniu', 'internal']
				this.storageOptions = options.sort((a, b) => {
					const aIndex = order.indexOf(a.value)
					const bIndex = order.indexOf(b.value)
					return (aIndex === -1 ? order.length : aIndex) - (bIndex === -1 ? order.length : bIndex)
				})

				this.selectDefaultStorageProvider()
			} catch (e) {
				console.error('Failed to load storage options', e)
				if (!this.showStorageSelector) return
				this.storageOptions = [
					{ label: '内置存储', value: 'internal' }
				]
				this.selectDefaultStorageProvider()
			}
		},
		onTypeChange(e) {
			const value = e.detail.value
			if (!this.uploadTypeOptions.some(item => item.value === value)) {
				this.ensureAllowedUploadType()
				return
			}
			this.uploadType = value
		},
		ensureAllowedUploadType() {
			if (this.uploadTypeOptions.some(item => item.value === this.uploadType)) return
			this.uploadType = this.uploadTypeOptions[0]?.value || 'all'
		},
		chooseFiles() {
			if (this.choosingFiles) return
			this.choosingFiles = true

			try {
				const uploader = new FromFileUploader()

				const options = {
					type: this.uploadType,
					extension: this.uploadType === 'all'
						? this.allowedUploadMediaTypes.flatMap(type => extnameMap[type])
						: extnameMap[this.uploadType]
				}

				uploader.chooseFiles(options).then(files => {
					this.addFiles(files)
				}).catch(e => {
					console.error('Choose file failed', e)
				}).then(() => {
					this.choosingFiles = false
				})
			} catch (e) {
				console.error('Choose file failed', e)
				this.choosingFiles = false
			}
		},
		removeFile(index) {
			if (this.uploading) return
			const item = this.fileList[index]
			if (item?.objectUrl) {
				this.revokeObjectUrl(item.objectUrl)
			}
			this.fileList.splice(index, 1)
			this.syncUploadDoneState()
			if (!this.fileList.some(file => file.status === 'failed')) {
				this.$emit('uploadStateChange', { state: 'idle' })
			}
		},
		async retryFile(index) {
			if (this.uploading || this.creatingTag) return
			const item = this.fileList[index]
			if (!item || item.status !== 'failed') return
			item.status = 'waiting'
			item.percent = 0
			item.tip = '等待上传'
			this.syncUploadDoneState()
			await this.uploadItems([item])
		},
		addFiles(files = []) {
			if (this.uploading || this.disposed) return

			const normalizedFiles = Array.from(files).map(file => this.normalizeInputFile(file)).filter(Boolean)
			const allowFiles = normalizedFiles.filter(file => this.isAllowedFile(file))
			normalizedFiles
				.filter(file => !allowFiles.includes(file) && file.objectUrl)
				.forEach(file => this.revokeObjectUrl(file.objectUrl))

			if (!allowFiles.length) {
				if (normalizedFiles.length) {
					const title = this.uploadType === 'audio' ? '请选择支持的音频格式' : '未找到符合当前类型的文件'
					uni.showToast({ title, icon: 'none' })
				}
				return
			}

			const newItems = allowFiles.map(file => {
				const {mediaType} = resolveFileType(file)
				const uploadId = this.createUploadId()
				file.uploadId = uploadId
				return {
					uploadId,
					file,
					name: file.name || file.path?.split('/').pop() || 'unknown',
					size: file.size || 0,
					type: mediaType,
					thumbUrl: file.path || file.tempFilePath || '',
					objectUrl: file.objectUrl,
					status: 'waiting',
					percent: 0,
					tip: '等待上传',
					pendingReport: null
				}
			})

			this.fileList = this.fileList.concat(newItems)
			this.allDone = false
		},
		addUrlFiles(images = [], provider = '') {
			if (this.uploading || !images.length) return
			if (!this.allowedUploadMediaTypes.includes('image')) {
				uni.showToast({ title: '当前不支持上传图片资源', icon: 'none' })
				return
			}

			this.imageLibraryProvider = provider
			// 清空已有列表，从免费素材库添加时重新开始
			this.fileList = []
			const newItems = images.map(img => {
				const uploadId = this.createUploadId()
				return {
					uploadId,
					file: {
						id: img.id,
						uploadId,
						name: img.originalName || img.name || 'unknown',
						url: img.url,
						thumbUrl: img.thumbUrl || img.url,
						mediaType: 'image'
					},
					name: img.originalName || img.name || 'unknown',
					size: 0,
					type: 'image',
					thumbUrl: img.thumbUrl || img.url,
					status: 'waiting',
					percent: 0,
					tip: '等待上传',
					pendingReport: null,
					isUrlFile: true
				}
			})
			this.fileList = newItems
			this.allDone = false
		},
		createUploadId() {
			this.uploadIdSeed += 1
			return `upload-${Date.now()}-${this.uploadIdSeed}`
		},
		normalizeInputFile(file) {
			if (!file) return null

			// #ifdef H5
			if (typeof File !== 'undefined' && file instanceof File) {
				const path = URL.createObjectURL(file)
				const name = file.name || this.createClipboardFileName(file.type)
				const normalized = {
					name,
					type: file.type,
					fileType: file.type,
					path,
					size: file.size,
					objectUrl: path,
					rawFile: file
				}
				this.objectUrls.push(path)
				return normalized
			}
			// #endif

			return file
		},
		isAllowedFile(file) {
			const {mediaType} = resolveFileType(file)
			return this.allowedUploadMediaTypes.includes(mediaType) &&
				(this.uploadType === 'all' || this.uploadType === mediaType)
		},
		createClipboardFileName(type = '') {
			const {fileType} = resolveFileType({ type })
			return `clipboard-${Date.now()}.${fileType || 'file'}`
		},
		bindDragEvents() {
			// #ifdef H5
			this.dragTarget = this.getDragTarget()
			if (!this.dragTarget) return

			this.dragTarget.addEventListener('dragenter', this.onDragEnter)
			this.dragTarget.addEventListener('dragover', this.onDragOver)
			this.dragTarget.addEventListener('dragleave', this.onDragLeave)
			this.dragTarget.addEventListener('drop', this.onDrop)
			document.addEventListener('dragover', this.preventDocumentDrop)
			document.addEventListener('drop', this.onDocumentDrop)
			// #endif
		},
		unbindDragEvents() {
			// #ifdef H5
			if (this.dragTarget) {
				this.dragTarget.removeEventListener('dragenter', this.onDragEnter)
				this.dragTarget.removeEventListener('dragover', this.onDragOver)
				this.dragTarget.removeEventListener('dragleave', this.onDragLeave)
				this.dragTarget.removeEventListener('drop', this.onDrop)
				this.dragTarget = null
			}
			document.removeEventListener('dragover', this.preventDocumentDrop)
			document.removeEventListener('drop', this.onDocumentDrop)
			// #endif
		},
		getDragTarget() {
			// #ifdef H5
			const ref = this.$refs.uploadPage
			return ref?.$el || ref || this.$el
			// #endif
			// #ifndef H5
			return null
			// #endif
		},
		preventDocumentDrop(e) {
			if (!this.visible) return
			const types = Array.from(e.dataTransfer?.types || [])
			if (!types.includes('Files')) return
			e.preventDefault()
		},
		onDocumentDrop(e) {
			if (!this.visible) return
			const types = Array.from(e.dataTransfer?.types || [])
			if (!types.includes('Files')) return
			e.preventDefault()

			if (e._mediaUploadHandled) return
			if (this.dragTarget && this.dragTarget.contains(e.target)) {
				this.onDrop(e)
				return
			}
			this.dragDepth = 0
			this.dragging = false
		},
		onDragEnter(e) {
			e?.preventDefault()
			if (this.uploading) return
			this.dragDepth += 1
			this.dragging = true
		},
		onDragOver(e) {
			e?.preventDefault()
			if (this.uploading) return
			if (e?.dataTransfer) {
				e.dataTransfer.dropEffect = 'copy'
			}
			this.dragging = true
		},
		onDragLeave(e) {
			e?.preventDefault()
			this.dragDepth = Math.max(this.dragDepth - 1, 0)
			if (this.dragDepth === 0) {
				this.dragging = false
			}
		},
		onDrop(e) {
			if (e) {
				e._mediaUploadHandled = true
			}
			e?.preventDefault()
			if (this.uploading) return
			this.dragDepth = 0
			this.dragging = false
			const files = e.dataTransfer?.files || []
			this.addFiles(files)
		},
		onPaste(e) {
			if (this.uploading || !this.visible) return

			const files = []
			const items = e.clipboardData?.items || []
			for (let i = 0; i < items.length; i++) {
				const item = items[i]
				if (item.kind === 'file') {
					const file = item.getAsFile()
					if (file) files.push(file)
				}
			}

			if (!files.length && e.clipboardData?.files?.length) {
				files.push(...Array.from(e.clipboardData.files))
			}

			if (files.length) {
				e.preventDefault()
				this.addFiles(files)
			}
		},
		revokeObjectUrl(url) {
			// #ifdef H5
			if (!url) return
			URL.revokeObjectURL(url)
			this.objectUrls = this.objectUrls.filter(item => item !== url)
			// #endif
		},
		revokeObjectUrls() {
			// #ifdef H5
			this.objectUrls.forEach(url => URL.revokeObjectURL(url))
			this.objectUrls = []
			// #endif
		},
		formatSize(size) {
			if (!size) return '0 B'
			if (size < 1024) return size + ' B'
			if (size < 1024 * 1024) return (size / 1024).toFixed(1) + ' KB'
			if (size < 1024 * 1024 * 1024) return (size / 1024 / 1024).toFixed(1) + ' MB'
			return (size / 1024 / 1024 / 1024).toFixed(2) + ' GB'
		},
		async startUpload() {
			if (this.uploading || this.fileList.length === 0) return
			const uploadItems = this.fileList.filter(item => item.status !== 'uploaded')
			if (!uploadItems.length) {
				this.syncUploadDoneState()
				return
			}

			await this.uploadItems(uploadItems)
		},
		async uploadItems(uploadItems) {
			if (this.uploading || !uploadItems.length || this.creatingTag) return

			this.uploading = true
			this.allDone = false
			this.$emit('uploadStateChange', { state: 'uploading' })
			const batch = {
				storageProvider: this.currentStorageProvider,
				tags: [...this.selectedTagIds],
				addedTagCounts: {},
				saved: 0
			}

			try {
				// 用户可能在云端配置返回前点击上传，首批也必须遵守配置的并发数。
				await this.storageConfigReady
				const count = Math.min(this.uploadConcurrency, uploadItems.length)
				let next = 0
				const worker = async () => {
					while (next < uploadItems.length) {
						const item = uploadItems[next++]
						await this.uploadItem(item, batch)
					}
				}
				await Promise.all(Array.from({ length: count }, worker))
			} finally {
				this.uploading = false
				if (this.disposed) this.revokeObjectUrls()
				this.syncUploadDoneState()
				if (batch.saved) {
					this.$emit('tagsChanged', { type: 'batch-count', addedTagCounts: batch.addedTagCounts })
				}
				const failed = this.fileList.some(item => item.status === 'failed')
				this.$emit('uploadStateChange', { state: failed ? 'failed' : 'idle', saved: batch.saved })
			}
		},
		syncUploadDoneState() {
			this.allDone = this.fileList.length > 0 && this.fileList.every(item => item.status === 'uploaded')
		},
		async uploadItem(item, batch) {
			item.status = 'uploading'
			try {
				// 已上传的文件仅重试入库，保留首次上传时的地址、存储位置和标签。
				if (!item.pendingReport) {
					item.percent = 0
					item.tip = item.isUrlFile ? '正在下载' : '正在读取文件'
					item.pendingReport = await this.transferFile(item, batch)
				}
				item.tip = '正在保存到媒体库'
				const result = await getMediaLibraryCo().report(item.pendingReport)
				if (result.errCode) throw result
				for (const id of item.pendingReport.tags) {
					batch.addedTagCounts[id] = (batch.addedTagCounts[id] || 0) + 1
				}
				batch.saved++
				item.pendingReport = null
				item.status = 'uploaded'
				item.percent = 100
				item.tip = '上传成功'
			} catch (error) {
				item.status = 'failed'
				item.tip = item.pendingReport ? '保存到媒体库失败' : '上传失败'
				console.error(item.tip, error)
			}
		},
		async transferFile(item, batch) {
			// 每个任务拥有独立的上传器和进度回调，按完成顺序入库。
			const provider = batch.storageProvider === 'ext-qiniu' ? 'qiniu' : 'internal'
			const uploader = item.isUrlFile
				? new FromURLUploader({ provider, imageLibraryProvider: this.imageLibraryProvider })
				: new FromFileUploader({ provider })

			let file
			uploader.on('progress', progress => {
				if (item.status !== 'uploading' || item.pendingReport) return
				item.percent = progress.percent
				item.tip = item.isUrlFile ? '正在下载' : '正在上传'
			})
			uploader.on('success', files => { file = files[0] })

			await uploader.add([item.file])
			if (item.isUrlFile) await uploader.cloudUpload()
			else await uploader.upload()
			if (file?.status !== 'uploaded' || !file.url) {
				throw file?.error || new Error('上传失败')
			}

			const attrs = { ...file.attributes }
			if (!attrs.cover && item.type === 'image') attrs.cover = file.url
			return {
				...attrs,
				uploadId: item.uploadId,
				src: file.url,
				type: item.type,
				originalName: item.name,
				fileType: file.fileType || item.name.split('.').pop(),
				size: file.size || item.size,
				...(item.type === 'audio' ? {} : {
					resolution: { width: attrs.width || 0, height: attrs.height || 0 }
				}),
				duration: attrs.duration || 0,
				uploadUser: uniCloud.getCurrentUserInfo().uid,
				tags: batch.tags,
				storageProvider: batch.storageProvider
			}
		},
		finish() {
			this.$emit('onUploadSuccess')
		}
	}
}
</script>

<style lang="scss">
.upload-page {
	padding: 16px;
	height: 100%;
	box-sizing: border-box;
	display: flex;
	flex-direction: column;
	overflow-y: auto;
	background: #fff;

	&.is-dragging {
		.upload-drag-area,
		.file-list {
			border-color: #1677ff;
			background: #f0f5ff;
		}
	}
}

.config-section {
	background: #fafafa;
	border: 1px solid #f0f0f0;
	border-radius: 8px;
	padding: 16px;
	margin-bottom: 16px;
	flex-shrink: 0;
}

.config-grid {
	display: flex;
	flex-wrap: wrap;
	gap: 16px 24px;
}

.config-item {
	flex: 2 1 208px;
	min-width: 0;

	.config-label {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 4px 8px;
		font-size: 13px;
		font-weight: 600;
		line-height: 20px;
		color: #595959;
		margin-bottom: 8px;
	}

	&.type-config {
		flex: 3 1 288px;
	}

	&.tags-config {
		flex-basis: 100%;
	}
}

.upload-page .config-options {
	display: grid;
	grid-auto-flow: column;
	grid-auto-columns: minmax(0, 1fr);
	gap: 3px;
	padding: 3px;
	background: #eef0f3;
	border-radius: 8px;

	.radio-item {
		position: relative;
		display: flex;
		align-items: center;
		justify-content: center;
		min-height: 30px;
		border-radius: 6px;
		font-size: 13px;
		color: #525b68;
		white-space: nowrap;
		user-select: none;
		cursor: pointer;
		transition: background-color .15s, color .15s, box-shadow .15s;

		&:hover:not(.disabled):not(.active) {
			background: rgba(255, 255, 255, .6);
			color: #262626;
		}

		&.active {
			background: #fff;
			color: #1264dc;
			font-weight: 600;
			box-shadow: 0 1px 3px rgba(27, 44, 71, .12);
		}

		&.disabled {
			cursor: not-allowed;
			color: #969da8;
		}

		.option-radio {
			position: absolute;
			opacity: 0;
			pointer-events: none;
		}
	}
}

.storage-help-link {
	font-size: 12px;
	font-weight: 400;
	color: #1677ff;
	text-decoration: none;

	&:hover {
		text-decoration: underline;
	}
}

.tag-section {
	display: flex;
	flex-direction: column;
	gap: 10px;
}

.tag-input-wrap {
	position: relative;

	.tag-search-input {
		width: 100%;
		.is-input-border {
			overflow: hidden;
		}
	}
}

.tag-dropdown {
	position: absolute;
	left: 0;
	right: 0;
	top: 100%;
	margin-top: 6px;
	max-height: 180px;
	border: 1px solid #e8e8e8;
	border-radius: 6px;
	background: #fff;
	box-shadow: 0 4px 12px rgba(0, 0, 0, 0.08);
	z-index: 10;

	.tag-option {
		padding: 8px 12px;
		cursor: pointer;
		font-size: 13px;
		color: #262626;
		transition: background 0.2s;

		&:hover {
			background: #e6f4ff;
		}

		&.create-option {
			color: #1677ff;
			display: flex;
			align-items: center;
			gap: 4px;
			border-top: 1px solid #f0f0f0;
		}
	}
}

.selected-tags {
	display: flex;
	flex-wrap: wrap;
	gap: 8px;
}

.tag-chip {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	height: 26px;
	padding: 0 9px;
	background: #f0f5ff;
	border: 1px solid #adc6ff;
	border-radius: 4px;
	font-size: 12px;
	color: #1677ff;

	.tag-remove {
		cursor: pointer;
		opacity: 0.6;
		transition: opacity 0.2s;

		&:hover {
			opacity: 1;
		}
	}
}

.file-list {
	flex: 1;
	overflow-y: auto;
	margin-bottom: 16px;
	min-height: 0;
	padding: 0;
	border: 1px solid #f0f0f0;
	border-radius: 8px;
	background: #fff;
	transition: border-color 0.2s, background-color 0.2s;
}

.file-list-header {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 16px;
	padding: 12px 14px;
	border-bottom: 1px solid #f0f0f0;
	background: #fafafa;
}

.file-list-title {
	font-size: 14px;
	font-weight: 600;
	color: #262626;
	line-height: 20px;
}

.file-list-badge {
	min-width: 24px;
	height: 22px;
	padding: 0 7px;
	border-radius: 11px;
	background: #f5f5f5;
	color: #8c8c8c;
	font-size: 12px;
	line-height: 22px;
	text-align: center;
	box-sizing: border-box;
}

.file-item {
	display: flex;
	align-items: center;
	min-height: 76px;
	padding: 10px 14px;
	border-bottom: 1px solid #f0f0f0;
	background: #fff;
	transition: background-color 0.2s;

	&:hover {
		background: #fafafa;
	}

	&:last-child {
		border-bottom: none;
	}
}

.file-preview {
	flex-shrink: 0;
	margin-right: 12px;
}

.file-thumb {
	width: 56px;
	height: 56px;
	border-radius: 6px;
	object-fit: cover;
	background: #f5f5f5;
	display: block;
	border: 1px solid #f0f0f0;
	box-sizing: border-box;
}

.video-thumb {
	display: flex;
	align-items: center;
	justify-content: center;
}

.file-info {
	flex: 1;
	min-width: 0;
}

.file-name {
	font-size: 13px;
	font-weight: 500;
	color: #262626;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
	display: flex;
	align-items: center;
	gap: 6px;
}

.source-badge {
	font-size: 11px;
	font-weight: 500;
	color: #722ed1;
	background: #f9f0ff;
	border: 1px solid #d3adf7;
	border-radius: 3px;
	padding: 0 5px;
	line-height: 18px;
	flex-shrink: 0;
}

.file-meta {
	display: flex;
	align-items: center;
	gap: 5px;
	margin-top: 4px;
	font-size: 12px;
	color: #8c8c8c;

	.file-status {
		color: #8c8c8c;
		font-weight: 500;

		&.active {
			color: #1677ff;
		}

		&.success {
			color: #16a34a;
		}

		&.error {
			color: #dc2626;
		}
	}
}

.file-progress {
	display: flex;
	align-items: center;
	gap: 8px;
	margin-top: 6px;
}

.progress-bar {
	flex: 1;
	height: 5px;
	border-radius: 999px;
	background: #f0f0f0;
	overflow: hidden;

	.progress-inner {
		height: 100%;
		border-radius: 999px;
		background: #1677ff;
		transition: width 0.3s;
	}
}

.progress-text {
	font-size: 12px;
	color: #1677ff;
	flex-shrink: 0;
	width: 36px;
	text-align: right;
}

.spinner-icon {
	animation: rotate 1s linear infinite;
}

@keyframes rotate {
	0% { transform: rotate(0deg); }
	100% { transform: rotate(360deg); }
}

.file-action {
	flex-shrink: 0;
	margin-left: 12px;
	display: flex;
	gap: 8px;

	.retry-btn,
	.delete-btn {
		cursor: pointer;
		transition: color 0.2s;
	}

	.retry-btn:hover {
		color: #0958d9 !important;
	}

	.delete-btn:hover {
		color: #ff4d4f !important;
	}
}

.upload-drag-area {
	flex: 1;
	min-height: 280px;
	border: 1px dashed #d9d9d9;
	background: #fafafa;
	border-radius: 8px;
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	cursor: pointer;
	transition: border-color 0.2s, background-color 0.2s;

	&:hover,
	&.active {
		border-color: #1677ff;
		background: #f0f5ff;
	}

	.upload-icon-box {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 56px;
		height: 56px;
		border: 1px solid #adc6ff;
		border-radius: 8px;
		background: #fff;
	}

	.upload-tip {
		font-size: 16px;
		color: #262626;
		margin-top: 14px;
		font-weight: 600;
	}

	.upload-sub-tip {
		font-size: 13px;
		color: #8c8c8c;
		margin-top: 8px;
	}
}

.action-bar {
	display: flex;
	align-items: center;
	justify-content: flex-end;
	gap: 10px;
	padding-top: 16px;
	border-top: 1px solid #f0f0f0;
	flex-shrink: 0;
}

.action-summary {
	margin-right: auto;
	font-size: 12px;
	color: #8c8c8c;
}

@media screen and (max-width: 760px) {
	.upload-page {
		padding: 16px;
	}

	.file-list-header {
		align-items: flex-start;
	}

	.action-bar {
		flex-wrap: wrap;
	}

	.action-summary {
		width: 100%;
	}
}
</style>
