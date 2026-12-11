<script lang="ts">
	import { TASK_STATUSES, type TaskStatus } from '$lib/models/Task';
	import { statusLabel } from '$lib/stores/ui.svelte';
	import Menu from './Menu.svelte';
	import StatusIcon from './StatusIcon.svelte';

	let {
		anchor,
		value,
		onchange,
		onclose
	}: {
		anchor: HTMLElement;
		value: TaskStatus | null;
		onchange: (status: TaskStatus) => void;
		onclose: () => void;
	} = $props();
</script>

<Menu
	{anchor}
	{onclose}
	width={200}
	options={TASK_STATUSES.map((s) => ({ id: s, label: statusLabel(s), checked: s === value }))}
	onselect={(id) => onchange(id as TaskStatus)}
>
	{#snippet leading(option)}
		<StatusIcon status={option.id as TaskStatus} />
	{/snippet}
</Menu>
