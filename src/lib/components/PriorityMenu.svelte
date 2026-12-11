<script lang="ts">
	import { TASK_PRIORITIES, type TaskPriority } from '$lib/models/Task';
	import Menu from './Menu.svelte';
	import PriorityIcon from './PriorityIcon.svelte';

	let {
		anchor,
		value,
		onchange,
		onclose
	}: {
		anchor: HTMLElement;
		value: TaskPriority | null;
		onchange: (priority: TaskPriority) => void;
		onclose: () => void;
	} = $props();
</script>

<Menu
	{anchor}
	{onclose}
	width={180}
	options={TASK_PRIORITIES.map((p) => ({ id: p, label: p, checked: p === value }))}
	onselect={(id) => onchange(id as TaskPriority)}
>
	{#snippet leading(option)}
		<PriorityIcon priority={option.id as TaskPriority} />
	{/snippet}
</Menu>
