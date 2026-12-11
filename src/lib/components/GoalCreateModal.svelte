<script lang="ts">
	import { untrack } from 'svelte';
	import { bucketState } from '$lib/managers/BucketManager.svelte';
	import { goalManager, goalState } from '$lib/managers/GoalManager.svelte';
	import { GOAL_STATUSES } from '$lib/models/Goal';
	import type { Parent } from '$lib/models/Parent';
	import { bucketOptions, bucketParent } from '$lib/stores/projectFilters';
	import { uiState } from '$lib/stores/ui.svelte';
	import { cn } from '$lib/utils';
	import Menu, { type MenuOption } from './Menu.svelte';

	let { open, onClose }: { open: boolean; onClose: () => void } = $props();

	let name = $state('');
	let status = $state<string>(GOAL_STATUSES[0]);
	let parent = $state<Parent | null>(null);
	let saving = $state(false);
	let error = $state<string | null>(null);
	let menu = $state<{ kind: 'status' | 'bucket'; anchor: HTMLElement } | null>(null);

	$effect(() => {
		if (open) untrack(reset);
	});

	function reset() {
		name = '';
		status = GOAL_STATUSES[0];
		parent = uiState.activeBucket ? { kind: 'bucket', name: uiState.activeBucket } : null;
		error = null;
		menu = null;
	}

	function close() {
		menu = null;
		onClose();
	}

	async function create(event: SubmitEvent) {
		event.preventDefault();
		if (name.trim() === '' || saving) return;
		saving = true;
		error = null;
		try {
			await goalManager.createGoal(name.trim(), { status, parent });
			close();
		} catch {
			error = goalState.error;
		} finally {
			saving = false;
		}
	}

	function openMenu(kind: 'status' | 'bucket', event: MouseEvent) {
		const anchor = event.currentTarget as HTMLElement;
		menu = menu?.kind === kind ? null : { kind, anchor };
	}

	const options = $derived<MenuOption[]>(
		menu?.kind === 'status'
			? GOAL_STATUSES.map((s) => ({ id: s, label: s, checked: s === status }))
			: bucketOptions(bucketState.buckets, parent)
	);

	function onkeydown(event: KeyboardEvent) {
		if (!open || menu || event.key !== 'Escape') return;
		event.preventDefault();
		close();
	}

	const field = (kind: 'status' | 'bucket') =>
		cn(
			'h-11 rounded-[2px] px-2.5 hover:bg-[#1E1F23] hover:text-[#E6E7EA]',
			menu?.kind === kind ? 'bg-[#1E1F23] text-[#E6E7EA]' : 'text-[#9A9DA4]'
		);
</script>

<svelte:window onkeydowncapture={onkeydown} />

{#if open}
	<div
		class="fixed inset-0 z-50 flex justify-center bg-black/60 px-4 pt-[14vh]"
		role="dialog"
		aria-modal="true"
		aria-labelledby="goal-create-title"
	>
		<button class="absolute inset-0 cursor-default" aria-label="Close" onclick={close}></button>
		<form
			class="relative flex h-fit w-full max-w-[600px] flex-col rounded-[2px] bg-[#151618]"
			onsubmit={create}
		>
			<div class="flex flex-col gap-1.5 px-7 pt-6 pb-2 max-md:px-5.5">
				<label for="goal-create-name" id="goal-create-title" class="text-[13px] text-[#7E8189]"
					>New goal</label
				>
				<input
					id="goal-create-name"
					bind:value={name}
					{@attach (node) => node.focus()}
					placeholder="Goal name"
					class="h-10 bg-transparent text-[22px] font-light text-[#E6E7EA] outline-none placeholder:text-[#7E8189]"
				/>
			</div>
			<div class="flex flex-wrap gap-x-1 px-4.5 pb-3.5 max-md:px-3">
				<button type="button" class={field('status')} onclick={(e) => openMenu('status', e)}>
					{status}
				</button>
				<button type="button" class={field('bucket')} onclick={(e) => openMenu('bucket', e)}>
					{parent?.name ?? 'No bucket'}
				</button>
			</div>
			{#if error}
				<p class="px-7 pb-4 text-[#E6E7EA] max-md:px-5.5" role="alert">{error}</p>
			{/if}
			<div
				class="flex flex-wrap items-center gap-2 rounded-b-[2px] bg-[#111113] py-3 pr-4.5 pl-7 max-md:pl-5.5"
			>
				<span class="min-w-0 flex-1 truncate text-[13px] text-[#7E8189]">
					Saved as a note in your Goals folder.
				</span>
				<button type="button" class="lull-btn-ghost h-11 px-3.5" onclick={close}>Cancel</button>
				<button type="submit" disabled={name.trim() === '' || saving} class="lull-btn-primary">
					{saving ? 'Creating…' : 'Create'}
				</button>
			</div>
		</form>
	</div>

	{#if menu}
		<Menu
			anchor={menu.anchor}
			{options}
			searchable={menu.kind === 'bucket'}
			placeholder="Move to bucket…"
			width={menu.kind === 'status' ? 190 : 220}
			onselect={(id) => (menu?.kind === 'status' ? (status = id) : (parent = bucketParent(id)))}
			onclose={() => (menu = null)}
		/>
	{/if}
{/if}
