<script lang="ts">
	import { untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { bucketState } from '$lib/managers/BucketManager.svelte';
	import { projectManager, projectState } from '$lib/managers/ProjectManager.svelte';
	import { projectTypeState } from '$lib/managers/ProjectTypeManager.svelte';
	import type { Parent } from '$lib/models/Parent';
	import { defaultType } from '$lib/models/ProjectType';
	import {
		bucketOptions,
		bucketParent,
		projectDestinationFolder,
		projectDetailHref
	} from '$lib/stores/projectFilters';
	import { uiState } from '$lib/stores/ui.svelte';
	import { cn } from '$lib/utils';
	import Menu, { type MenuOption } from './Menu.svelte';

	let { open, onClose }: { open: boolean; onClose: () => void } = $props();

	type MenuKind = 'type' | 'status' | 'bucket';

	let name = $state('');
	let typeName = $state('');
	let status = $state('');
	let parent = $state<Parent | null>(null);
	let saving = $state(false);
	let error = $state<string | null>(null);
	let menu = $state<{ kind: MenuKind; anchor: HTMLElement } | null>(null);

	const types = $derived(
		projectTypeState.types.some((t) => t.name === '')
			? projectTypeState.types
			: [defaultType(), ...projectTypeState.types]
	);
	const type = $derived(types.find((t) => t.name === typeName) ?? types[0]);
	const folder = $derived(projectDestinationFolder(type));

	$effect(() => {
		if (open) untrack(reset);
	});

	function reset() {
		name = '';
		chooseType(types[0].name);
		parent = uiState.activeBucket ? { kind: 'bucket', name: uiState.activeBucket } : null;
		error = null;
		menu = null;
	}

	function chooseType(next: string) {
		typeName = next;
		status = (types.find((t) => t.name === next) ?? types[0]).statuses[0];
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
			const project = await projectManager.createProject(name.trim(), {
				status,
				parent,
				template: type.template || undefined,
				folder
			});
			close();
			await goto(projectDetailHref(project.path));
		} catch {
			error = projectState.error;
		} finally {
			saving = false;
		}
	}

	function openMenu(kind: MenuKind, event: MouseEvent) {
		const anchor = event.currentTarget as HTMLElement;
		menu = menu?.kind === kind ? null : { kind, anchor };
	}

	const options = $derived.by((): MenuOption[] => {
		if (menu?.kind === 'type') {
			return types.map((t) => ({
				id: t.name,
				label: t.name || 'Default',
				hint: `${t.statuses.length} stages`,
				checked: t.name === type.name
			}));
		}
		if (menu?.kind === 'status') {
			return type.statuses.map((s) => ({ id: s, label: s, checked: s === status }));
		}
		return bucketOptions(bucketState.buckets, parent);
	});

	function pick(id: string) {
		if (menu?.kind === 'type') chooseType(id);
		else if (menu?.kind === 'status') status = id;
		else parent = bucketParent(id);
	}

	function onkeydown(event: KeyboardEvent) {
		if (!open || menu || event.key !== 'Escape') return;
		event.preventDefault();
		close();
	}

	const field = (kind: MenuKind) =>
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
		aria-labelledby="project-create-title"
	>
		<button class="absolute inset-0 cursor-default" aria-label="Close" onclick={close}></button>
		<form
			class="relative flex h-fit w-full max-w-[600px] flex-col rounded-[2px] bg-[#151618]"
			onsubmit={create}
		>
			<div class="flex flex-col gap-1.5 px-7 pt-6 pb-2 max-md:px-5.5">
				<label
					for="project-create-name"
					id="project-create-title"
					class="text-[13px] text-[#7E8189]">New project</label
				>
				<input
					id="project-create-name"
					bind:value={name}
					{@attach (node) => node.focus()}
					placeholder="Project name"
					class="h-10 bg-transparent text-[22px] font-light text-[#E6E7EA] outline-none placeholder:text-[#7E8189]"
				/>
			</div>
			<div class="flex flex-wrap gap-x-1 px-4.5 pb-2 max-md:px-3">
				<button type="button" class={field('type')} onclick={(e) => openMenu('type', e)}>
					{type.name || 'Default'}
				</button>
				<button type="button" class={field('status')} onclick={(e) => openMenu('status', e)}>
					{status}
				</button>
				<button type="button" class={field('bucket')} onclick={(e) => openMenu('bucket', e)}>
					{parent?.name ?? 'No bucket'}
				</button>
			</div>
			<ol
				class="flex flex-wrap items-center gap-x-2 gap-y-1 px-7 pb-5 text-[13px] max-md:px-5.5"
				aria-label="{type.name || 'Default'} stages"
			>
				{#each type.statuses as stage, i (stage)}
					<li class="flex items-center gap-2">
						{#if i > 0}<span class="h-px w-3 bg-[#3A3C42]" aria-hidden="true"></span>{/if}
						<span class={stage === status ? 'text-[#E6E7EA]' : 'text-[#7E8189]'}>{stage}</span>
					</li>
				{/each}
			</ol>
			{#if error}
				<p class="px-7 pb-4 text-[#E6E7EA] max-md:px-5.5" role="alert">{error}</p>
			{/if}
			<div
				class="flex flex-wrap items-center gap-2 rounded-b-[2px] bg-[#111113] py-3 pr-4.5 pl-7 max-md:pl-5.5"
			>
				<span class="min-w-0 flex-1 truncate text-[13px] text-[#7E8189]">
					Saved as a note in {folder ?? 'your Projects folder'}.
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
			width={menu.kind === 'type' ? 240 : 220}
			onselect={pick}
			onclose={() => (menu = null)}
		/>
	{/if}
{/if}
