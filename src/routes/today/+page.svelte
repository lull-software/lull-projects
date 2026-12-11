<script lang="ts">
	import HabitBar from '$lib/components/HabitBar.svelte';
	import TaskList from '$lib/components/TaskList.svelte';
	import TopBar from '$lib/components/TopBar.svelte';
	import { taskState } from '$lib/managers/TaskManager.svelte';
	import { longDate } from '$lib/stores/dates';
	import { inboxTasks, todayTasks, todayYMD } from '$lib/stores/taskFilters';
	import { uiState } from '$lib/stores/ui.svelte';
	import { cn } from '$lib/utils';

	const today = todayYMD();
	const tasks = $derived(todayTasks(taskState.tasks, today, uiState.activeBucket));
	const waiting = $derived(inboxTasks(taskState.tasks, uiState.activeBucket).length);
</script>

<svelte:head><title>Today · Lull</title></svelte:head>

<div class="px-10 pt-[52px] pb-10 max-md:px-6 max-md:pt-12 max-md:pb-6">
	<div
		class={cn(
			'mx-auto flex flex-col gap-10 max-md:gap-7',
			uiState.viewMode === 'board' ? 'max-w-[1200px]' : 'max-w-[760px]'
		)}
	>
		<TopBar title="Today" subtitle={longDate(new Date())} viewToggle />
		<HabitBar />
		<TaskList
			{tasks}
			newTaskDoDate={today}
			quickAddPlaceholder="Add a task for today"
			doneLabel="Done today"
			emptyTitle="Nothing planned for today"
			emptyHint="Tasks show up here once their do date or due date is today, or has passed."
			emptySecondaryHref={waiting > 0 ? '/inbox' : undefined}
			emptySecondaryLabel="Pick from the inbox, {waiting} waiting"
		/>
	</div>
</div>
