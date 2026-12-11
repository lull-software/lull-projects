<script lang="ts">
	import { bucketState } from '$lib/managers/BucketManager.svelte';
	import { projectState } from '$lib/managers/ProjectManager.svelte';
	import { sameParent, type Parent } from '$lib/models/Parent';
	import Menu, { type MenuOption } from './Menu.svelte';

	let {
		anchor,
		value,
		onchange,
		onclose
	}: {
		anchor: HTMLElement;
		value: Parent | null;
		onchange: (parent: Parent | null) => void;
		onclose: () => void;
	} = $props();

	const choices = $derived.by((): Record<string, Parent | null> => {
		const byId: Record<string, Parent | null> = { none: null };
		for (const bucket of bucketState.buckets) {
			byId[`bucket:${bucket.path}`] = { kind: 'bucket', name: bucket.name };
		}
		for (const project of [...projectState.projects].sort((a, b) => a.name.localeCompare(b.name))) {
			const bucket = project.parent?.kind === 'bucket' ? project.parent.name : null;
			byId[`project:${project.path}`] = { kind: 'project', name: project.name, bucket };
		}
		return byId;
	});

	const options = $derived(
		Object.entries(choices).map(([id, parent]): MenuOption => ({
			id,
			label: parent?.name ?? 'No bucket',
			group: parent === null ? undefined : parent.kind === 'bucket' ? 'Buckets' : 'Projects',
			checked: sameParent(parent, value)
		}))
	);
</script>

<Menu
	{anchor}
	{onclose}
	{options}
	searchable
	placeholder="Move to a bucket or project"
	width={260}
	onselect={(id) => onchange(choices[id] ?? null)}
/>
