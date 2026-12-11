<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import type { Pathname } from '$app/types';
	import { openCreate, uiState } from '$lib/stores/ui.svelte';
	import { cn } from '$lib/utils';

	const TABS: { label: string; path: Pathname }[] = [
		{ label: 'Today', path: '/today' },
		{ label: 'Inbox', path: '/inbox' },
		{ label: 'Tasks', path: '/tasks' },
		{ label: 'Projects', path: '/projects' }
	];

	const isActive = (path: string) =>
		page.url.pathname === path || page.url.pathname.startsWith(`${path}/`);

	const onTaskPage = $derived(['/today', '/inbox', '/tasks'].some(isActive));
</script>

<div class="shrink-0 md:hidden">
	{#if onTaskPage}
		<div class="px-6 pb-1.5">
			<button
				class="flex h-[52px] w-full items-center gap-3.5 rounded-[2px] bg-[#111113] px-4 text-left text-[16px] text-[#7E8189] hover:bg-[#151618] hover:text-[#E6E7EA]"
				onclick={() => openCreate(uiState.newTaskDoDate)}
			>
				<svg
					width="16"
					height="16"
					viewBox="0 0 16 16"
					fill="none"
					stroke="currentColor"
					stroke-width="1.3"
					aria-hidden="true"><path d="M8 3v10M3 8h10" /></svg
				>
				Add a task
			</button>
		</div>
	{/if}
	<nav
		aria-label="Main"
		class="grid h-[60px] grid-cols-4 text-[14px] box-content pb-[env(safe-area-inset-bottom)]"
	>
		{#each TABS as { label, path } (path)}
			{@const active = isActive(path)}
			<a
				href={resolve(path)}
				aria-current={active ? 'page' : undefined}
				class={cn(
					'flex items-center justify-center',
					active ? 'font-medium text-[#E6E7EA]' : 'text-[#9A9DA4] hover:text-[#E6E7EA]'
				)}
			>
				{label}
			</a>
		{/each}
	</nav>
</div>
