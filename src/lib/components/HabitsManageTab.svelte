<script lang="ts">
	import { onMount } from 'svelte';
	import { habitsManager, habitsState, kindLabel } from '$lib/plugins/HabitsManager.svelte';
	import type { HabitItem, HabitKind } from '$lib/plugins/types';
	import { cn } from '$lib/utils';

	onMount(() => {
		void habitsManager.loadGoal();
		void habitsManager.loadDoctor();
	});

	const status = $derived(habitsState.status);
	const goal = $derived(habitsState.goal);
	const doctor = $derived(habitsState.doctor);
	const habits = $derived(status?.habits ?? []);
	const busy = $derived(habitsState.busyHabit !== null);
	const pendingGoal = $derived(
		goal && status && (goal.history.at(-1)?.from ?? '') > status.today ? goal.history.at(-1) : null
	);

	const KINDS: HabitKind[] = ['daily', 'weekly', 'usual'];

	let draft = $state({ name: '', kind: 'daily' as HabitKind, times: 3, icon: '', today: true });
	let formError = $state<string | null>(null);
	let adding = $state(false);
	let editing = $state<{ name: string; kind: HabitKind; times: number; icon: string } | null>(null);

	async function add(event: SubmitEvent) {
		event.preventDefault();
		const name = draft.name.trim();
		if (name === '' || adding) return;
		adding = true;
		formError = null;
		const { result, error } = await habitsManager.add({ ...draft, name, icon: draft.icon.trim() });
		adding = false;
		if (!result) {
			formError = error;
			return;
		}
		draft = { ...draft, name: '', icon: '' };
	}

	function startEdit(habit: HabitItem) {
		editing = {
			name: habit.name,
			kind: habit.kind,
			times: habit.times ?? 3,
			icon: habit.icon ?? ''
		};
		formError = null;
	}

	async function saveEdit(event: SubmitEvent) {
		event.preventDefault();
		if (!editing) return;
		const { name, ...edit } = editing;
		const { result, error } = await habitsManager.update(name, {
			...edit,
			icon: edit.icon.trim()
		});
		if (result) editing = null;
		else formError = error;
	}

	function move(index: number, by: -1 | 1) {
		const names = habits.map((h) => h.name);
		[names[index], names[index + by]] = [names[index + by], names[index]];
		void habitsManager.reorder(names);
	}

	const input =
		'h-11 rounded-[2px] bg-[#0A0A0B] px-3.5 text-[#E6E7EA] outline-none placeholder:text-[#7E8189] focus:shadow-[inset_0_0_0_1px_#6A6D75]';
	const iconButton =
		'lull-btn-ghost grid h-11 w-10 shrink-0 place-items-center disabled:opacity-30';
	const sectionTitle = 'mb-1 pl-3.5 text-[13px] text-[#7E8189]';
</script>

{#snippet glyph(d: string)}
	<svg
		width="16"
		height="16"
		viewBox="0 0 16 16"
		fill="none"
		stroke="currentColor"
		stroke-width="1.3"
		stroke-linecap="round"
		stroke-linejoin="round"
		aria-hidden="true"><path {d} /></svg
	>
{/snippet}

{#snippet kindPicker(value: HabitKind, onpick: (kind: HabitKind) => void)}
	<div class="flex gap-1" role="radiogroup" aria-label="Kind">
		{#each KINDS as kind (kind)}
			<button
				type="button"
				role="radio"
				aria-checked={value === kind}
				class={cn(
					'h-11 rounded-[2px] px-4',
					value === kind
						? 'bg-[#1E1F23] text-[#E6E7EA]'
						: 'text-[#9A9DA4] hover:bg-[#1B1C1F] hover:text-[#E6E7EA]'
				)}
				onclick={() => onpick(kind)}
			>
				{kind}
			</button>
		{/each}
	</div>
{/snippet}

{#snippet timesInput(value: number, onchange: (times: number) => void)}
	<label class="flex items-center gap-2.5 text-[#9A9DA4]">
		<input
			type="number"
			min="1"
			max="7"
			class={cn(input, 'w-16 text-center')}
			{value}
			oninput={(e) => onchange(Number(e.currentTarget.value))}
		/>
		times a week
	</label>
{/snippet}

<div class="flex flex-col gap-10 max-md:gap-7">
	<section
		aria-labelledby="manage-goal"
		class="cut flex flex-col gap-5 bg-[#111113] px-8 pt-6.5 pb-6 max-md:px-5.5 max-md:pt-5.5"
	>
		<h2 id="manage-goal" class="text-[15px] font-medium text-[#E6E7EA]">Daily goal</h2>
		{#if !goal}
			<div class="h-24 animate-pulse rounded-[2px] bg-[#151618]"></div>
		{:else}
			<div class="flex flex-wrap items-center gap-x-6 gap-y-2">
				<div class="flex items-center gap-1">
					<button
						class={cn(iconButton, 'w-11')}
						aria-label="Lower the goal"
						disabled={goal.goal <= 1}
						onclick={() => habitsManager.setGoal(goal.goal - 1)}
					>
						{@render glyph('M3.5 8h9')}
					</button>
					<span
						class="w-12 text-center text-[34px] leading-none font-light text-[#E6E7EA] tabular-nums"
						>{goal.goal}</span
					>
					<button
						class={cn(iconButton, 'w-11')}
						aria-label="Raise the goal"
						disabled={goal.goal >= goal.barHabits}
						onclick={() => habitsManager.setGoal(goal.goal + 1)}
					>
						{@render glyph('M8 3.5v9M3.5 8h9')}
					</button>
				</div>
				<p class="min-w-0 flex-1">
					of {goal.barHabits} daily and weekly habits a day.
					{#if pendingGoal}
						{goal.goalToday} today, {pendingGoal.goal} from tomorrow.
					{/if}
				</p>
			</div>

			{#if goal.warnings.some((w) => w.code === 'goal_capped')}
				<p class="text-[13.5px] text-[#C2C5CB]">
					Capped at {goal.barHabits}, because only {goal.barHabits} habits count toward the bar.
				</p>
			{/if}

			<div class="flex items-center gap-4 rounded-[2px] bg-[#0A0A0B] px-5 py-4">
				<div class="min-w-0 flex-1">
					<p class="text-[#E6E7EA]">Auto-raise</p>
					<p class="text-[13.5px]">
						Offers one more habit a day, from tomorrow, after the bar was full on 5 of the last 7
						days.
					</p>
				</div>
				<button
					role="switch"
					aria-checked={goal.autoRaise}
					aria-label="Auto-raise"
					class={cn(
						'relative h-5 w-9 shrink-0 rounded-full transition-colors',
						goal.autoRaise ? 'bg-[#C2C5CB]' : 'bg-[#26272B]'
					)}
					onclick={() => habitsManager.setAutoRaise(!goal.autoRaise)}
				>
					<span
						class={cn(
							'absolute top-[3px] left-[3px] size-[14px] rounded-full transition-transform',
							goal.autoRaise ? 'translate-x-4 bg-[#0A0A0B]' : 'bg-[#7E8189]'
						)}
					></span>
				</button>
			</div>
			{#if goal.raise.eligible && goal.raise.to !== null}
				<div>
					<button class="lull-btn-surface" onclick={() => habitsManager.raiseGoalIfEligible()}>
						Raise to {goal.raise.to} from tomorrow
					</button>
				</div>
			{/if}
		{/if}
	</section>

	<section aria-labelledby="manage-habits" class="flex flex-col">
		<h2 id="manage-habits" class={sectionTitle}>Habits</h2>
		{#if habits.length === 0}
			<p class="pl-3.5 text-[#7E8189]">No habits yet. Add one below.</p>
		{/if}
		{#each habits as habit, i (habit.name)}
			{#if editing?.name === habit.name}
				<form
					class="flex flex-wrap items-center gap-2 rounded-[2px] bg-[#111113] px-3.5 py-3"
					onsubmit={saveEdit}
				>
					<input
						class={cn(input, 'w-16 px-2 text-center')}
						placeholder="Icon"
						aria-label="Icon"
						maxlength="4"
						bind:value={editing.icon}
					/>
					<span class="min-w-0 flex-1 truncate text-[#E6E7EA]">{habit.name}</span>
					{@render kindPicker(editing.kind, (kind) => editing && (editing.kind = kind))}
					{#if editing.kind === 'weekly'}
						{@render timesInput(editing.times, (times) => editing && (editing.times = times))}
					{/if}
					<button type="button" class="lull-btn-ghost h-11 px-3.5" onclick={() => (editing = null)}>
						Cancel
					</button>
					<button class="lull-btn-surface" disabled={busy}>Save</button>
				</form>
			{:else}
				<div
					class="group flex min-h-[52px] flex-wrap items-center gap-x-3 rounded-[2px] pr-1 pl-3.5 hover:bg-[#111113] max-md:pt-2"
				>
					{#if habit.icon}
						<span class="w-5 shrink-0 text-center leading-none">{habit.icon}</span>
					{/if}
					<span class="min-w-0 flex-1 truncate text-[#E6E7EA]">{habit.name}</span>
					<span class="shrink-0 text-[13px] text-[#7E8189]">{kindLabel(habit)}</span>
					<div
						class="flex shrink-0 items-center opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 max-md:-ml-3 max-md:w-full max-md:opacity-100"
					>
						<button
							class={iconButton}
							aria-label="Move {habit.name} up"
							disabled={i === 0 || busy}
							onclick={() => move(i, -1)}
						>
							{@render glyph('M8 12.5v-9M4 7.5l4-4 4 4')}
						</button>
						<button
							class={iconButton}
							aria-label="Move {habit.name} down"
							disabled={i === habits.length - 1 || busy}
							onclick={() => move(i, 1)}
						>
							{@render glyph('M8 3.5v9M4 8.5l4 4 4-4')}
						</button>
						<button
							class="lull-btn-ghost h-11 px-3 text-[13.5px]"
							disabled={busy}
							onclick={() => startEdit(habit)}
						>
							Edit
						</button>
						<button
							class="lull-btn-ghost h-11 px-3 text-[13.5px]"
							title="Stops tracking, keeps all past daily notes"
							disabled={busy}
							onclick={() => habitsManager.archive(habit.name)}
						>
							Archive
						</button>
					</div>
				</div>
			{/if}
		{/each}
		{#if formError && editing}
			<p class="pt-2 pl-3.5 text-[#E6E7EA]" role="alert">{formError}</p>
		{/if}
		<p class="pt-2 pl-3.5 text-[13px] text-[#7E8189]">
			Archive stops tracking a habit and keeps all past daily notes as they are.
		</p>
	</section>

	<section
		aria-labelledby="manage-add"
		class="flex flex-col gap-4 rounded-[2px] bg-[#111113] px-8 pt-6.5 pb-6 max-md:px-5.5 max-md:pt-5.5"
	>
		<h2 id="manage-add" class="text-[15px] font-medium text-[#E6E7EA]">Add a habit</h2>
		<form class="flex flex-col gap-4" onsubmit={add}>
			<div class="flex gap-2">
				<input
					class={cn(input, 'w-16 shrink-0 px-2 text-center')}
					placeholder="Icon"
					aria-label="Icon (optional)"
					maxlength="4"
					bind:value={draft.icon}
				/>
				<input
					class={cn(input, 'min-w-0 flex-1')}
					placeholder="Habit name, for example Meditate"
					aria-label="Habit name"
					bind:value={draft.name}
				/>
			</div>
			<div class="flex flex-wrap items-center gap-x-5 gap-y-2">
				{@render kindPicker(draft.kind, (kind) => (draft.kind = kind))}
				{#if draft.kind === 'weekly'}
					{@render timesInput(draft.times, (times) => (draft.times = times))}
				{/if}
				<label class="flex min-h-[44px] cursor-pointer items-center gap-3 text-[#C2C5CB]">
					<input type="checkbox" class="lull-check" bind:checked={draft.today} />
					Add to today's note
				</label>
			</div>
			<p class="text-[13.5px] text-[#7E8189]">
				{#if draft.kind === 'daily'}
					Counts toward the bar on every day it is ticked.
				{:else if draft.kind === 'weekly'}
					Counts toward the bar on the days it is ticked, with a target per week.
				{:else}
					Something you do anyway. Counts as done unless you mark a miss, and never fills the bar.
				{/if}
			</p>
			{#if formError && !editing}
				<p class="text-[#E6E7EA]" role="alert">{formError}</p>
			{/if}
			<div>
				<button class="lull-btn-primary" disabled={adding || draft.name.trim() === ''}>
					Add habit
				</button>
			</div>
		</form>
	</section>

	{#if status && status.archived.length > 0}
		<section aria-labelledby="manage-archived" class="flex flex-col">
			<h2 id="manage-archived" class={sectionTitle}>Archived</h2>
			{#each status.archived as habit (habit.name)}
				<div
					class="flex min-h-[52px] items-center gap-3 rounded-[2px] pr-1 pl-3.5 hover:bg-[#111113]"
				>
					{#if habit.icon}
						<span class="w-5 shrink-0 text-center leading-none opacity-60">{habit.icon}</span>
					{/if}
					<span class="min-w-0 flex-1 truncate">{habit.name}</span>
					<span class="shrink-0 text-[13px] text-[#7E8189]">{kindLabel(habit)}</span>
					<button
						class="lull-btn-ghost h-11 shrink-0 px-3 text-[13.5px]"
						disabled={busy}
						onclick={() => habitsManager.unarchive(habit.name)}
					>
						Unarchive
					</button>
				</div>
			{/each}
		</section>
	{/if}

	<section aria-labelledby="manage-workspace" class="flex flex-col gap-3">
		<h2 id="manage-workspace" class="pl-3.5 text-[13px] text-[#7E8189]">Workspace</h2>
		{#if !doctor}
			<div class="h-24 animate-pulse rounded-[2px] bg-[#111113]"></div>
		{:else}
			<dl class="grid grid-cols-[110px_minmax(0,1fr)] gap-x-4 gap-y-1.5 px-3.5 text-[14px]">
				<dt class="text-[#7E8189]">Folder</dt>
				<dd class="truncate text-[#C2C5CB]" title={doctor.vault}>{doctor.vault}</dd>
				<dt class="text-[#7E8189]">Daily notes</dt>
				<dd class="truncate text-[#C2C5CB]">{doctor.settings.folder}/{doctor.settings.format}</dd>
				<dt class="text-[#7E8189]">Template</dt>
				<dd class="truncate text-[#C2C5CB]">{doctor.settings.template ?? 'None'}</dd>
				<dt class="text-[#7E8189]">Notes</dt>
				<dd class="text-[#C2C5CB] tabular-nums">{doctor.notes}</dd>
			</dl>
			{#if doctor.warnings.length === 0}
				<p class="flex min-h-[36px] items-center gap-2.5 px-3.5 text-[13px] text-[#7E8189]">
					<span class="size-1.5 shrink-0 rounded-full bg-[#C2C5CB]"></span>
					habits doctor found no problems.
				</p>
			{:else}
				<ul class="flex flex-col gap-2">
					{#each doctor.warnings as warning, i (i)}
						<li class="flex flex-col gap-1 rounded-[2px] bg-[#111113] px-5 py-4">
							<p class="flex flex-wrap items-baseline gap-x-3 text-[13px] text-[#7E8189]">
								<span>{warning.code}</span>
								{#if warning.habit}<span class="text-[#9A9DA4]">{warning.habit}</span>{/if}
							</p>
							<p class="text-[#C2C5CB]">{warning.message}</p>
							{#if warning.path}
								<p class="truncate text-[13px] text-[#7E8189]">{warning.path}</p>
							{/if}
						</li>
					{/each}
				</ul>
			{/if}
		{/if}
	</section>
</div>
