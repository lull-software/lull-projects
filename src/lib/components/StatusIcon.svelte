<script lang="ts">
	import type { TaskStatus } from '$lib/models/Task';

	let {
		status,
		size = 16,
		class: className = ''
	}: { status: TaskStatus; size?: number; class?: string } = $props();
</script>

<svg
	width={size}
	height={size}
	viewBox="0 0 16 16"
	fill="none"
	aria-hidden="true"
	class="shrink-0 {className}"
>
	{#if status === 'Done'}
		<circle cx="8" cy="8" r="7" fill="#7E8189" />
		<path d="M5 8.2l2 2 4-4.3" stroke="#0A0A0B" stroke-width="1.4" />
	{:else if status === 'In Progress'}
		<circle cx="8" cy="8" r="6.4" stroke="#C2C5CB" stroke-width="1.2" />
		<path d="M8 1.6a6.4 6.4 0 0 1 0 12.8z" fill="#C2C5CB" />
	{:else if status === 'Inbox'}
		<circle cx="8" cy="8" r="6.4" stroke="#7E8189" stroke-width="1.2" stroke-dasharray="2.5 2" />
	{:else if status === 'Whenever'}
		<circle
			cx="8"
			cy="8"
			r="6.4"
			stroke="#7E8189"
			stroke-width="1.4"
			stroke-dasharray="0.1 2.6"
			stroke-linecap="round"
		/>
	{:else}
		<circle cx="8" cy="8" r="6.4" stroke="#7E8189" stroke-width="1.2" />
	{/if}
</svg>
