<script lang="ts">
	import type { Snippet } from 'svelte';
	import { setViewMode, uiState, type ViewMode } from '$lib/stores/ui.svelte';
	import { cn } from '$lib/utils';

	let {
		title = '',
		subtitle,
		viewToggle = false,
		onNewTask,
		heading,
		children
	}: {
		title?: string;
		subtitle?: string;
		viewToggle?: boolean;
		onNewTask?: () => void;
		heading?: Snippet;
		children?: Snippet;
	} = $props();

	const modes: { mode: ViewMode; label: string }[] = [
		{ mode: 'list', label: 'List' },
		{ mode: 'board', label: 'Board' }
	];
</script>

<header class="flex flex-wrap items-end justify-between gap-4">
	<div class="min-w-0">
		{#if heading}
			{@render heading()}
		{:else}
			<h1
				class="text-[42px] leading-[1.1] font-light tracking-[-0.01em] text-[#E6E7EA] max-md:text-[40px]"
			>
				{title}
			</h1>
			{#if subtitle}
				<p class="mt-2.5 text-[15px] text-[#9A9DA4] max-md:mt-2">{subtitle}</p>
			{/if}
		{/if}
	</div>
	{#if children || viewToggle || onNewTask}
		<div class="flex flex-wrap items-center gap-1">
			{@render children?.()}
			{#if viewToggle}
				<div class="flex gap-1 max-md:hidden" role="group" aria-label="View">
					{#each modes as { mode, label } (mode)}
						<button
							aria-pressed={uiState.viewMode === mode}
							class={cn(
								'h-11 rounded-[2px] px-4',
								uiState.viewMode === mode ? 'bg-[#151618] text-[#E6E7EA]' : 'lull-btn-ghost'
							)}
							onclick={() => setViewMode(mode)}
						>
							{label}
						</button>
					{/each}
				</div>
			{/if}
			{#if onNewTask}
				<button class="lull-btn-surface" onclick={onNewTask}>
					<svg
						width="16"
						height="16"
						viewBox="0 0 16 16"
						fill="none"
						stroke="currentColor"
						stroke-width="1.3"
						aria-hidden="true"><path d="M8 3v10M3 8h10" /></svg
					>
					New task
				</button>
			{/if}
		</div>
	{/if}
</header>
