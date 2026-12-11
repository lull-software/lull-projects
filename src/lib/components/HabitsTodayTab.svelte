<script lang="ts">
	import { vaultManager, vaultState } from '$lib/managers/VaultManager.svelte';
	import {
		habitsManager,
		habitsState,
		kindLabel,
		progressLabel,
		vaultRelative
	} from '$lib/plugins/HabitsManager.svelte';
	import type { DayState, HabitItem } from '$lib/plugins/types';
	import { addDays, longDate, shortDate } from '$lib/stores/dates';
	import { cn } from '$lib/utils';

	let { onmanage }: { onmanage: () => void } = $props();

	const status = $derived(habitsState.viewed ?? habitsState.status);
	const today = $derived(habitsState.status?.today ?? '');
	const isToday = $derived(status?.date === today);
	const barHabits = $derived(status?.habits.filter((h) => h.countsTowardBar) ?? []);
	const usualHabits = $derived(status?.habits.filter((h) => !h.countsTowardBar) ?? []);
	const segments = $derived(
		status ? Array.from({ length: status.bar.goal }, (_, i) => i < status.bar.done) : []
	);
	const blocked = $derived(
		habitsState.templateBlocked?.date === status?.date ? habitsState.templateBlocked : null
	);

	const asDate = (ymd: string) => new Date(`${ymd}T00:00:00`);
	const weekday = (ymd: string) => asDate(ymd).toLocaleDateString('en-US', { weekday: 'short' });

	const dot: Record<DayState, string> = {
		full: 'bg-[#E6E7EA]',
		partial: 'bg-[#7E8189]',
		none: 'bg-[#26272B]',
		nodata: 'shadow-[inset_0_0_0_1px_#26272B]'
	};
	const stateLabel: Record<DayState, string> = {
		full: 'goal met',
		partial: 'part of the goal',
		none: 'nothing ticked',
		nodata: 'no note'
	};

	function toggle(event: Event & { currentTarget: HTMLInputElement }, habit: HabitItem) {
		event.currentTarget.checked = habit.done;
		if (status) void habitsManager.toggle(habit.name, status.date);
	}

	function openNote() {
		if (status) void vaultManager.openInObsidian(vaultRelative(status));
	}
</script>

{#snippet chevron(direction: 'left' | 'right')}
	<svg
		width="16"
		height="16"
		viewBox="0 0 16 16"
		fill="none"
		stroke="currentColor"
		stroke-width="1.3"
		aria-hidden="true"
	>
		<path d={direction === 'left' ? 'M10 3.5L5.5 8l4.5 4.5' : 'M6 3.5l4.5 4.5L6 12.5'} />
	</svg>
{/snippet}

{#snippet row(habit: HabitItem)}
	{@const note = habit.kind === 'usual' ? null : progressLabel(habit)}
	<label
		class={cn(
			'flex min-h-[52px] cursor-pointer items-center gap-3 rounded-[2px] px-3.5 hover:bg-[#111113]',
			habit.done ? 'text-[#E6E7EA]' : 'text-[#9A9DA4]'
		)}
	>
		<input
			class="lull-check"
			type="checkbox"
			checked={habit.done}
			disabled={habitsState.busyHabit === habit.name}
			onchange={(e) => toggle(e, habit)}
		/>
		{#if habit.icon}
			<span class="w-5 shrink-0 text-center leading-none">{habit.icon}</span>
		{/if}
		<span class="min-w-0 flex-1 truncate">{habit.name}</span>
		{#if habit.kind === 'usual'}
			{#if habit.value === false}
				<span class="shrink-0 text-[13px] font-medium text-[#E6E7EA]">missed</span>
			{/if}
			<span
				class="shrink-0 text-[13px] text-[#7E8189]"
				title={habit.assumed ? 'Not in the note, so it counts as done' : undefined}>usual</span
			>
		{:else if note}
			<span class="shrink-0 text-[13px] text-[#7E8189] tabular-nums">{note}</span>
		{:else}
			<span class="shrink-0 text-[13px] text-[#7E8189]">{kindLabel(habit)}</span>
		{/if}
	</label>
{/snippet}

{#if status}
	<div class="flex flex-col gap-10 max-md:gap-7">
		<div class="flex items-center gap-1">
			<button
				class="lull-btn-ghost grid size-11 place-items-center"
				aria-label="Previous day"
				onclick={() => habitsManager.view(addDays(status.date, -1))}
			>
				{@render chevron('left')}
			</button>
			<button
				class="lull-btn-ghost grid size-11 place-items-center disabled:opacity-30"
				aria-label="Next day"
				disabled={status.date >= today}
				onclick={() => habitsManager.view(addDays(status.date, 1))}
			>
				{@render chevron('right')}
			</button>
			<div class="ml-2 min-w-0">
				<h2 class="truncate text-[18px] leading-[1.4] text-[#E6E7EA]">
					{longDate(asDate(status.date))}
				</h2>
				<p class="text-[13px] text-[#7E8189]">
					{shortDate(status.date, today)}, week {Number(status.isoWeek.slice(-2))}
				</p>
			</div>
			<span class="flex-1"></span>
			{#if !isToday}
				<button class="lull-btn-surface" onclick={() => habitsManager.view(null)}>Today</button>
			{/if}
		</div>

		<section
			aria-label="Daily goal"
			class="cut flex flex-col gap-5 bg-[#111113] px-8 pt-6.5 pb-5 max-md:gap-4 max-md:px-5.5 max-md:pt-5.5"
		>
			<div class="flex flex-wrap items-baseline gap-x-3.5 gap-y-1">
				<h3 class="text-[15px] font-medium text-[#E6E7EA]">
					{status.bar.done} of {status.bar.goal}
				</h3>
				<span>
					{isToday ? "for today's goal" : "for that day's goal"}{status.bar.extra > 0
						? `, and ${status.bar.extra} more`
						: ''}
				</span>
				{#if status.bar.full}
					<span class="ml-auto text-[13.5px] text-[#E6E7EA]">Goal met</span>
				{/if}
			</div>
			<div
				class="flex gap-2"
				role="progressbar"
				aria-label="Daily goal"
				aria-valuemin={0}
				aria-valuemax={status.bar.goal}
				aria-valuenow={Math.min(status.bar.done, status.bar.goal)}
			>
				{#each segments as filled, i (i)}
					<span class={cn('h-1 flex-1 rounded-[2px]', filled ? 'bg-brushed' : 'bg-[#26272B]')}
					></span>
				{/each}
			</div>

			<ol class="-mx-2 grid grid-cols-7 gap-1" aria-label="This week">
				{#each status.week as day (day.date)}
					<li>
						<button
							class={cn(
								'flex w-full flex-col items-center gap-1.5 rounded-[2px] py-2.5 hover:bg-[#1B1C1F] disabled:opacity-35 disabled:hover:bg-transparent',
								day.date === status.date && 'bg-[#1E1F23] hover:bg-[#1E1F23]'
							)}
							aria-current={day.date === status.date ? 'date' : undefined}
							aria-label="{longDate(asDate(day.date))}, {day.state === 'nodata'
								? 'no note'
								: `${day.done} of ${day.goal}`}"
							title="{day.done} of {day.goal}, {stateLabel[day.state]}"
							disabled={day.date > today}
							onclick={() => habitsManager.view(day.date)}
						>
							<span class="text-[12.5px] text-[#7E8189]">{weekday(day.date)}</span>
							<span
								class={cn(
									'tabular-nums',
									day.date === today ? 'font-medium text-[#E6E7EA]' : 'text-[#C2C5CB]'
								)}>{Number(day.date.slice(8))}</span
							>
							<span class={cn('size-1.5 rounded-full', dot[day.state])}></span>
						</button>
					</li>
				{/each}
			</ol>
		</section>

		{#if blocked}
			<div
				class="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-[2px] bg-[#111113] py-2 pr-2 pl-5"
				role="alert"
			>
				<p class="min-w-0 flex-1 text-[#9A9DA4]">
					This day's note does not exist yet, and its template uses Templater code that habits
					cannot run. Create it in Obsidian, then tick again.
				</p>
				<button class="lull-btn-surface" onclick={() => habitsManager.openBlockedNote()}>
					Open in Obsidian
				</button>
			</div>
		{/if}

		{#if status.habits.length === 0}
			<section class="flex flex-col gap-4">
				<h3 class="text-[22px] font-light text-[#E6E7EA]">No habits yet</h3>
				<p>Add the first one and it shows up here.</p>
				<div class="pt-2">
					<button class="lull-btn-primary" onclick={onmanage}>Add a habit</button>
				</div>
			</section>
		{:else}
			{#if barHabits.length > 0}
				<section aria-labelledby="habits-bar" class="flex flex-col">
					<h3 id="habits-bar" class="mb-1 pl-3.5 text-[13px] text-[#7E8189]">
						Counts toward the goal
					</h3>
					{#each barHabits as habit (habit.name)}
						{@render row(habit)}
					{/each}
				</section>
			{/if}
			{#if usualHabits.length > 0}
				<section aria-labelledby="habits-usual" class="flex flex-col">
					<h3 id="habits-usual" class="mb-1 pl-3.5 text-[13px] text-[#7E8189]">
						Usual, done unless you mark a miss
					</h3>
					{#each usualHabits as habit (habit.name)}
						{@render row(habit)}
					{/each}
				</section>
			{/if}
		{/if}

		<footer class="flex items-center gap-2 pl-3.5 text-[13px] text-[#7E8189]">
			<span class="min-w-0 flex-1 truncate">
				{#if status.noteExists}
					{vaultRelative(status)}
				{:else}
					No note for this day yet. Ticking a habit creates it from your template.
				{/if}
			</span>
			{#if status.noteExists && vaultState.hasObsidian}
				<button class="lull-btn-ghost h-11 shrink-0 px-3.5 text-[13px]" onclick={openNote}>
					Open in Obsidian
				</button>
			{/if}
		</footer>
	</div>
{/if}
