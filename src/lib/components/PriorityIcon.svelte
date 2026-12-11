<script lang="ts">
	import type { TaskPriority } from '$lib/models/Task';

	let { priority, size = 14 }: { priority: TaskPriority; size?: number } = $props();

	const lit = $derived({ Urgent: 3, High: 3, Medium: 2, Low: 1 }[priority]);
	const on = $derived(priority === 'Urgent' ? '#E6E7EA' : '#C2C5CB');
	const BARS = [
		{ x: 1.5, y: 8, height: 4.5 },
		{ x: 5.7, y: 5, height: 7.5 },
		{ x: 9.9, y: 2, height: 10.5 }
	];
</script>

<svg width={size} height={size} viewBox="0 0 14 14" aria-hidden="true" class="shrink-0">
	{#each BARS as bar, i (i)}
		<rect
			x={bar.x}
			y={bar.y}
			width="2.6"
			height={bar.height}
			rx=".6"
			fill={i < lit ? on : '#3A3C42'}
		/>
	{/each}
</svg>
