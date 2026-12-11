<script lang="ts">
	import { taskManager, taskState } from '$lib/managers/TaskManager.svelte';
	import type { TaskStatus } from '$lib/models/Task';
	import { taskDateLabel } from '$lib/stores/dates';
	import type { StatusGroup } from '$lib/stores/taskFilters';
	import { openPeek, statusLabel, uiState } from '$lib/stores/ui.svelte';
	import { cn } from '$lib/utils';

	let { columns, today }: { columns: StatusGroup[]; today: string } = $props();

	let dragging = $state<string | null>(null);
	let over = $state<TaskStatus | null>(null);

	function drop(status: TaskStatus) {
		const task = taskState.tasks.find((t) => t.path === dragging);
		if (task && task.status !== status) void taskManager.setStatus(task.path, status);
		dragging = null;
		over = null;
	}
</script>

<div class="-mx-3.5 flex gap-2 overflow-x-auto pb-2">
	{#each columns as column (column.status)}
		<section
			class={cn(
				'flex min-w-[200px] flex-1 basis-0 flex-col gap-1.5 rounded-[2px] p-1.5 transition-colors',
				over === column.status && 'bg-[#111113]'
			)}
			aria-label={statusLabel(column.status)}
			ondragover={(event) => {
				event.preventDefault();
				over = column.status;
			}}
			ondragleave={(event) => {
				if (!event.currentTarget.contains(event.relatedTarget as Node)) over = null;
			}}
			ondrop={(event) => {
				event.preventDefault();
				drop(column.status);
			}}
		>
			<h2 class="flex items-baseline gap-2.5 px-2 pb-1 text-[13px] text-[#7E8189]">
				{statusLabel(column.status)}
				<span>{column.tasks.length}</span>
			</h2>
			<ul class="flex min-h-[88px] flex-1 flex-col gap-1.5">
				{#each column.tasks as task (task.path)}
					{@const when = taskDateLabel(task, today)}
					{@const place = task.parent?.kind === 'project' ? task.parent.name : task.bucket}
					<li
						draggable="true"
						class={cn(dragging === task.path && 'opacity-40')}
						ondragstart={(event) => {
							dragging = task.path;
							event.dataTransfer?.setData('text/plain', task.path);
						}}
						ondragend={() => {
							dragging = null;
							over = null;
						}}
					>
						<button
							class={cn(
								'flex w-full flex-col gap-1 rounded-[2px] bg-[#111113] px-3.5 py-3 text-left hover:bg-[#151618]',
								over === column.status && 'bg-[#151618]',
								uiState.focusedPath === task.path && 'shadow-[inset_2px_0_0_#C2C5CB]',
								uiState.selected.has(task.path) && 'bg-[#1E1F23] hover:bg-[#1E1F23]',
								taskState.pending.has(task.path) && 'opacity-60'
							)}
							onclick={() => openPeek(task.path)}
						>
							<span
								class={cn(
									'line-clamp-3 leading-[1.45]',
									task.status === 'Done' ? 'text-[#7E8189]' : 'text-[#E6E7EA]'
								)}
							>
								{task.name}
							</span>
							{#if place || when}
								<span class="text-[13px] text-[#7E8189]">
									{place && when ? `${place},` : place}
									{#if when}
										<span class={cn(when.late && 'font-medium text-[#E6E7EA]')}>
											{place ? when.text[0].toLowerCase() + when.text.slice(1) : when.text}
										</span>
									{/if}
								</span>
							{/if}
						</button>
					</li>
				{:else}
					<li class="grid flex-1 place-items-center text-[13px] text-[#7E8189]">
						{dragging ? 'Drop a task here' : ''}
					</li>
				{/each}
			</ul>
		</section>
	{/each}
</div>
