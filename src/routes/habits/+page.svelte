<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import HabitsGraphTab from '$lib/components/HabitsGraphTab.svelte';
	import HabitsManageTab from '$lib/components/HabitsManageTab.svelte';
	import HabitsTodayTab from '$lib/components/HabitsTodayTab.svelte';
	import PluginInstallDialog from '$lib/components/PluginInstallDialog.svelte';
	import TopBar from '$lib/components/TopBar.svelte';
	import { vaultState } from '$lib/managers/VaultManager.svelte';
	import { habitsManager, habitsState } from '$lib/plugins/HabitsManager.svelte';
	import {
		HABITS_NEEDS_OBSIDIAN,
		HABITS_PLUGIN_ID,
		installBlocker,
		pluginManager
	} from '$lib/plugins/PluginManager.svelte';
	import { uiState } from '$lib/stores/ui.svelte';
	import { cn } from '$lib/utils';

	type Tab = 'today' | 'graph' | 'habits';
	const tabs: { id: Tab; label: string }[] = [
		{ id: 'today', label: 'Today' },
		{ id: 'graph', label: 'Graph' },
		{ id: 'habits', label: 'Habits' }
	];

	let tab = $state<Tab>('today');
	let checked = $state(false);
	let installOpen = $state(false);

	onMount(() => {
		void pluginManager.ensureLoaded().then(() => (checked = true));
	});

	const blocker = $derived(installBlocker(HABITS_PLUGIN_ID));

	$effect(() => {
		if (uiState.habitsInstalled && vaultState.adapter && !blocker) void habitsManager.ensure();
	});
</script>

<svelte:head><title>Habits · Lull</title></svelte:head>

<div
	class="mx-auto flex w-full max-w-[760px] flex-col gap-10 px-10 pt-[52px] pb-10 max-md:gap-7 max-md:px-6 max-md:pt-12 max-md:pb-6"
>
	<TopBar title="Habits">
		{#if uiState.habitsInstalled && !blocker}
			<div class="flex gap-1" role="tablist" aria-label="Habits views">
				{#each tabs as { id, label } (id)}
					<button
						role="tab"
						aria-selected={tab === id}
						class={cn(
							'h-11 rounded-[2px] px-4',
							tab === id
								? 'bg-[#151618] text-[#E6E7EA]'
								: 'text-[#9A9DA4] hover:bg-[#1B1C1F] hover:text-[#E6E7EA]'
						)}
						onclick={() => (tab = id)}
					>
						{label}
					</button>
				{/each}
			</div>
		{/if}
	</TopBar>

	{#if blocker}
		<section class="flex flex-col gap-6 py-8" aria-labelledby="habits-obsidian">
			<h2
				id="habits-obsidian"
				class="text-[34px] leading-[1.2] font-light tracking-[-0.01em] text-[#E6E7EA] max-md:text-[28px]"
			>
				Habits needs an Obsidian vault for now
			</h2>
			<p class="max-w-[460px] text-[16px]">{HABITS_NEEDS_OBSIDIAN}</p>
			<div class="flex flex-wrap items-center gap-x-6 gap-y-2 pt-3">
				<button class="lull-btn-surface" onclick={() => (uiState.pickerOpen = true)}>
					Switch workspace
				</button>
				<a
					href={resolve('/apps')}
					class="flex min-h-[44px] items-center text-[#9A9DA4] hover:text-[#E6E7EA]"
				>
					See every app
				</a>
			</div>
		</section>
	{:else if !uiState.habitsInstalled}
		{#if checked}
			<section class="flex flex-col gap-6 py-8" aria-labelledby="habits-empty">
				<h2
					id="habits-empty"
					class="text-[34px] leading-[1.2] font-light tracking-[-0.01em] text-[#E6E7EA] max-md:text-[28px]"
				>
					Habits is not installed
				</h2>
				<p class="max-w-[440px] text-[16px]">
					Lull Habits tracks habits as true or false properties in your daily notes, with a bar that
					fills toward today's goal.
				</p>
				<div class="flex flex-wrap items-center gap-x-6 gap-y-2 pt-3">
					<button class="lull-btn-primary" onclick={() => (installOpen = true)}>
						Install Lull Habits
					</button>
					<a
						href={resolve('/apps')}
						class="flex min-h-[44px] items-center text-[#9A9DA4] hover:text-[#E6E7EA]"
					>
						See every app
					</a>
				</div>
			</section>
		{/if}
	{:else if !habitsState.status}
		{#if habitsState.error}
			<section class="flex flex-col gap-4 py-8">
				<h2 class="text-[34px] leading-[1.2] font-light text-[#E6E7EA] max-md:text-[28px]">
					Habits could not load
				</h2>
				<p class="max-w-[440px] text-[16px]">{habitsState.error}</p>
				<div class="pt-2">
					<button class="lull-btn-surface" onclick={() => habitsManager.restart()}>
						Try again
					</button>
				</div>
			</section>
		{:else}
			<p class="text-[#7E8189]">Reading habits…</p>
		{/if}
	{:else}
		{#if habitsState.error}
			<div
				class="flex items-center gap-3 rounded-[2px] bg-[#111113] py-1.5 pr-1.5 pl-5"
				role="alert"
			>
				<p class="min-w-0 flex-1 text-[#E6E7EA]">{habitsState.error}</p>
				<button class="lull-btn-ghost h-11 px-3.5" onclick={() => (habitsState.error = null)}>
					Dismiss
				</button>
			</div>
		{/if}
		{#if tab === 'today'}
			<HabitsTodayTab onmanage={() => (tab = 'habits')} />
		{:else if tab === 'graph'}
			<HabitsGraphTab />
		{:else}
			<HabitsManageTab />
		{/if}
	{/if}
</div>

<PluginInstallDialog bind:open={installOpen} />
