<script lang="ts">
	import { taskManager, taskState } from '$lib/managers/TaskManager.svelte';
	import { databaseManager, databaseState } from '$lib/managers/DatabaseManager.svelte';
	import type { Task } from '$lib/models/Task';
	import { scheduleTask } from '$lib/stores/commands.svelte';
	import { taskDateLabel, tomorrowYMD } from '$lib/stores/dates';
	import { openPeek, statusLabel, toggleSelected, uiState } from '$lib/stores/ui.svelte';
	import { cn } from '$lib/utils';
	import Menu, { type MenuOption } from './Menu.svelte';
	import ParentMenu from './ParentMenu.svelte';
	import PriorityIcon from './PriorityIcon.svelte';
	import PriorityMenu from './PriorityMenu.svelte';
	import StatusIcon from './StatusIcon.svelte';
	import StatusMenu from './StatusMenu.svelte';

	let { task, today }: { task: Task; today: string } = $props();

	type MenuKind = 'more' | 'status' | 'priority' | 'parent';
	let row = $state<HTMLDivElement>();
	let menu = $state<{ kind: MenuKind; anchor: HTMLElement } | null>(null);

	const focused = $derived(uiState.focusedPath === task.path);
	const selected = $derived(uiState.selected.has(task.path));
	const selecting = $derived(uiState.selected.size > 0);
	const flagged = $derived(task.priority === 'Urgent' || task.priority === 'High');
	const place = $derived(task.parent?.kind === 'project' ? task.parent.name : task.bucket);
	const when = $derived(taskDateLabel(task, today));
	const whenInLine = $derived(
		when && place ? when.text[0].toLowerCase() + when.text.slice(1) : when?.text
	);

	const moreOptions = $derived<MenuOption[]>([
		{ id: 'status', label: 'Change status', hint: 'S' },
		{ id: 'priority', label: 'Change priority', hint: 'P' },
		{ id: 'parent', label: 'Move to a bucket or project', hint: 'B' },
		{ id: 'select', label: selected ? 'Deselect' : 'Select', hint: 'X' },
		...(databaseState.hasObsidian ? [{ id: 'obsidian', label: 'Open in Obsidian', hint: 'O' }] : [])
	]);

	$effect(() => {
		if (focused) row?.scrollIntoView({ block: 'nearest' });
	});

	function openMenu(kind: MenuKind, event: MouseEvent) {
		const anchor = event.currentTarget as HTMLElement;
		menu = menu?.kind === kind ? null : { kind, anchor };
	}

	function onMore(id: string) {
		const anchor = menu?.anchor;
		if (anchor && (id === 'status' || id === 'priority' || id === 'parent')) {
			menu = { kind: id, anchor };
			return;
		}
		menu = null;
		if (id === 'select') toggleSelected(task.path);
		else if (id === 'obsidian') void databaseManager.openInObsidian(task.path);
	}

	const iconSlot = 'grid size-11 shrink-0 place-items-center max-[700px]:-ml-[13px]';
</script>

<div
	bind:this={row}
	data-path={task.path}
	class={cn(
		'group flex min-h-[52px] items-center gap-1.5 rounded-[2px] pr-3.5 hover:bg-[#111113]',
		'max-[700px]:min-h-[60px] max-[700px]:gap-1 max-[700px]:pr-0 max-[700px]:hover:bg-transparent',
		focused && 'bg-[#111113] shadow-[inset_2px_0_0_#C2C5CB]',
		selected && 'bg-[#151618] hover:bg-[#151618]',
		taskState.pending.has(task.path) && 'opacity-60'
	)}
>
	{#if selecting}
		<label class={iconSlot}>
			<input
				type="checkbox"
				class="lull-check"
				checked={selected}
				aria-label="Select {task.name}"
				onchange={() => toggleSelected(task.path)}
			/>
		</label>
	{:else}
		<button
			class={cn(iconSlot, 'lull-btn-ghost')}
			aria-label="Status, {statusLabel(task.status).toLowerCase()}. Change status"
			onclick={(event) => openMenu('status', event)}
		>
			<StatusIcon status={task.status} class="max-[700px]:size-[18px]" />
		</button>
	{/if}

	<button
		class="flex min-h-[52px] min-w-0 flex-1 flex-col justify-center text-left max-[700px]:min-h-[60px]"
		aria-current={focused || undefined}
		onclick={() => openPeek(task.path)}
	>
		<span class="flex min-w-0 items-center gap-2.5">
			<span
				class={cn(
					'truncate max-[700px]:whitespace-normal',
					task.status === 'Done' ? 'text-[#7E8189]' : 'text-[#E6E7EA]'
				)}
			>
				{task.name}
			</span>
			{#if flagged}
				<span role="img" aria-label="{task.priority} priority" class="flex">
					<PriorityIcon priority={task.priority} />
				</span>
			{/if}
		</span>
		{#if place || when}
			<span class="text-[13.5px] text-[#7E8189] min-[700px]:hidden">
				{place && when ? `${place},` : place}
				{#if when}
					<span class={cn(when.late && 'font-medium text-[#E6E7EA]')}>{whenInLine}</span>
				{/if}
			</span>
		{/if}
	</button>

	<span
		class={cn(
			'flex gap-0.5 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 max-[700px]:hidden',
			(focused || menu) && 'opacity-100'
		)}
	>
		{#if task.status !== 'Done'}
			<button
				class="lull-btn-ghost h-11 px-2.5 text-[13px]"
				onclick={() => scheduleTask(task.path, tomorrowYMD(today))}
			>
				Tomorrow
			</button>
		{/if}
		<button
			class="lull-btn-ghost grid h-11 w-10 place-items-center"
			aria-label="More actions"
			aria-haspopup="menu"
			aria-expanded={menu?.kind === 'more'}
			onclick={(event) => openMenu('more', event)}
		>
			<svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"
				><circle cx="3.5" cy="8" r="1.1" /><circle cx="8" cy="8" r="1.1" /><circle
					cx="12.5"
					cy="8"
					r="1.1"
				/></svg
			>
		</button>
	</span>
	{#if place}
		<span
			class="max-w-[180px] truncate pl-2 text-[13px] whitespace-nowrap text-[#7E8189] max-[700px]:hidden"
		>
			{place}
		</span>
	{/if}
	<span
		class={cn(
			'w-24 shrink-0 text-right text-[13px] whitespace-nowrap max-[700px]:hidden',
			when?.late ? 'font-medium text-[#E6E7EA]' : 'text-[#7E8189]'
		)}
	>
		{when?.text ?? ''}
	</span>
</div>

{#if menu?.kind === 'more'}
	<Menu
		anchor={menu.anchor}
		width={260}
		options={moreOptions}
		onselect={onMore}
		onclose={() => {
			if (menu?.kind === 'more') menu = null;
		}}
	/>
{:else if menu?.kind === 'status'}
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
{/if}
