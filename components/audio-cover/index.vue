<template>
	<view class="audio-cover" :title="media && media.originalName">
		<view v-if="media" class="audio-caption">
			<view class="audio-name">{{ displayName }}</view>
			<view class="audio-meta">{{ format }} · {{ duration }}</view>
		</view>
	</view>
</template>

<script>
import {formatDuration} from '../../common/media'

export default {
	name: 'audio-cover',
	props: {
		media: Object
	},
	computed: {
		format() {
			return (this.media.fileType || '音频').toUpperCase()
		},
		displayName() {
			const name = this.media.originalName || '音频'
			const suffix = '.' + this.format
			return name.toUpperCase().endsWith(suffix) ? name.slice(0, -suffix.length) || name : name
		},
		duration() {
			return formatDuration(this.media.duration, '--:--')
		}
	}
}
</script>

<style lang="scss" scoped>
.audio-cover {
	position: relative;
	aspect-ratio: 1;
	background: #f2f7ff url('./cover.jpg') center / cover no-repeat;
}

.audio-caption {
	position: absolute;
	top: 0;
	left: 7%;
	right: 7%;
	height: 40%;
	display: flex;
	flex-direction: column;
	justify-content: center;
	text-align: center;
	white-space: nowrap;
}

.audio-name {
	font-size: var(--audio-name-size, 13px);
	font-weight: 600;
	line-height: 1.4;
	color: #18365c;
	overflow: hidden;
	text-overflow: ellipsis;
}

.audio-meta {
	margin-top: 2px;
	font-size: var(--audio-meta-size, 11px);
	line-height: 1.4;
	font-variant-numeric: tabular-nums;
	color: #48678e;
}
</style>
