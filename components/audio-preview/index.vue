<template>
	<view class="audio-preview">
		<audio-cover class="detail-cover" :media="media"></audio-cover>
		<!-- #ifdef H5 -->
		<view class="audio-controls" ref="player"></view>
		<!-- #endif -->
		<!-- #ifndef H5 -->
		<audio :src="media.src" :name="media.originalName" controls @error="failed = true"></audio>
		<!-- #endif -->
		<view class="audio-error" v-if="failed">无法试听，请检查文件地址或浏览器是否支持该格式</view>
	</view>
</template>

<script>
import AudioCover from '../audio-cover/index.vue'

export default {
	name: 'audio-preview',
	components: { AudioCover },
	props: {
		media: { type: Object, required: true }
	},
	data() {
		return { failed: false }
	},
	watch: {
		'media.src'(value) {
			this.failed = false
			if (this.audio) this.audio.src = value
		}
	},
	mounted() {
		// #ifdef H5
		// Vue 2 的 uni-audio 不提供进度条，Web 管理端统一使用浏览器原生控件。
		const container = this.$refs.player
		const audio = document.createElement('audio')
		this.audio = audio
		audio.controls = true
		audio.preload = 'metadata'
		audio.style.cssText = 'display:block;width:100%'
		audio.onerror = () => { this.failed = true }
		audio.src = this.media.src
		const el = container.$el || container
		el.appendChild(audio)
		// 监听详情面板整体的可见性，滚动查看文件信息时保持播放。
		const panel = el.closest('.media-info-wrap')
		if (panel && typeof IntersectionObserver !== 'undefined') {
			this.observer = new IntersectionObserver(([entry]) => {
				if (!entry.isIntersecting) audio.pause()
			})
			this.observer.observe(panel)
		}
		// #endif
	},
	deactivated() {
		this.audio?.pause()
	},
	beforeDestroy() {
		this.release()
	},
	beforeUnmount() {
		this.release()
	},
	methods: {
		release() {
			if (!this.audio) return
			this.observer?.disconnect()
			this.audio.onerror = null
			this.audio.pause()
			this.audio.removeAttribute('src')
			this.audio.load()
			this.audio = null
		}
	}
}
</script>

<style lang="scss" scoped>
.audio-preview {
	background: #f2f7ff;

	.detail-cover {
		max-width: 296px;
		margin: 0 auto;
		--audio-name-size: 17px;
		--audio-meta-size: 13px;
	}

	.audio-controls {
		position: relative;
		max-width: 460px;
		margin: -50px auto 0;
		padding: 0 8px 8px;
	}

	.audio-error {
		margin: 8px 6px 0;
		font-size: 12px;
		color: #ad4e00;
	}
}
</style>
