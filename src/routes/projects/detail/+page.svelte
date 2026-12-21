<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import Menu from '$lib/components/Menu.svelte';
	import TaskList from '$lib/components/TaskList.svelte';
	import TopBar from '$lib/components/TopBar.svelte';
	import { bucketState } from '$lib/managers/BucketManager.svelte';
	import { projectManager, projectState } from '$lib/managers/ProjectManager.svelte';
	import { projectTypeState } from '$lib/managers/ProjectTypeManager.svelte';
	import { taskManager, taskState } from '$lib/managers/TaskManager.svelte';
	import { databaseManager, databaseState } from '$lib/managers/DatabaseManager.svelte';
	import { typeFor } from '$lib/models/ProjectType';
	import {
		bucketOptions,
		bucketParent,
		stageStrip,
		tasksForProject
	} from '$lib/stores/projectFilters';
	import { uiState } from '$lib/stores/ui.svelte';
	import { cn } from '$lib/utils';

	const path = $derived(page.url.searchParams.get('path'));
	const project = $derived(projectState.projects.find((p) => p.path === path) ?? null);
	const stages = $derived(
		project ? stageStrip(project.status, typeFor(project.type, projectTypeState.types)) : []
	);
	const tasks = $derived(project ? tasksForProject(taskState.tasks, project.name) : []);
	const done = $derived(tasks.filter((t) => t.status === 'Done').length);

	$effect(() => {
		uiState.activeProjectParent = project
			? {
					kind: 'project',
					name: project.name,
					bucket: project.parent?.kind === 'bucket' ? project.parent.name : null
				}
			: null;
		return () => {
			uiState.activeProjectParent = null;
		};
	});

	let bucketButton = $state<HTMLButtonElement>();
	let bucketMenuOpen = $state(false);
	let quickAdd = $state<HTMLInputElement>();
	let newTask = $state('');
	let adding = $state(false);

	async function addTask(event: SubmitEvent) {
		event.preventDefault();
		const name = newTask.trim();
		if (!project || name === '' || adding) return;
		adding = true;
		try {
			const task = await taskManager.createTask(name, {
				parent: {
					kind: 'project',
					name: project.name,
					bucket: project.parent?.kind === 'bucket' ? project.parent.name : null
				}
			});
			newTask = '';
			uiState.focusedPath = task.path;
		} catch (error) {
			taskState.error = error instanceof Error ? error.message : String(error);
		} finally {
			adding = false;
		}
	}

	const column = $derived(
		cn(
			'mx-auto flex w-full flex-col gap-10 px-10 pt-[52px] pb-10 max-md:gap-7 max-md:px-6 max-md:pt-12 max-md:pb-6',
			uiState.viewMode === 'board' ? 'max-w-[1200px]' : 'max-w-[760px]'
		)
	);
</script>

<svelte:head><title>{project?.name ?? 'Project'} · Lull Projects</title></svelte:head>

{#if project}
	<div class={column}>
		<TopBar viewToggle onNewTask={() => quickAdd?.focus()}>
			{#snippet heading()}
				<nav class="flex min-w-0 flex-col gap-2.5" aria-label="Breadcrumb">
					<a href={resolve('/projects')} class="w-fit text-[#9A9DA4] hover:text-[#E6E7EA]">
						Projects
					</a>
					<h1
						class="text-[34px] leading-[1.15] font-light tracking-[-0.01em] break-words text-[#E6E7EA] max-md:text-[28px]"
					>
						{project.name}
					</h1>
				</nav>
			{/snippet}
			{#if databaseState.hasObsidian}
				<button
					class="lull-btn-ghost h-11 shrink-0 px-3.5"
					onclick={() => databaseManager.openInObsidian(project.path)}
				>
					Open in Obsidian
				</button>
			{/if}
		</TopBar>

		<section aria-labelledby="stage-title" class="flex flex-col gap-3">
			<h2 id="stage-title" class="sr-only">Stage</h2>
			<div class="flex gap-1 overflow-x-auto" role="radiogroup" aria-labelledby="stage-title">
				{#each stages as { stage, state } (stage)}
					<button
						role="radio"
						aria-checked={state === 'current'}
						class={cn(
							'h-10 min-w-fit flex-1 rounded-[2px] px-4 text-[14px] whitespace-nowrap transition-colors',
							state === 'passed' &&
								'bg-[#151618] text-[#9A9DA4] hover:bg-[#1E1F23] hover:text-[#E6E7EA]',
							state === 'current' && 'bg-brushed cursor-default font-medium text-[#0A0A0B]',
							state === 'upcoming' &&
								'bg-[#111113] text-[#7E8189] hover:bg-[#151618] hover:text-[#E6E7EA]'
						)}
						onclick={() => state !== 'current' && projectManager.setStatus(project.path, stage)}
					>
						{stage}
					</button>
				{/each}
			</div>
			<div class="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 text-[13.5px]">
				<button
					bind:this={bucketButton}
					class="lull-btn-ghost -ml-2.5 h-11 max-w-[220px] shrink-0 truncate px-2.5"
					aria-label="Bucket: {project.parent?.name ?? 'None'}. Move to bucket"
					onclick={() => (bucketMenuOpen = !bucketMenuOpen)}
				>
					{project.parent?.name ?? 'No bucket'}
				</button>
				<span class="shrink-0 text-[#7E8189] tabular-nums">
					{tasks.length}
					{tasks.length === 1 ? 'task' : 'tasks'} · {done} done
				</span>
				{#if project.type}
					<span class="shrink-0 text-[#7E8189]">{project.type}</span>
				{/if}
				<span class="min-w-0 truncate text-[13px] text-[#7E8189] max-sm:hidden">
					{project.path}
				</span>
			</div>
		</section>

		{#if projectState.error}
			<div
				class="flex items-center gap-3 rounded-[2px] bg-[#111113] py-1.5 pr-1.5 pl-5"
				role="alert"
			>
				<p class="min-w-0 flex-1 text-[#E6E7EA]">{projectState.error}</p>
				<button class="lull-btn-ghost h-11 px-3.5" onclick={() => (projectState.error = null)}>
					Dismiss
				</button>
			</div>
		{/if}

		<form class="lull-input-bar flex h-[52px] items-center gap-3.5 px-3.5" onsubmit={addTask}>
			<svg
				width="16"
				height="16"
				viewBox="0 0 16 16"
				fill="none"
				stroke="currentColor"
				stroke-width="1.3"
				aria-hidden="true"
				class="shrink-0 text-[#7E8189]"><path d="M8 3v10M3 8h10" /></svg
			>
			<input
				bind:this={quickAdd}
				bind:value={newTask}
				placeholder="Add a task to {project.name}"
				aria-label="New task in {project.name}"
				class="min-w-0 flex-1 bg-transparent text-[#E6E7EA] outline-none placeholder:text-[#7E8189]"
				onkeydown={(e) => e.key === 'Escape' && e.currentTarget.blur()}
			/>
			{#if newTask.trim()}
				<span class="shrink-0 text-[13px] text-[#7E8189]">Enter</span>
			{/if}
		</form>

		{#if tasks.length > 0}
			<TaskList {tasks} showBucketChip={false} emptyTitle="" emptyHint="" />
		{:else}
			<section class="flex flex-col gap-3">
				<h2 class="text-[22px] font-light text-[#E6E7EA]">No tasks in this project yet</h2>
				<p class="max-w-[480px]">
					Add one above. A task joins this project when its note links to {project.name} under projects.
				</p>
			</section>
		{/if}
	</div>

	{#if bucketMenuOpen && bucketButton}
		<Menu
			anchor={bucketButton}
			options={bucketOptions(bucketState.buckets, project.parent)}
			searchable
			placeholder="Move to bucket…"
			onselect={(id) => projectManager.setParent(project.path, bucketParent(id))}
			onclose={() => (bucketMenuOpen = false)}
		/>
	{/if}
{:else}
	<div class={column}>
		<TopBar title="Project" />
		{#if projectState.isLoading}
			<p class="text-[#7E8189]">Reading project…</p>
		{:else}
			<section class="flex flex-col gap-6 py-8">
				<h2
					class="text-[34px] leading-[1.2] font-light tracking-[-0.01em] text-[#E6E7EA] max-md:text-[28px]"
				>
					Project not found
				</h2>
				<p class="max-w-[440px] text-[16px]">It may have been renamed or moved.</p>
				<div class="pt-3">
					<a href={resolve('/projects')} class="lull-btn-surface">Back to projects</a>
				</div>
			</section>
		{/if}
	</div>
{/if}
