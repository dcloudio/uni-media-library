<template>
	<svg :width="size" :height="size" viewBox="0 0 24 24" fill="none" stroke="currentColor"
		stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
		<path d="M8 17.5V5l12-2v12.5M8 9l12-2"></path>
		<ellipse cx="5" cy="18" rx="3" ry="2.5"></ellipse>
		<ellipse cx="17" cy="16" rx="3" ry="2.5"></ellipse>
	</svg>
</template>

<script>
export default {
	name: 'audio-icon',
	props: {
		size: { type: Number, default: 18 }
	}
}
</script>
