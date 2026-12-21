<script lang="ts">
	import { taskManager, taskState } from '$lib/managers/TaskManager.svelte';
	import { databaseManager, databaseState } from '$lib/managers/DatabaseManager.svelte';
	import { scheduleTask } from '$lib/stores/commands.svelte';
	import { datePresets, longDateYMD, relativeDay, tomorrowYMD } from '$lib/stores/dates';
	import { todayYMD } from '$lib/stores/taskFilters';
	import { statusLabel, uiState } from '$lib/stores/ui.svelte';
	import { isTauri } from '$lib/database/adapter.tauri';
	import { cn } from '$lib/utils';
	import Menu, { type MenuOption } from './Menu.svelte';
	import ParentMenu from './ParentMenu.svelte';
	import PriorityIcon from './PriorityIcon.svelte';
	import PriorityMenu from './PriorityMenu.svelte';
	import StatusIcon from './StatusIcon.svelte';
	import StatusMenu from './StatusMenu.svelte';

	type MenuKind = 'status' | 'priority' | 'parent' | 'do' | 'due';
	type DateField = 'do' | 'due';

	const task = $derived(taskState.tasks.find((t) => t.path === uiState.peekTaskPath) ?? null);
	const today = todayYMD();

	let menu = $state<{ kind: MenuKind; anchor: HTMLElement } | null>(null);
	let picking = $state<DateField | null>(null);
	let newStep = $state('');

	const steps = $derived(task?.steps.filter((s) => s.text) ?? []);
	const stepsDone = $derived(steps.filter((s) => s.state === 'x').length);

	function openMenu(kind: MenuKind, event: MouseEvent) {
		const anchor = event.currentTarget as HTMLElement;
		menu = menu?.kind === kind ? null : { kind, anchor };
	}

	function dateOptions(value: string | null, none: string): MenuOption[] {
		return [
			...datePresets(today).map((p) => ({ ...p, checked: p.ymd === value })),
			{ id: 'pick', label: 'Pick a date' },
			{ id: 'none', label: none, checked: value === null }
		];
	}

	function setDate(field: DateField, date: string | null) {
		if (!task) return;
		if (field === 'do') void scheduleTask(task.path, date);
		else void taskManager.setDue(task.path, date);
	}

	function pickDate(field: DateField, id: string) {
		if (id === 'pick') picking = field;
		else setDate(field, datePresets(today).find((p) => p.id === id)?.ymd ?? null);
	}

	function showPicker(input: HTMLInputElement) {
		input.focus();
		try {
			input.showPicker();
		} catch {
			// Browsers that refuse showPicker still let the user type or click into the field.
		}
	}

	async function addStep(event: SubmitEvent) {
		event.preventDefault();
		if (!task || newStep.trim() === '') return;
		const text = newStep;
		newStep = '';
		await taskManager.addStep(task.path, text);
	}

	const value =
		'-ml-2.5 flex min-h-11 items-center gap-2.5 rounded-[2px] px-2.5 text-left text-[#E6E7EA] hover:bg-[#1B1C1F]';
	const quiet = 'lull-btn-ghost h-11 px-2.5 text-[13px]';
	const term = 'text-[13.5px] text-[#7E8189]';
	const dateInput =
		'-ml-2.5 h-11 rounded-[2px] bg-[#151618] px-2.5 text-[#E6E7EA] [color-scheme:dark] outline-none';
</script>

{#if task}
	<aside
		class="flex w-[420px] shrink-0 flex-col gap-[22px] overflow-y-auto bg-[#111113] px-8 pt-6 pb-[26px] max-[959px]:fixed max-[959px]:inset-0 max-[959px]:z-40 max-[959px]:w-full max-md:px-6 max-md:pt-3 max-md:pb-8"
		aria-label="Task details"
	>
		<div class="-mx-3 flex items-center justify-between gap-3">
			<button
				class="lull-btn-ghost flex h-11 items-center gap-2.5 px-3 text-[13.5px]"
				onclick={() => (uiState.peekTaskPath = null)}
			>
				Close<span class="text-[#7E8189]">Esc</span>
			</button>
			{#if databaseState.hasObsidian || isTauri()}
				<button
					class="flex min-h-11 items-center gap-2 px-3 text-[13.5px] text-[#9A9DA4] hover:text-[#E6E7EA]"
					onclick={() =>
						databaseState.hasObsidian
							? databaseManager.openInObsidian(task.path)
							: databaseManager.openFolder()}
				>
					{databaseState.hasObsidian ? 'Open in Obsidian' : 'Open folder'}
					<svg
						width="16"
						height="16"
						viewBox="0 0 16 16"
						fill="none"
						stroke="currentColor"
						stroke-width="1.3"
						aria-hidden="true"><path d="M6.5 3.5H3.5v9h9V9.5M9.5 3.5h3v3M12.5 3.5L7.5 8.5" /></svg
					>
				</button>
			{/if}
		</div>

		<h2 class="text-[26px] leading-[1.25] font-light text-[#E6E7EA]">{task.name}</h2>

		<dl class="grid grid-cols-[92px_minmax(0,1fr)] items-center">
			<dt class={term}>Status</dt>
			<dd class="flex">
				<button class={value} onclick={(e) => openMenu('status', e)}>
					<StatusIcon status={task.status} />
					{statusLabel(task.status)}
				</button>
			</dd>

			<dt class={term}>Priority</dt>
			<dd class="flex">
				<button class={value} onclick={(e) => openMenu('priority', e)}>
					<PriorityIcon priority={task.priority} />
					{task.priority}
				</button>
			</dd>

			<dt class={term}>Project</dt>
			<dd class="flex min-w-0">
				<button class={value} onclick={(e) => openMenu('parent', e)}>
					{#if task.parent?.kind === 'project'}
						<span class="truncate">{task.parent.name}</span>
					{:else}
						<span class="text-[#7E8189]">No project</span>
					{/if}
				</button>
			</dd>

			<dt class={term}>Bucket</dt>
			<dd class="flex min-w-0">
				<button class={value} onclick={(e) => openMenu('parent', e)}>
					{#if task.bucket}
						<span class="truncate">{task.bucket}</span>
					{:else}
						<span class="text-[#7E8189]">No bucket</span>
					{/if}
				</button>
			</dd>

			<dt class={term}>Do</dt>
			<dd class="flex flex-wrap items-center gap-x-1.5">
				{#if picking === 'do'}
					<input
						type="date"
						class={dateInput}
						value={task.doDate ?? ''}
						aria-label="Do date"
						{@attach showPicker}
						onchange={(e) => setDate('do', e.currentTarget.value || null)}
						onblur={() => (picking = null)}
					/>
				{:else}
					<button class={value} onclick={(e) => openMenu('do', e)}>
						{#if task.doDate}
							{relativeDay(task.doDate, today)}
						{:else}
							<span class="text-[#7E8189]">No date</span>
						{/if}
					</button>
				{/if}
				<button class={quiet} onclick={() => setDate('do', tomorrowYMD(today))}>Tomorrow</button>
				{#if task.doDate}
					<button class={quiet} onclick={() => setDate('do', null)}>Clear</button>
				{/if}
			</dd>

			<dt class={term}>Due</dt>
			<dd class="flex flex-wrap items-center gap-x-1.5">
				{#if picking === 'due'}
					<input
						type="date"
						class={dateInput}
						value={task.due ?? ''}
						aria-label="Due date"
						{@attach showPicker}
						onchange={(e) => setDate('due', e.currentTarget.value || null)}
						onblur={() => (picking = null)}
					/>
				{:else}
					<button class={value} onclick={(e) => openMenu('due', e)}>
						{#if task.due}
							<span class={cn(task.due < today && task.status !== 'Done' && 'font-medium')}>
								{longDateYMD(task.due)}
							</span>
						{:else}
							<span class="text-[#7E8189]">No deadline</span>
						{/if}
					</button>
				{/if}
			</dd>
		</dl>

		<section aria-label="Steps" class="flex flex-col">
			<div class="flex items-baseline justify-between pb-1">
				<h3 class={term}>Steps</h3>
				{#if steps.length > 0}
					<span class="text-[13px] text-[#7E8189]">{stepsDone} of {steps.length}</span>
				{/if}
			</div>
			{#each task.steps as step, index (step.line)}
				{#if step.text}
					<label
						class={cn(
							'flex min-h-11 items-center gap-3',
							step.state === ' ' ? 'text-[#E6E7EA]' : 'text-[#7E8189]'
						)}
					>
						<input
							type="checkbox"
							class="lull-check"
							checked={step.state === 'x'}
							onchange={() => taskManager.toggleStep(task.path, index)}
						/>
						{step.text}
					</label>
				{/if}
			{/each}
			<form class="flex min-h-11 items-center gap-3 text-[#7E8189]" onsubmit={addStep}>
				<svg
					width="16"
					height="16"
					viewBox="0 0 16 16"
					fill="none"
					stroke="currentColor"
					stroke-width="1.3"
					aria-hidden="true"
					class="shrink-0"><path d="M8 3v10M3 8h10" /></svg
				>
				<input
					bind:value={newStep}
					aria-label="Add a step"
					placeholder="Add a step"
					class="min-w-0 flex-1 bg-transparent text-[#E6E7EA] outline-none placeholder:text-[#7E8189]"
				/>
			</form>
		</section>

		<section aria-label="Notes" class="flex flex-col gap-1.5">
			<h3 class={term}>Notes</h3>
			{#if task.notes}
				<p class="whitespace-pre-wrap text-[#C2C5CB]">{task.notes}</p>
			{:else}
				<p class="text-[#7E8189]">
					No notes yet. Write them in {databaseState.hasObsidian ? 'Obsidian' : 'the note'}.
				</p>
			{/if}
		</section>

		<p class="mt-auto text-[13px] [overflow-wrap:anywhere] text-[#7E8189]">{task.path}</p>
	</aside>

	{#if menu?.kind === 'status'}
		<StatusMenu
			anchor={menu.anchor}
			value={task.status}
			onchange={(status) => taskManager.setStatus(task.path, status)}
			onclose={() => (menu = null)}
		/>
	{:else if menu?.kind === 'priority'}
		<PriorityMenu
			anchor={menu.anchor}
			value={task.priority}
			onchange={(priority) => taskManager.setPriority(task.path, priority)}
			onclose={() => (menu = null)}
		/>
	{:else if menu?.kind === 'parent'}
		<ParentMenu
			anchor={menu.anchor}
			value={task.parent}
			onchange={(parent) => taskManager.setParent(task.path, parent)}
			onclose={() => (menu = null)}
		/>
	{:else if menu?.kind === 'do' || menu?.kind === 'due'}
		{@const field = menu.kind}
		<Menu
			anchor={menu.anchor}
			width={280}
			options={dateOptions(
				field === 'do' ? task.doDate : task.due,
				field === 'do' ? 'No date' : 'No deadline'
			)}
			onselect={(id) => pickDate(field, id)}
			onclose={() => (menu = null)}
		/>
	{/if}
{/if}
