<script lang="ts">
	import { MediaQuery } from 'svelte/reactivity';
	import { resolve } from '$app/paths';
	import type { Pathname } from '$app/types';
	import { bucketState } from '$lib/managers/BucketManager.svelte';
	import { projectState } from '$lib/managers/ProjectManager.svelte';
	import { taskManager, taskState } from '$lib/managers/TaskManager.svelte';
	import {
		TASK_PRIORITIES,
		TASK_STATUSES,
		type Task,
		type TaskPriority,
		type TaskStatus
	} from '$lib/models/Task';
	import {
		applyFilters,
		BOARD_COLUMN_ORDER,
		groupByStatus,
		hasFilters,
		LIST_GROUP_ORDER,
		NO_FILTERS,
		todayYMD,
		type TaskFilters
	} from '$lib/stores/taskFilters';
	import { MOD_KEY, openCreate, openPalette, statusLabel, uiState } from '$lib/stores/ui.svelte';
	import { cn } from '$lib/utils';
	import Menu, { type MenuOption } from './Menu.svelte';
	import PriorityIcon from './PriorityIcon.svelte';
	import StatusIcon from './StatusIcon.svelte';
	import TaskBoard from './TaskBoard.svelte';
	import TaskRow from './TaskRow.svelte';

	let {
		tasks,
		showFilters = false,
		showBucketChip = true,
		emptyTitle,
		emptyHint,
		newTaskDoDate = null,
		quickAddPlaceholder,
		onQuickAdd,
		emptySecondaryHref,
		emptySecondaryLabel,
		doneLabel = 'Done'
	}: {
		tasks: Task[];
		showFilters?: boolean;
		showBucketChip?: boolean;
		emptyTitle: string;
		emptyHint: string;
		newTaskDoDate?: string | null;
		quickAddPlaceholder?: string;
		onQuickAdd?: (name: string) => unknown;
		emptySecondaryHref?: Pathname;
		emptySecondaryLabel?: string;
		doneLabel?: string;
	} = $props();

	const today = todayYMD();
	let filters = $state<TaskFilters>({ ...NO_FILTERS });
	let doneOpen = $state(false);
	let draft = $state('');
	let adding = $state(false);

	const visible = $derived(applyFilters(tasks, filters));
	const groups = $derived(groupByStatus(visible, LIST_GROUP_ORDER).filter((g) => g.tasks.length));
	const openGroups = $derived(groups.filter((g) => g.status !== 'Done'));
	const done = $derived(groups.find((g) => g.status === 'Done')?.tasks ?? []);
	const columns = $derived(groupByStatus(visible, BOARD_COLUMN_ORDER));
	const wide = new MediaQuery('min-width: 768px');
	const board = $derived(uiState.viewMode === 'board' && wide.current);
	const showEmpty = $derived(tasks.length === 0 && emptyTitle !== '');

	$effect(() => {
		uiState.rowOrder = !board
			? [...openGroups.flatMap((g) => g.tasks), ...(doneOpen ? done : [])].map((t) => t.path)
			: columns.flatMap((c) => c.tasks.map((t) => t.path));
	});

	$effect(() => {
		const date = newTaskDoDate;
		uiState.newTaskDoDate = date;
		return () => {
			if (uiState.newTaskDoDate === date) uiState.newTaskDoDate = null;
		};
	});

	async function quickAdd(event: SubmitEvent) {
		event.preventDefault();
		const name = draft.trim();
		if (name === '' || adding) return;
		adding = true;
		try {
			if (onQuickAdd) {
				await onQuickAdd(name);
			} else {
				const parent =
					uiState.activeProjectParent ??
					(uiState.activeBucket ? { kind: 'bucket' as const, name: uiState.activeBucket } : null);
				const task = await taskManager.createTask(name, {
					doDate: newTaskDoDate ?? undefined,
					parent: parent ?? undefined
				});
				const status: TaskStatus = newTaskDoDate ? 'Unstarted' : 'Inbox';
				if (task.status !== status) await taskManager.setStatus(task.path, status);
				uiState.focusedPath = task.path;
			}
			draft = '';
		} catch (error) {
			taskState.error = error instanceof Error ? error.message : String(error);
		} finally {
			adding = false;
		}
	}

	type Chip = 'status' | 'priority' | 'bucket' | 'project';
	let chip = $state<{ kind: Chip; anchor: HTMLElement } | null>(null);

	function toggle<T>(list: T[], value: T): T[] {
		return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
	}

	const chipOptions = $derived.by((): MenuOption[] => {
		switch (chip?.kind) {
			case 'status':
				return TASK_STATUSES.map((s) => ({
					id: s,
					label: statusLabel(s),
					checked: filters.statuses.includes(s)
				}));
			case 'priority':
				return TASK_PRIORITIES.map((p) => ({
					id: p,
					label: p,
					checked: filters.priorities.includes(p)
				}));
			case 'bucket':
				return bucketState.buckets.map((b) => ({
					id: b.name,
					label: b.name,
					checked: filters.bucket === b.name
				}));
			case 'project':
				return [...projectState.projects]
					.sort((a, b) => a.name.localeCompare(b.name))
					.map((p) => ({ id: p.name, label: p.name, checked: filters.project === p.name }));
			default:
				return [];
		}
	});

	function pickChip(id: string) {
		if (chip?.kind === 'status') filters.statuses = toggle(filters.statuses, id as TaskStatus);
		else if (chip?.kind === 'priority')
			filters.priorities = toggle(filters.priorities, id as TaskPriority);
		else if (chip?.kind === 'bucket') filters.bucket = filters.bucket === id ? null : id;
		else if (chip?.kind === 'project') filters.project = filters.project === id ? null : id;
	}

	function chipValues(kind: Chip): string[] {
		if (kind === 'status') return filters.statuses.map(statusLabel);
		if (kind === 'priority') return filters.priorities;
		return [filters[kind]].filter((v): v is string => v !== null);
	}

	function chipLabel(kind: Chip): string {
		const values = chipValues(kind);
		const name = kind[0].toUpperCase() + kind.slice(1);
		if (values.length === 0) return name;
		return `${name}: ${values[0]}${values.length > 1 ? ` and ${values.length - 1} more` : ''}`;
	}

	const chips = $derived<Chip[]>(
		uiState.activeBucket
			? ['status', 'priority', 'project']
			: ['status', 'priority', 'bucket', 'project']
	);

	const chipBase =
		'flex h-11 items-center gap-2 rounded-[2px] px-3.5 text-[14px] whitespace-nowrap';
	const chipSet = 'bg-[#111113] text-[#E6E7EA] hover:bg-[#151618]';
	const chipUnset = 'text-[#7E8189] hover:bg-[#1B1C1F] hover:text-[#E6E7EA]';
</script>

<section aria-label="Tasks" class="flex flex-col gap-[22px]">
	{#if showFilters || (showBucketChip && uiState.activeBucket)}
		<div class="flex flex-wrap items-center gap-1">
			{#if showBucketChip && uiState.activeBucket}
				<button
					class={cn(chipBase, chipSet)}
					aria-label="Only {uiState.activeBucket}. Show every bucket"
					onclick={() => (uiState.activeBucket = null)}
				>
					{uiState.activeBucket}
					<svg
						width="14"
						height="14"
						viewBox="0 0 14 14"
						fill="none"
						stroke="#7E8189"
						stroke-width="1.3"
						aria-hidden="true"><path d="M3.5 3.5l7 7M10.5 3.5l-7 7" /></svg
					>
				</button>
			{/if}
			{#if showFilters}
				{#each chips as kind (kind)}
					<button
						class={cn(chipBase, chipValues(kind).length > 0 ? chipSet : chipUnset)}
						aria-haspopup="menu"
						aria-expanded={chip?.kind === kind}
						onclick={(event) => {
							const anchor = event.currentTarget;
							chip = chip?.kind === kind ? null : { kind, anchor };
						}}
					>
						{chipLabel(kind)}
					</button>
				{/each}
				{#if hasFilters(filters)}
					<button
						class="lull-btn-ghost h-11 px-3.5 text-[14px]"
						onclick={() => (filters = { ...NO_FILTERS })}
					>
						Clear filters
					</button>
				{/if}
			{/if}
		</div>
	{/if}

	{#if quickAddPlaceholder && !showEmpty}
		<form
			class="lull-input-bar flex h-[52px] items-center gap-3.5 px-3.5 text-[#7E8189] max-md:hidden"
			onsubmit={quickAdd}
		>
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
				bind:value={draft}
				data-quick-add
				aria-label={quickAddPlaceholder}
				placeholder={quickAddPlaceholder}
				class="min-w-0 flex-1 bg-transparent text-[#E6E7EA] outline-none placeholder:text-[#7E8189]"
				onkeydown={(event) => event.key === 'Escape' && event.currentTarget.blur()}
			/>
			<span class="text-[13px]" aria-hidden="true">{adding ? 'Adding…' : 'C'}</span>
		</form>
	{/if}

	{#if showEmpty}
		{#if taskState.isLoading}
			<p class="pl-3.5 text-[13px] text-[#7E8189]">Reading tasks…</p>
		{:else}
			<div class="flex flex-col gap-6 py-4">
				<h2 class="text-[34px] leading-[1.2] font-light tracking-[-0.01em] text-[#E6E7EA]">
					{emptyTitle}
				</h2>
				<p class="max-w-[440px] text-[16px] text-[#9A9DA4]">{emptyHint}</p>
				<div class="flex flex-wrap items-center gap-x-6 gap-y-2 pt-3">
					<button class="lull-btn-primary max-md:hidden" onclick={() => openCreate(newTaskDoDate)}>
						Add a task
					</button>
					{#if emptySecondaryHref && emptySecondaryLabel}
						<a
							href={resolve(emptySecondaryHref)}
							class="flex min-h-11 items-center text-[#9A9DA4] hover:text-[#E6E7EA]"
						>
							{emptySecondaryLabel}
						</a>
					{/if}
				</div>
			</div>
		{/if}
	{:else if visible.length === 0 && tasks.length > 0}
		<div class="flex flex-wrap items-center gap-x-4 gap-y-2 pl-3.5">
			<p class="text-[#9A9DA4]">No tasks match these filters.</p>
			<button class="lull-btn-ghost h-11 px-3.5" onclick={() => (filters = { ...NO_FILTERS })}>
				Clear filters
			</button>
		</div>
	{:else if board}
		<TaskBoard {columns} {today} />
	{:else if visible.length > 0}
		{#each openGroups as group (group.status)}
			<div>
				<h2 class="mb-1 pl-3.5 text-[13px] text-[#7E8189] max-[700px]:pl-0">
					{statusLabel(group.status)}
				</h2>
				{#each group.tasks as task (task.path)}
					<TaskRow {task} {today} />
				{/each}
			</div>
		{/each}

		{#if done.length > 0}
			<div>
				<button
					class="lull-btn-ghost flex min-h-11 w-full items-center gap-3.5 px-3.5 text-left text-[13px] max-[700px]:-ml-3.5 max-[700px]:w-[calc(100%+14px)]"
					aria-expanded={doneOpen}
					onclick={() => (doneOpen = !doneOpen)}
				>
					<svg
						width="16"
						height="16"
						viewBox="0 0 16 16"
						fill="none"
						stroke="currentColor"
						stroke-width="1.3"
						aria-hidden="true"
						class={cn('transition-transform', doneOpen && 'rotate-90')}
						><path d="M6 3.5l4.5 4.5L6 12.5" /></svg
					>
					<span class="flex-1">{doneLabel}</span>
					<span>{done.length}</span>
				</button>
				{#if doneOpen}
					{#each done as task (task.path)}
						<TaskRow {task} {today} />
					{/each}
				{/if}
			</div>
		{/if}

		<p class="pl-3.5 text-[13px] text-[#7E8189] max-[700px]:hidden">
			Space opens a task. C adds one. {MOD_KEY} K does the rest.
		</p>
	{/if}
</section>

{#if chip}
	<Menu
		anchor={chip.anchor}
		options={chipOptions}
		multi
		searchable={chip.kind === 'project' || chip.kind === 'bucket'}
		onselect={pickChip}
		onclose={() => (chip = null)}
	>
		{#snippet leading(option)}
			{#if chip?.kind === 'status'}
				<StatusIcon status={option.id as TaskStatus} />
			{:else if chip?.kind === 'priority'}
				<PriorityIcon priority={option.id as TaskPriority} />
			{/if}
		{/snippet}
	</Menu>
{/if}

{#if uiState.selected.size > 0}
	<div
		class="pointer-events-none fixed inset-x-0 bottom-6 z-30 flex justify-center px-4 max-md:bottom-[132px]"
		role="status"
	>
		<div
			class="pointer-events-auto flex h-[52px] items-center gap-1 rounded-[2px] bg-[#151618] pr-1.5 pl-5 shadow-[0_18px_48px_rgba(0,0,0,0.55)]"
		>
			<span class="mr-3 text-[14px] text-[#E6E7EA]">{uiState.selected.size} selected</span>
			<button
				class="lull-btn-ghost flex h-11 items-center gap-2.5 px-3 text-[14px]"
				onclick={() => openPalette()}
			>
				Actions <span class="text-[13px] text-[#7E8189]">{MOD_KEY} K</span>
			</button>
			<button
				class="lull-btn-ghost flex h-11 items-center gap-2.5 px-3 text-[14px]"
				onclick={() => uiState.selected.clear()}
			>
				Clear <span class="text-[13px] text-[#7E8189]">Esc</span>
			</button>
		</div>
	</div>
{/if}
