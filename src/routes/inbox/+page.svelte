<script lang="ts">
	import TaskList from '$lib/components/TaskList.svelte';
	import TopBar from '$lib/components/TopBar.svelte';
	import { taskState } from '$lib/managers/TaskManager.svelte';
	import { inboxTasks } from '$lib/stores/taskFilters';
	import { uiState } from '$lib/stores/ui.svelte';
	import { cn } from '$lib/utils';

	const tasks = $derived(inboxTasks(taskState.tasks, uiState.activeBucket));
</script>

<svelte:head><title>Inbox · Lull Projects</title></svelte:head>

<div class="px-10 pt-[52px] pb-10 max-md:px-6 max-md:pt-12 max-md:pb-6">
	<div
		class={cn(
			'mx-auto flex flex-col gap-10 max-md:gap-7',
			uiState.viewMode === 'board' ? 'max-w-[1200px]' : 'max-w-[760px]'
		)}
	>
		<TopBar title="Inbox" subtitle="Tasks without a day yet" viewToggle />
		<TaskList
			{tasks}
			quickAddPlaceholder="Capture a task"
			emptyTitle="Nothing waiting in the inbox"
			emptyHint="New tasks land here until they get a do date or a due date."
		/>
	</div>
</div>
