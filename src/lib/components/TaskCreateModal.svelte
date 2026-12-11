<script lang="ts">
	import { untrack } from 'svelte';
	import { taskManager, taskState } from '$lib/managers/TaskManager.svelte';
	import type { Parent } from '$lib/models/Parent';
	import type { TaskPriority } from '$lib/models/Task';
	import { datePresets, midSentence, relativeDay, relativeDueLabel } from '$lib/stores/dates';
	import { todayYMD } from '$lib/stores/taskFilters';
	import { openPeek, uiState } from '$lib/stores/ui.svelte';
	import { cn } from '$lib/utils';
	import Menu, { type MenuOption } from './Menu.svelte';
	import ParentMenu from './ParentMenu.svelte';
	import PriorityIcon from './PriorityIcon.svelte';
	import PriorityMenu from './PriorityMenu.svelte';

	type MenuKind = 'priority' | 'parent' | 'do' | 'due';
	type DateField = 'do' | 'due';

	const today = todayYMD();

	let name = $state('');
	let priority = $state<TaskPriority>('Medium');
	let parent = $state<Parent | null>(null);
	let doDate = $state('');
	let due = $state('');
	let saving = $state(false);
	let error = $state<string | null>(null);
	let menu = $state<{ kind: MenuKind; anchor: HTMLElement } | null>(null);
	let picking = $state<DateField | null>(null);

	$effect(() => {
		if (uiState.createOpen) untrack(reset);
	});

	function reset() {
		name = '';
		priority = 'Medium';
		parent =
			uiState.createParent ??
			(uiState.activeBucket ? { kind: 'bucket', name: uiState.activeBucket } : null);
		doDate = uiState.createDoDate ?? '';
		due = '';
		error = null;
		picking = null;
	}

	function close() {
		uiState.createOpen = false;
		menu = null;
	}

	async function create(event: SubmitEvent) {
		event.preventDefault();
		if (name.trim() === '' || saving) return;
		saving = true;
		error = null;
		try {
			const task = await taskManager.createTask(name.trim(), {
				priority,
				parent,
				doDate: doDate || undefined,
				due: due || undefined
			});
			if (doDate || due) await taskManager.setStatus(task.path, 'Unstarted');
			close();
			openPeek(task.path);
		} catch {
			error = taskState.error;
		} finally {
			saving = false;
		}
	}

	function openMenu(kind: MenuKind, event: MouseEvent) {
		const anchor = event.currentTarget as HTMLElement;
		menu = menu?.kind === kind ? null : { kind, anchor };
	}

	function dateOptions(field: DateField): MenuOption[] {
		const value = field === 'do' ? doDate : due;
		return [
			...datePresets(today).map((p) => ({ ...p, checked: p.ymd === value })),
			{ id: 'pick', label: 'Pick a date' },
			{
				id: 'none',
				label: field === 'do' ? 'No date, keep it in the inbox' : 'No deadline',
				checked: value === ''
			}
		];
	}

	function pickDate(field: DateField, id: string) {
		if (id === 'pick') {
			picking = field;
			return;
		}
		const date = datePresets(today).find((p) => p.id === id)?.ymd ?? '';
		if (field === 'do') doDate = date;
		else due = date;
	}

	function showPicker(input: HTMLInputElement) {
		input.focus();
		try {
			input.showPicker();
		} catch {
			// Browsers that refuse showPicker still let the user type or click into the field.
		}
	}

	const doLabel = $derived(doDate ? `Do ${midSentence(relativeDay(doDate, today))}` : 'No do date');
	const dueLabel = $derived(due ? relativeDueLabel(due, today) : 'No deadline');

	const property =
		'flex h-11 items-center gap-2 rounded-[2px] px-2.5 hover:bg-[#1E1F23] hover:text-[#E6E7EA]';
	const dateInput =
		'h-11 rounded-[2px] bg-[#1E1F23] px-2.5 text-[#E6E7EA] [color-scheme:dark] outline-none';
</script>

{#if uiState.createOpen}
	<div
		class="fixed inset-0 z-50 flex justify-center bg-black/60 px-4 pt-[14vh]"
		role="dialog"
		aria-modal="true"
		aria-label="New task"
	>
		<button class="absolute inset-0 cursor-default" aria-label="Close" onclick={close}></button>
		<form
			class="relative flex h-fit w-full max-w-[600px] flex-col rounded-[2px] bg-[#151618] shadow-[0_24px_64px_rgba(0,0,0,0.6)]"
			onsubmit={create}
		>
			<div class="flex flex-col gap-1.5 px-7 pt-6 pb-2">
				<label for="new-task-name" class="text-[13px] text-[#7E8189]">New task</label>
				<input
					id="new-task-name"
					bind:value={name}
					{@attach (node) => node.focus()}
					placeholder="What needs doing?"
					class="h-10 bg-transparent text-[22px] font-light text-[#E6E7EA] outline-none placeholder:text-[#7E8189]"
				/>
			</div>
			<div class="flex flex-wrap gap-x-1 px-[18px] pb-3.5 text-[#9A9DA4]">
				<button
					type="button"
					class={cn(property, menu?.kind === 'priority' && 'bg-[#1E1F23] text-[#E6E7EA]')}
					aria-label="Priority, {priority}"
					onclick={(e) => openMenu('priority', e)}
				>
					<PriorityIcon {priority} />
					{priority}
				</button>
				<button
					type="button"
					class={cn(property, menu?.kind === 'parent' && 'bg-[#1E1F23] text-[#E6E7EA]')}
					onclick={(e) => openMenu('parent', e)}
				>
					{parent?.name ?? 'No bucket'}
				</button>
				{#each [{ field: 'do' as const, label: doLabel, value: doDate }, { field: 'due' as const, label: dueLabel, value: due }] as { field, label, value } (field)}
					{#if picking === field}
						<input
							type="date"
							class={dateInput}
							{value}
							aria-label={field === 'do' ? 'Do date' : 'Due date'}
							{@attach showPicker}
							onchange={(e) => {
								if (field === 'do') doDate = e.currentTarget.value;
								else due = e.currentTarget.value;
							}}
							onblur={() => (picking = null)}
						/>
					{:else}
						<button
							type="button"
							class={cn(property, menu?.kind === field && 'bg-[#1E1F23] text-[#E6E7EA]')}
							aria-haspopup="menu"
							aria-expanded={menu?.kind === field}
							onclick={(e) => openMenu(field, e)}
						>
							{label}
						</button>
					{/if}
				{/each}
			</div>
			{#if error}
				<p class="px-7 pb-3 text-[14px] text-[#E6E7EA]" role="alert">{error}</p>
			{/if}
			<div class="flex items-center gap-2 rounded-b-[2px] bg-[#111113] py-3 pr-[18px] pl-7">
				<span class="flex-1 text-[13px] text-[#7E8189] max-sm:hidden">
					Saved as a note in your Tasks folder.
				</span>
				<span class="flex-1 sm:hidden"></span>
				<button type="button" class="lull-btn-ghost h-11 px-3.5" onclick={close}>Cancel</button>
				<button type="submit" class="lull-btn-primary" disabled={name.trim() === '' || saving}>
					{saving ? 'Creating…' : 'Create'}
				</button>
			</div>
		</form>
	</div>

	{#if menu?.kind === 'priority'}
		<PriorityMenu
			anchor={menu.anchor}
			value={priority}
			onchange={(value) => (priority = value)}
			onclose={() => (menu = null)}
		/>
	{:else if menu?.kind === 'parent'}
		<ParentMenu
			anchor={menu.anchor}
			value={parent}
			onchange={(value) => (parent = value)}
			onclose={() => (menu = null)}
		/>
	{:else if menu?.kind === 'do' || menu?.kind === 'due'}
		{@const field = menu.kind}
		<Menu
			anchor={menu.anchor}
			width={280}
			options={dateOptions(field)}
			onselect={(id) => pickDate(field, id)}
			onclose={() => (menu = null)}
		/>
	{/if}
{/if}
