<script lang="ts">
	import { SvelteSet } from 'svelte/reactivity';
	import Menu, { type MenuOption } from '$lib/components/Menu.svelte';
	import ProjectCreateModal from '$lib/components/ProjectCreateModal.svelte';
	import TopBar from '$lib/components/TopBar.svelte';
	import { bucketState } from '$lib/managers/BucketManager.svelte';
	import { projectManager, projectState } from '$lib/managers/ProjectManager.svelte';
	import { projectTypeState } from '$lib/managers/ProjectTypeManager.svelte';
	import { taskState } from '$lib/managers/TaskManager.svelte';
	import { databaseManager, databaseState } from '$lib/managers/DatabaseManager.svelte';
	import type { Project } from '$lib/models/Project';
	import { statusesFor, typeFor, type Phase } from '$lib/models/ProjectType';
	import {
		bucketOptions,
		bucketParent,
		filterProjects,
		NO_PROJECT_FILTERS,
		PHASE_LABEL,
		projectDetailHref,
		projectProgress,
		projectStatuses,
		type ProjectFilters
	} from '$lib/stores/projectFilters';
	import { uiState } from '$lib/stores/ui.svelte';
	import { cn } from '$lib/utils';

	let creating = $state(false);
	let filters = $state<ProjectFilters>({ ...NO_PROJECT_FILTERS });
	const collapsed = new SvelteSet<Phase>(['done']);

	const types = $derived(projectTypeState.types);
	const groups = $derived(
		filterProjects(projectState.projects, types, uiState.activeBucket, filters)
	);
	const inBucket = $derived(filterProjects(projectState.projects, types, uiState.activeBucket));
	const hasFilters = $derived(filters.statuses.length > 0 || filters.types.length > 0);
	const typeNames = $derived([...new Set(['', ...types.map((t) => t.name)])]);

	type MenuState =
		| { kind: 'status' | 'bucket'; project: Project; anchor: HTMLElement }
		| { kind: 'statuses' | 'types'; anchor: HTMLElement };

	let menu = $state<MenuState | null>(null);

	function openMenu(next: MenuState) {
		const same =
			menu?.kind === next.kind &&
			(!('project' in next) || ('project' in menu && menu.project.path === next.project.path));
		menu = same ? null : next;
	}

	function toggle(list: string[], value: string): string[] {
		return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
	}

	const menuOptions = $derived.by((): MenuOption[] => {
		const m = menu;
		if (m === null) return [];
		switch (m.kind) {
			case 'status':
				return statusesFor(m.project.status, typeFor(m.project.type, types)).map((s) => ({
					id: s,
					label: s,
					checked: s.toLowerCase() === m.project.status.toLowerCase()
				}));
			case 'bucket':
				return bucketOptions(bucketState.buckets, m.project.parent);
			case 'statuses':
				return projectStatuses(projectState.projects, types).map((s) => ({
					id: s,
					label: s,
					checked: filters.statuses.includes(s)
				}));
			case 'types':
				return typeNames.map((t) => ({
					id: t,
					label: t || 'Default',
					checked: filters.types.includes(t)
				}));
		}
	});

	function pick(id: string) {
		const m = menu;
		if (m?.kind === 'status') void projectManager.setStatus(m.project.path, id);
		else if (m?.kind === 'bucket') void projectManager.setParent(m.project.path, bucketParent(id));
		else if (m?.kind === 'statuses') filters.statuses = toggle(filters.statuses, id);
		else if (m?.kind === 'types') filters.types = toggle(filters.types, id);
	}

	function filterLabel(name: string, values: string[]): string {
		if (values.length === 0) return name;
		const first = values[0] || 'Default';
		return `${name}, ${first}${values.length > 1 ? ` and ${values.length - 1} more` : ''}`;
	}

	const filterButton = 'h-11 rounded-[2px] px-3.5 text-[13.5px] whitespace-nowrap';
	const filterIdle = 'text-[#9A9DA4] hover:bg-[#1B1C1F] hover:text-[#E6E7EA]';
	const filterSet = 'bg-[#151618] text-[#E6E7EA] hover:bg-[#1E1F23]';
	const rowButton =
		'relative z-10 h-11 max-w-full min-w-0 truncate rounded-[2px] px-2.5 text-[13.5px] text-[#9A9DA4] hover:bg-[#1B1C1F] hover:text-[#E6E7EA]';
</script>

<svelte:head><title>Projects · Lull Projects</title></svelte:head>

<div
	class="mx-auto flex w-full max-w-[760px] flex-col gap-10 px-10 pt-[52px] pb-10 max-md:gap-7 max-md:px-6 max-md:pt-12 max-md:pb-6"
>
	<TopBar title="Projects">
		<button class="lull-btn-surface" onclick={() => (creating = true)}>New project</button>
	</TopBar>

	<div class="-mt-4 flex flex-wrap items-center gap-1 max-md:-mt-2">
		{#if uiState.activeBucket}
			<span class="pr-1 pl-3.5 text-[13.5px] text-[#9A9DA4]">
				Showing {uiState.activeBucket} only.
			</span>
			<button class={cn(filterButton, filterIdle)} onclick={() => (uiState.activeBucket = null)}>
				Show every bucket
			</button>
		{/if}
		<button
			class={cn(filterButton, filters.statuses.length ? filterSet : filterIdle)}
			onclick={(e) => openMenu({ kind: 'statuses', anchor: e.currentTarget })}
		>
			{filterLabel('Status', filters.statuses)}
		</button>
		{#if typeNames.length > 1}
			<button
				class={cn(filterButton, filters.types.length ? filterSet : filterIdle)}
				onclick={(e) => openMenu({ kind: 'types', anchor: e.currentTarget })}
			>
				{filterLabel('Type', filters.types)}
			</button>
		{/if}
		{#if hasFilters}
			<button
				class={cn(filterButton, filterIdle)}
				onclick={() => (filters = { ...NO_PROJECT_FILTERS })}
			>
				Clear filters
			</button>
		{/if}
	</div>

	{#if projectState.error}
		<div class="flex items-center gap-3 rounded-[2px] bg-[#111113] py-1.5 pr-1.5 pl-5" role="alert">
			<p class="min-w-0 flex-1 text-[#E6E7EA]">{projectState.error}</p>
			<button class="lull-btn-ghost h-11 px-3.5" onclick={() => (projectState.error = null)}>
				Dismiss
			</button>
		</div>
	{/if}

	{#if groups.length === 0}
		{#if projectState.isLoading}
			<p class="text-[#7E8189]">Reading projects…</p>
		{:else if inBucket.length > 0}
			<section class="flex flex-col gap-6 py-8">
				<h2 class="text-[34px] leading-[1.2] font-light text-[#E6E7EA] max-md:text-[28px]">
					No projects match these filters
				</h2>
				<div class="pt-3">
					<button class="lull-btn-surface" onclick={() => (filters = { ...NO_PROJECT_FILTERS })}>
						Clear filters
					</button>
				</div>
			</section>
		{:else}
			<section class="flex flex-col gap-6 py-8" aria-labelledby="projects-empty">
				<h2
					id="projects-empty"
					class="text-[34px] leading-[1.2] font-light tracking-[-0.01em] text-[#E6E7EA] max-md:text-[28px]"
				>
					{uiState.activeBucket ? `No projects in ${uiState.activeBucket}` : 'No projects yet'}
				</h2>
				<p class="max-w-[440px] text-[16px]">
					A project is a note in your Lull database with categories set to Projects. Create one
					here, and Lull saves it as a note in your Projects folder.
				</p>
				<div class="pt-3">
					<button class="lull-btn-primary" onclick={() => (creating = true)}>New project</button>
				</div>
			</section>
		{/if}
	{:else}
		{#each groups as group (group.phase)}
			{@const open = !collapsed.has(group.phase)}
			<section aria-label={PHASE_LABEL[group.phase]} class="flex flex-col">
				<button
					class="flex min-h-[44px] w-full items-center gap-3 rounded-[2px] px-3.5 text-left text-[13px] text-[#7E8189] hover:bg-[#111113] hover:text-[#E6E7EA]"
					aria-expanded={open}
					onclick={() => (open ? collapsed.add(group.phase) : collapsed.delete(group.phase))}
				>
					<svg
						width="16"
						height="16"
						viewBox="0 0 16 16"
						fill="none"
						stroke="currentColor"
						stroke-width="1.3"
						aria-hidden="true"
						class={cn('shrink-0 transition-transform', open && 'rotate-90')}
					>
						<path d="M6 3.5l4.5 4.5L6 12.5" />
					</svg>
					<span class="flex-1">{PHASE_LABEL[group.phase]}</span>
					<span class="tabular-nums">{group.projects.length}</span>
				</button>
				{#if open}
					{#each group.projects as project (project.path)}
						{@const progress = projectProgress(taskState.tasks, project.name)}
						<div
							class={cn(
								'group relative flex min-h-[52px] items-center gap-1.5 rounded-[2px] pr-1.5 pl-3.5 hover:bg-[#111113]',
								projectState.pending.has(project.path) && 'opacity-60'
							)}
						>
							<a
								href={projectDetailHref(project.path)}
								class={cn(
									'min-w-0 truncate after:absolute after:inset-0',
									group.phase === 'done' ? 'text-[#9A9DA4]' : 'text-[#E6E7EA]'
								)}
							>
								{project.name}
							</a>
							{#if project.type}
								<span class="shrink-0 pl-1.5 text-[13px] text-[#7E8189] max-sm:hidden">
									{project.type}
								</span>
							{/if}
							<span class="flex-1"></span>
							{#if databaseState.hasObsidian}
								<button
									class={cn(
										rowButton,
										'opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 max-md:hidden'
									)}
									onclick={() => databaseManager.openInObsidian(project.path)}
								>
									Open in Obsidian
								</button>
							{/if}
							<button
								class={cn(rowButton, 'max-w-[140px]')}
								aria-label="Status: {project.status || 'None'}. Change status"
								onclick={(e) => openMenu({ kind: 'status', project, anchor: e.currentTarget })}
							>
								{project.status || 'No status'}
							</button>
							<button
								class={cn(rowButton, 'max-w-[150px] max-md:hidden')}
								aria-label="Bucket: {project.parent?.name ?? 'None'}. Move to bucket"
								onclick={(e) => openMenu({ kind: 'bucket', project, anchor: e.currentTarget })}
							>
								{project.parent?.name ?? 'No bucket'}
							</button>
							<span
								class="w-[76px] shrink-0 text-right text-[13px] whitespace-nowrap text-[#7E8189] tabular-nums max-sm:w-auto"
								title="{progress.done} of {progress.total} tasks done"
							>
								{progress.total === 0 ? 'No tasks' : `${progress.done}/${progress.total} tasks`}
							</span>
						</div>
					{/each}
				{/if}
			</section>
		{/each}
	{/if}
</div>

{#if menu}
	<Menu
		anchor={menu.anchor}
		options={menuOptions}
		multi={menu.kind === 'statuses' || menu.kind === 'types'}
		searchable={menu.kind === 'bucket' || menu.kind === 'statuses'}
		placeholder={menu.kind === 'bucket' ? 'Move to bucket…' : 'Search…'}
		onselect={pick}
		onclose={() => (menu = null)}
	/>
{/if}

<ProjectCreateModal open={creating} onClose={() => (creating = false)} />
