<script lang="ts">
	import TaskList from '$lib/components/TaskList.svelte';
	import TopBar from '$lib/components/TopBar.svelte';
	import { taskState } from '$lib/managers/TaskManager.svelte';
	import { inBucket } from '$lib/stores/taskFilters';
	import { uiState } from '$lib/stores/ui.svelte';
	import { cn } from '$lib/utils';

	const tasks = $derived(taskState.tasks.filter((t) => inBucket(t, uiState.activeBucket)));
</script>

<svelte:head><title>Tasks · Lull Projects</title></svelte:head>

<div class="px-10 pt-[52px] pb-10 max-md:px-6 max-md:pt-12 max-md:pb-6">
	<div
		class={cn(
			'mx-auto flex flex-col gap-10 max-md:gap-7',
			uiState.viewMode === 'board' ? 'max-w-[1200px]' : 'max-w-[760px]'
		)}
	>
		<TopBar title="Tasks" viewToggle />
		<TaskList
			{tasks}
			showFilters
			quickAddPlaceholder="Add a task"
			emptyTitle="No tasks yet"
			emptyHint="Each task is a note in your Tasks folder. Add one here, or write the note yourself."
		/>
	</div>
</div>
