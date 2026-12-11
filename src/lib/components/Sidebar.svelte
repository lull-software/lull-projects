<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { auditState } from '$lib/managers/AuditManager.svelte';
	import { bucketState } from '$lib/managers/BucketManager.svelte';
	import { taskState } from '$lib/managers/TaskManager.svelte';
	import { vaultManager, vaultState } from '$lib/managers/VaultManager.svelte';
	import { NAV_PAGES, refreshVaultData } from '$lib/stores/commands.svelte';
	import { activeTasks, inboxTasks, todayTasks, todayYMD } from '$lib/stores/taskFilters';
	import { MOD_KEY, openPalette, toggleBucket, uiState } from '$lib/stores/ui.svelte';
	import { isTauri } from '$lib/vault/adapter.tauri';
	import { cn } from '$lib/utils';
	import LullMark from './LullMark.svelte';
	import Menu, { type MenuOption } from './Menu.svelte';

	let workspaceButton = $state<HTMLButtonElement>();
	let workspaceMenuOpen = $state(false);

	const counts = $derived.by((): Record<string, number> => {
		const tasks = taskState.tasks;
		const bucket = uiState.activeBucket;
		return {
			'/inbox': inboxTasks(tasks, bucket).length,
			'/today': todayTasks(tasks, todayYMD(), bucket).filter((t) => t.status !== 'Done').length,
			'/tasks': activeTasks(tasks, bucket).length
		};
	});

	const attention = $derived(new Set(auditState.findings.map((f) => f.path)).size);

	const workspaceMenu = $derived<MenuOption[]>([
		{ id: 'switch', label: 'Switch workspace' },
		{ id: 'create', label: 'Create a Lull folder' },
		{ id: 'reload', label: 'Reload workspace' },
		{ id: 'settings', label: 'Settings' },
		...(isTauri() ? [{ id: 'folder', label: 'Open folder' }] : []),
		...(vaultState.hasObsidian ? [{ id: 'obsidian', label: 'Open in Obsidian' }] : [])
	]);

	function onWorkspaceMenu(id: string) {
		uiState.sidebarOpen = false;
		if (id === 'switch') uiState.pickerOpen = true;
		else if (id === 'create') void vaultManager.createWorkspace();
		else if (id === 'reload') void refreshVaultData();
		else if (id === 'settings') uiState.settingsOpen = true;
		else if (id === 'folder') void vaultManager.openFolder();
		else if (id === 'obsidian') void openWorkspaceInObsidian();
	}

	async function openWorkspaceInObsidian() {
		if (!vaultState.adapter) return;
		const uri = `obsidian://open?vault=${encodeURIComponent(vaultState.adapter.name)}`;
		if (isTauri()) {
			const { openUrl } = await import('@tauri-apps/plugin-opener');
			await openUrl(uri);
		} else {
			window.open(uri, '_blank');
		}
	}

	function isActive(path: string) {
		return page.url.pathname === path || page.url.pathname.startsWith(`${path}/`);
	}

	const row = 'flex min-h-11 items-center justify-between gap-3 text-left';
</script>

<nav
	aria-label="Main"
	class="flex h-full w-[240px] flex-col gap-7 overflow-y-auto bg-[#0A0A0B] px-7 pt-9 pb-6"
>
	<a href={resolve('/today')} class="flex items-center gap-3.5 text-[#E6E7EA]">
		<LullMark width={26} height={22} class="text-[#E6E7EA]" />
		<span class="text-[17px] font-light tracking-[0.34em]">lull</span>
	</a>

	<button
		class="-mx-3.5 flex h-11 items-center gap-2.5 rounded-[2px] bg-[#111113] px-3.5 text-left text-[14px] text-[#7E8189] hover:bg-[#151618] hover:text-[#E6E7EA]"
		onclick={() => {
			uiState.sidebarOpen = false;
			openPalette();
		}}
	>
		<svg
			width="16"
			height="16"
			viewBox="0 0 16 16"
			fill="none"
			stroke="currentColor"
			stroke-width="1.3"
			aria-hidden="true"><circle cx="7" cy="7" r="4.2" /><path d="M10.2 10.2L13.5 13.5" /></svg
		>
		<span class="flex-1">Search</span>
		<span class="text-[13px]">{MOD_KEY} K</span>
	</button>

	<div class="flex flex-col">
		{#each NAV_PAGES as { label, path } (path)}
			{@const active = isActive(path)}
			<a
				href={resolve(path)}
				aria-current={active ? 'page' : undefined}
				class={cn(
					row,
					active ? 'font-medium text-[#E6E7EA]' : 'text-[#9A9DA4] hover:text-[#E6E7EA]'
				)}
			>
				{label}
				{#if counts[path]}
					<span class={cn('font-normal', active ? 'text-[#9A9DA4]' : 'text-[#7E8189]')}>
						{counts[path]}
					</span>
				{/if}
			</a>
		{/each}
	</div>

	<div class="flex flex-col">
		<h2 class="pb-1 text-[12.5px] text-[#7E8189]">Buckets</h2>
		{#each bucketState.buckets as bucket (bucket.path)}
			{@const active = uiState.activeBucket === bucket.name}
			<button
				class={cn(
					row,
					active ? 'font-medium text-[#E6E7EA]' : 'text-[#9A9DA4] hover:text-[#E6E7EA]'
				)}
				aria-pressed={active}
				title={active ? 'Show every bucket' : `Only show ${bucket.name}`}
				onclick={() => toggleBucket(bucket.name)}
			>
				<span class="truncate">{bucket.name}</span>
				{#if active}
					<span class="size-1.5 shrink-0 rounded-full bg-[#C2C5CB]" aria-hidden="true"></span>
				{/if}
			</button>
		{:else}
			<p class="py-2 text-[13px] text-[#7E8189]">Tag a note #buckets to add one.</p>
		{/each}
	</div>

	<div class="mt-auto flex flex-col">
		<button
			bind:this={workspaceButton}
			class="lull-btn-ghost -mx-3.5 flex min-h-11 items-center justify-between gap-2.5 px-3.5 text-left text-[14px]"
			aria-haspopup="menu"
			aria-expanded={workspaceMenuOpen}
			aria-label="{vaultState.adapter?.name ?? 'No workspace'}. Switch workspace or open settings"
			onclick={() => (workspaceMenuOpen = !workspaceMenuOpen)}
		>
			<span class="min-w-0 truncate">
				{vaultState.adapter?.name ?? 'No workspace'}{#if vaultState.isSample}<span
						class="text-[#7E8189]">, sample</span
					>{/if}
			</span>
			<svg
				width="16"
				height="16"
				viewBox="0 0 16 16"
				fill="none"
				stroke="currentColor"
				stroke-width="1.3"
				aria-hidden="true"
				class="shrink-0"><path d="M5 6.5L8 3.5l3 3M5 9.5l3 3 3-3" /></svg
			>
		</button>
		{#if workspaceMenuOpen && workspaceButton}
			<Menu
				anchor={workspaceButton}
				width={240}
				options={workspaceMenu}
				onselect={onWorkspaceMenu}
				onclose={() => (workspaceMenuOpen = false)}
			/>
		{/if}
		<button
			class="flex min-h-9 items-center gap-2.5 text-left text-[13px] text-[#7E8189] hover:text-[#E6E7EA]"
			onclick={() => {
				uiState.sidebarOpen = false;
				uiState.healthOpen = true;
			}}
		>
			<span
				class={cn(
					'size-1.5 shrink-0 rounded-full',
					auditState.ranAt === null ? 'bg-[#3A3C42]' : 'bg-[#C2C5CB]'
				)}
				aria-hidden="true"
			></span>
			{#if auditState.ranAt === null}
				Checking your notes
			{:else if attention}
				{attention} {attention === 1 ? 'note needs' : 'notes need'} attention
			{:else}
				Every note is in order
			{/if}
		</button>
	</div>
</nav>
