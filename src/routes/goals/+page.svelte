<script lang="ts">
	import { SvelteSet } from 'svelte/reactivity';
	import GoalCreateModal from '$lib/components/GoalCreateModal.svelte';
	import Menu, { type MenuOption } from '$lib/components/Menu.svelte';
	import TopBar from '$lib/components/TopBar.svelte';
	import { bucketState } from '$lib/managers/BucketManager.svelte';
	import { goalManager, goalState } from '$lib/managers/GoalManager.svelte';
	import { databaseManager, databaseState } from '$lib/managers/DatabaseManager.svelte';
	import type { Goal } from '$lib/models/Goal';
	import { defaultType, statusesFor } from '$lib/models/ProjectType';
	import {
		bucketOptions,
		bucketParent,
		filterGoals,
		goalPhase,
		groupGoals
	} from '$lib/stores/projectFilters';
	import { uiState } from '$lib/stores/ui.svelte';
	import { cn } from '$lib/utils';

	let creating = $state(false);
	const collapsed = new SvelteSet<string>(['done']);

	const groups = $derived(groupGoals(filterGoals(goalState.goals, uiState.activeBucket)));

	let menu = $state<{ kind: 'status' | 'bucket'; goal: Goal; anchor: HTMLElement } | null>(null);

	function openMenu(kind: 'status' | 'bucket', goal: Goal, event: MouseEvent) {
		const anchor = event.currentTarget as HTMLElement;
		menu = menu?.kind === kind && menu.goal.path === goal.path ? null : { kind, goal, anchor };
	}

	const menuOptions = $derived.by((): MenuOption[] => {
		if (!menu) return [];
		if (menu.kind === 'bucket') return bucketOptions(bucketState.buckets, menu.goal.parent);
		const status = menu.goal.status;
		return statusesFor(status, defaultType()).map((s) => ({
			id: s,
			label: s,
			checked: s.toLowerCase() === status.toLowerCase()
		}));
	});

	function pick(id: string) {
		if (menu?.kind === 'status') void goalManager.setStatus(menu.goal.path, id);
		else if (menu?.kind === 'bucket') void goalManager.setParent(menu.goal.path, bucketParent(id));
	}

	const rowButton =
		'h-11 max-w-full min-w-0 truncate rounded-[2px] px-2.5 text-[13.5px] text-[#9A9DA4] hover:bg-[#1B1C1F] hover:text-[#E6E7EA]';
</script>

<svelte:head><title>Goals · Lull Projects</title></svelte:head>

<div
	class="mx-auto flex w-full max-w-[760px] flex-col gap-10 px-10 pt-[52px] pb-10 max-md:gap-7 max-md:px-6 max-md:pt-12 max-md:pb-6"
>
	<TopBar title="Goals">
		<button class="lull-btn-surface" onclick={() => (creating = true)}>New goal</button>
	</TopBar>

	{#if uiState.activeBucket}
		<div class="-mt-4 flex flex-wrap items-center gap-1 max-md:-mt-2">
			<span class="pr-1 pl-3.5 text-[13.5px] text-[#9A9DA4]">
				Showing {uiState.activeBucket} only.
			</span>
			<button
				class="h-11 rounded-[2px] px-3.5 text-[13.5px] text-[#9A9DA4] hover:bg-[#1B1C1F] hover:text-[#E6E7EA]"
				onclick={() => (uiState.activeBucket = null)}
			>
				Show every bucket
			</button>
		</div>
	{/if}

	{#if goalState.error}
		<div class="flex items-center gap-3 rounded-[2px] bg-[#111113] py-1.5 pr-1.5 pl-5" role="alert">
			<p class="min-w-0 flex-1 text-[#E6E7EA]">{goalState.error}</p>
			<button class="lull-btn-ghost h-11 px-3.5" onclick={() => (goalState.error = null)}>
				Dismiss
			</button>
		</div>
	{/if}

	{#if groups.length === 0}
		{#if goalState.isLoading}
			<p class="text-[#7E8189]">Reading goals…</p>
		{:else}
			<section class="flex flex-col gap-6 py-8" aria-labelledby="goals-empty">
				<h2
					id="goals-empty"
					class="text-[34px] leading-[1.2] font-light tracking-[-0.01em] text-[#E6E7EA] max-md:text-[28px]"
				>
					{uiState.activeBucket ? `No goals in ${uiState.activeBucket}` : 'No goals yet'}
				</h2>
				<p class="max-w-[440px] text-[16px]">
					A goal is a note in your Lull database with categories set to Goals. Create one here, and
					Lull saves it as a note in your Goals folder.
				</p>
				<div class="pt-3">
					<button class="lull-btn-primary" onclick={() => (creating = true)}>New goal</button>
				</div>
			</section>
		{/if}
	{:else}
		{#each groups as group (group.status)}
			{@const key = group.status.toLowerCase()}
			{@const open = !collapsed.has(key)}
			<section aria-label={group.status || 'No status'} class="flex flex-col">
				<button
					class="flex min-h-[44px] w-full items-center gap-3 rounded-[2px] px-3.5 text-left text-[13px] text-[#7E8189] hover:bg-[#111113] hover:text-[#E6E7EA]"
					aria-expanded={open}
					onclick={() => (open ? collapsed.add(key) : collapsed.delete(key))}
				>
					<svg
						width="16"
						height="16"
						viewBox="0 0 16 16"
						fill="none"
						stroke="currentColor"
						stroke-width="1.3"
						aria-hidden="true"
						class={cn('shrink-0 transition-transform', open && 'rotate-90')}
					>
						<path d="M6 3.5l4.5 4.5L6 12.5" />
					</svg>
					<span class="flex-1">{group.status || 'No status'}</span>
					<span class="tabular-nums">{group.goals.length}</span>
				</button>
				{#if open}
					{#each group.goals as goal (goal.path)}
						<div
							class={cn(
								'group flex min-h-[52px] items-center gap-1.5 rounded-[2px] pr-1.5 pl-3.5 hover:bg-[#111113]',
								goalState.pending.has(goal.path) && 'opacity-60'
							)}
						>
							<span
								class={cn(
									'min-w-0 flex-1 truncate',
									goalPhase(goal.status) === 'done' ? 'text-[#9A9DA4]' : 'text-[#E6E7EA]'
								)}
							>
								{goal.name}
							</span>
							{#if databaseState.hasObsidian}
								<button
									class={cn(
										rowButton,
										'opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 max-md:hidden'
									)}
									onclick={() => databaseManager.openInObsidian(goal.path)}
								>
									Open in Obsidian
								</button>
							{/if}
							<button
								class={cn(rowButton, 'max-w-[140px]')}
								aria-label="Status: {goal.status || 'None'}. Change status"
								onclick={(e) => openMenu('status', goal, e)}
							>
								{goal.status || 'No status'}
							</button>
							<button
								class={cn(rowButton, 'max-w-[150px] max-md:hidden')}
								aria-label="Bucket: {goal.parent?.name ?? 'None'}. Move to bucket"
								onclick={(e) => openMenu('bucket', goal, e)}
							>
								{goal.parent?.name ?? 'No bucket'}
							</button>
						</div>
					{/each}
				{/if}
			</section>
		{/each}
	{/if}
</div>

{#if menu}
	<Menu
		anchor={menu.anchor}
		options={menuOptions}
		searchable={menu.kind === 'bucket'}
		placeholder="Move to bucket…"
		width={menu.kind === 'status' ? 190 : 220}
		onselect={pick}
		onclose={() => (menu = null)}
	/>
{/if}

<GoalCreateModal open={creating} onClose={() => (creating = false)} />
