<script lang="ts">
	import { resolve } from '$app/paths';
	import { vaultState } from '$lib/managers/VaultManager.svelte';
	import { habitsManager, habitsState } from '$lib/plugins/HabitsManager.svelte';
	import { pluginManager } from '$lib/plugins/PluginManager.svelte';
	import type { HabitItem } from '$lib/plugins/types';
	import { uiState } from '$lib/stores/ui.svelte';
	import { cn } from '$lib/utils';

	$effect(() => {
		void pluginManager.ensureLoaded();
	});

	$effect(() => {
		if (uiState.habitsInstalled && vaultState.adapter && vaultState.hasObsidian) {
			void habitsManager.ensure();
		}
	});

	const status = $derived(habitsState.status);
	const segments = $derived(
		status ? Array.from({ length: status.bar.goal }, (_, i) => i < status.bar.done) : []
	);
	const blocked = $derived(
		habitsState.templateBlocked?.date === status?.today ? habitsState.templateBlocked : null
	);

	function progress(habit: HabitItem): string | null {
		if (habit.week) return `${habit.week.done} of ${habit.week.target}`;
		return habit.kind === 'usual' ? 'usual' : null;
	}
</script>

{#if uiState.habitsInstalled && vaultState.hasObsidian}
	{#if status}
		<section
			aria-label="Habits"
			class="cut flex flex-col gap-5 bg-[#111113] px-8 pt-6.5 pb-4.5 max-md:gap-4 max-md:px-5.5 max-md:pt-5.5 max-md:pb-3"
		>
			<div class="flex flex-wrap items-baseline gap-x-3.5 gap-y-1">
				<h2 class="text-[15px] font-medium text-[#E6E7EA]">Habits</h2>
				<span class="text-[#9A9DA4]">{status.bar.done} of {status.bar.goal} for today's goal</span>
				<a
					href={resolve('/habits')}
					class="ml-auto text-[13.5px] text-[#9A9DA4] hover:text-[#E6E7EA]">All habits</a
				>
			</div>

			<div
				class="flex gap-2"
				role="progressbar"
				aria-label="Today's goal"
				aria-valuemin={0}
				aria-valuemax={status.bar.goal}
				aria-valuenow={Math.min(status.bar.done, status.bar.goal)}
			>
				{#each segments as filled, i (i)}
					<span class={cn('h-1 flex-1 rounded-[2px]', filled ? 'bg-brushed' : 'bg-[#26272B]')}
					></span>
				{/each}
			</div>

			{#if status.habits.length === 0}
				<p class="min-h-[44px] text-[#9A9DA4]">
					No habits yet. <a href={resolve('/habits')} class="text-[#E6E7EA]">Add one</a>
				</p>
			{:else}
				<div
					class="grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-x-6 max-md:grid-cols-2 max-md:gap-x-3"
				>
					{#each status.habits as habit (habit.name)}
						{@const note = progress(habit)}
						<label
							class={cn(
								'flex min-h-[44px] cursor-pointer items-center gap-3',
								habit.done ? 'text-[#E6E7EA]' : 'text-[#9A9DA4]'
							)}
						>
							<input
								class="lull-check"
								type="checkbox"
								checked={habit.done}
								disabled={habitsState.busyHabit === habit.name}
								onchange={() => habitsManager.toggle(habit.name)}
							/>
							<span class="min-w-0 truncate">{habit.name}</span>
							{#if note}
								<span class="shrink-0 text-[13px] text-[#7E8189] max-md:hidden">{note}</span>
							{/if}
						</label>
					{/each}
				</div>
			{/if}

			{#if status.goalRaise.eligible && status.goalRaise.to !== null}
				<div
					class="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-[2px] bg-[#0A0A0B] py-2 pr-2 pl-4"
				>
					<p class="min-w-0 flex-1 text-[13.5px] text-[#9A9DA4]">
						The bar was full on {status.goalRaise.fullDays} of the last 7 days.
					</p>
					<button class="lull-btn-surface" onclick={() => habitsManager.raiseGoalIfEligible()}>
						Raise daily goal to {status.goalRaise.to} (starts tomorrow)
					</button>
				</div>
			{/if}

			{#if blocked}
				<div
					class="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-[2px] bg-[#0A0A0B] py-2 pr-2 pl-4"
				>
					<p class="min-w-0 flex-1 text-[13.5px] text-[#9A9DA4]">
						Today's note does not exist yet and its template needs Templater. Create it in Obsidian,
						then tick again.
					</p>
					<button class="lull-btn-surface" onclick={() => habitsManager.openBlockedNote()}>
						Open in Obsidian
					</button>
				</div>
			{/if}

			{#if habitsState.error}
				<p class="text-[13.5px] text-[#E6E7EA]" role="alert">{habitsState.error}</p>
			{/if}
		</section>
	{:else if habitsState.error}
		<section aria-label="Habits" class="cut bg-[#111113] px-8 py-6 max-md:px-5.5">
			<p class="text-[#9A9DA4]">Habits could not load. {habitsState.error}</p>
		</section>
	{:else}
		<div class="cut h-[150px] animate-pulse bg-[#111113]" aria-label="Loading habits"></div>
	{/if}
{/if}
