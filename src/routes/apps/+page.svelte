<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import type { Pathname } from '$app/types';
	import PluginInstallDialog from '$lib/components/PluginInstallDialog.svelte';
	import TopBar from '$lib/components/TopBar.svelte';
	import { APP_MODULES, catalogByCategory } from '$lib/apps/registry';
	import { installBlocker, pluginManager, pluginState } from '$lib/plugins/PluginManager.svelte';
	import type { PluginCategory, PluginManifest } from '$lib/plugins/types';

	let installFor = $state<string | null>(null);
	let installOpen = $state(false);
	let uninstallFor = $state<PluginManifest | null>(null);
	let removeOmarchy = $state(true);

	onMount(() => void pluginManager.ensureLoaded());

	const CATEGORY_LABEL: Record<PluginCategory, string> = {
		productivity: 'Productivity',
		assistant: 'Assistant',
		devices: 'Devices & setup'
	};

	const sections = $derived(
		catalogByCategory(pluginState.registry.plugins)
			.map(({ category, available, comingSoon }) => ({
				category,
				entries: [...available, ...comingSoon]
			}))
			.filter((section) => section.entries.length > 0)
	);

	const routeFor = (id: string) =>
		APP_MODULES.find((m) => m.id === id)?.route as Pathname | undefined;

	function permissionRows(plugin: PluginManifest) {
		return [
			{ label: 'Reads', items: plugin.permissions.reads },
			{ label: 'Writes', items: plugin.permissions.writes },
			{ label: 'Network', items: plugin.permissions.network },
			{ label: 'System', items: plugin.permissions.system }
		];
	}

	function openInstall(id: string) {
		installFor = id;
		installOpen = true;
	}

	async function confirmUninstall() {
		if (!uninstallFor) return;
		const status = pluginState.statuses[uninstallFor.id];
		const removed = await pluginManager.uninstall(uninstallFor.id, {
			removeOmarchy: removeOmarchy && (status?.omarchyPluginInstalled ?? false)
		});
		if (removed) uninstallFor = null;
	}

	function onUninstallKey(event: KeyboardEvent) {
		event.stopPropagation();
		if (event.key === 'Escape' && pluginState.installingId === null) uninstallFor = null;
	}
</script>

<svelte:head><title>Apps · Lull</title></svelte:head>

<div
	class="mx-auto flex w-full max-w-[760px] flex-col gap-10 px-10 pt-[52px] pb-10 max-md:gap-7 max-md:px-6 max-md:pt-12 max-md:pb-6"
>
	<TopBar
		title="Apps"
		subtitle="Install local productivity apps and set up devices on your workspace."
	/>

	{#if pluginState.error && !installOpen && !uninstallFor}
		<p class="rounded-[2px] bg-[#111113] px-5 py-3 text-[#E6E7EA]" role="alert">
			{pluginState.error}
		</p>
	{/if}

	{#each sections as section (section.category)}
		<section aria-labelledby="apps-{section.category}" class="flex flex-col gap-4">
			<h2 id="apps-{section.category}" class="text-[13px] text-[#7E8189]">
				{CATEGORY_LABEL[section.category]}
			</h2>
			<div class="flex flex-col gap-5">
				{#each section.entries as plugin (plugin.id)}
					{@const status = pluginState.statuses[plugin.id]}
					{@const installed = status?.installed ?? false}
					{@const busy = pluginState.installingId === plugin.id}
					{@const blocker = installBlocker(plugin.id)}
					{@const route = routeFor(plugin.id)}
					<article
						class="cut flex flex-col gap-4 bg-[#111113] p-7 max-md:px-5.5 max-md:py-6"
						aria-labelledby="app-{plugin.id}"
					>
						<header class="flex items-start gap-4">
							<div class="min-w-0 flex-1">
								<h3
									id="app-{plugin.id}"
									class="text-[18px] leading-[1.4] font-medium text-[#E6E7EA]"
								>
									{plugin.name}
								</h3>
								<p class="truncate text-[13px] text-[#7E8189]">{plugin.repo}</p>
							</div>
							<span class="shrink-0 pt-1 text-[13px] whitespace-nowrap">
								{#if plugin.availability === 'coming-soon'}
									<span class="text-[#7E8189]">Planned</span>
								{:else if installed}
									<span class="text-[#E6E7EA]">
										Installed{status?.version ? ` · v${status.version}` : ''}
									</span>
								{:else}
									<span class="text-[#9A9DA4]">Not installed</span>
								{/if}
							</span>
						</header>

						<p class="text-[#9A9DA4]">{plugin.summary}</p>

						<ul class="flex flex-col gap-1" aria-label="What it adds">
							{#each plugin.adds as line (line)}
								<li class="flex items-baseline gap-3 text-[#C2C5CB]">
									<span class="h-px w-2.5 shrink-0 translate-y-[-4px] bg-[#3A3C42]"></span>
									{line}
								</li>
							{/each}
						</ul>

						<details class="group">
							<summary
								class="-mx-2 flex min-h-[44px] w-fit cursor-pointer list-none items-center gap-2 rounded-[2px] px-2 text-[14px] text-[#9A9DA4] select-none hover:bg-[#1B1C1F] hover:text-[#E6E7EA] [&::-webkit-details-marker]:hidden"
							>
								<svg
									width="16"
									height="16"
									viewBox="0 0 16 16"
									fill="none"
									stroke="currentColor"
									stroke-width="1.3"
									aria-hidden="true"
									class="transition-transform group-open:rotate-90"
								>
									<path d="M6 3.5l4.5 4.5L6 12.5" />
								</svg>
								Permissions
							</summary>
							<dl
								class="grid grid-cols-[76px_minmax(0,1fr)] gap-x-4 gap-y-2.5 pt-2 pb-1 text-[14px]"
							>
								{#each permissionRows(plugin) as row (row.label)}
									<dt class="text-[#7E8189]">{row.label}</dt>
									<dd class="flex flex-col text-[#C2C5CB]">
										{#each row.items as item (item)}<span>{item}</span>{/each}
									</dd>
								{/each}
							</dl>
						</details>

						<footer class="flex flex-wrap items-center gap-2">
							{#if plugin.availability === 'coming-soon'}
								<p class="text-[13.5px] text-[#7E8189]">
									Not available to install yet. Uses the same verified registry.
								</p>
							{:else if installed}
								{#if route}
									<a href={resolve(route)} class="lull-btn-surface">Open</a>
								{/if}
								<button
									class="lull-btn-ghost h-11 px-3.5"
									disabled={busy || Boolean(blocker)}
									onclick={() => openInstall(plugin.id)}
								>
									Update
								</button>
								<button
									class="lull-btn-ghost ml-auto h-11 px-3.5"
									disabled={busy}
									onclick={() => {
										removeOmarchy = true;
										uninstallFor = plugin;
									}}
								>
									Uninstall
								</button>
								{#if blocker}
									<p class="basis-full pt-1 text-[13.5px] text-[#7E8189]">{blocker}</p>
								{/if}
							{:else if blocker}
								<button class="lull-btn-surface opacity-50" disabled>Install</button>
								<p class="min-w-0 flex-1 text-[13.5px] text-[#7E8189]">{blocker}</p>
							{:else}
								<button
									class="lull-btn-primary"
									disabled={busy || (pluginState.isLoading && !status)}
									onclick={() => openInstall(plugin.id)}
								>
									Install
								</button>
							{/if}
						</footer>
					</article>
				{/each}
			</div>
		</section>
	{/each}
</div>

{#if installFor}
	<PluginInstallDialog bind:open={installOpen} pluginId={installFor} />
{/if}

{#if uninstallFor}
	{@const status = pluginState.statuses[uninstallFor.id]}
	{@const busy = pluginState.installingId === uninstallFor.id}
	<div class="fixed inset-0 z-50 flex items-start justify-center bg-black/60 px-4 pt-[18vh]">
		<button
			class="absolute inset-0 cursor-default"
			aria-label="Close"
			tabindex="-1"
			onclick={() => !busy && (uninstallFor = null)}
		></button>
		<div
			class="cut relative flex w-full max-w-[460px] flex-col bg-[#151618] outline-none"
			role="alertdialog"
			aria-modal="true"
			aria-labelledby="uninstall-title"
			aria-describedby="uninstall-body"
			tabindex="-1"
			onkeydown={onUninstallKey}
			{@attach (node) => node.focus()}
		>
			<div class="flex flex-col gap-3 px-7 pt-6 pb-6">
				<h2
					id="uninstall-title"
					class="text-[22px] leading-[1.2] font-light tracking-[-0.01em] text-[#E6E7EA]"
				>
					Uninstall {uninstallFor.name}?
				</h2>
				<p id="uninstall-body" class="text-[#9A9DA4]">
					This removes the {uninstallFor.binaryName ?? uninstallFor.id} binary{status?.binaryPath
						? ` at ${status.binaryPath}`
						: ''}. Your workspace and daily notes will not be touched.
				</p>
				{#if status?.omarchyPluginInstalled}
					<label class="flex min-h-[44px] cursor-pointer items-center gap-3 text-[#C2C5CB]">
						<input type="checkbox" class="lull-check" bind:checked={removeOmarchy} />
						Remove the Omarchy bar widget too
					</label>
				{/if}
				{#if pluginState.error}
					<p class="text-[#E6E7EA]" role="alert">{pluginState.error}</p>
				{/if}
			</div>
			<div class="flex items-center justify-end gap-2 bg-[#111113] py-3 pr-4.5 pl-7">
				<button
					class="lull-btn-ghost h-11 px-3.5"
					disabled={busy}
					onclick={() => (uninstallFor = null)}
				>
					Cancel
				</button>
				<button class="lull-btn-primary" disabled={busy} onclick={confirmUninstall}>
					{busy ? 'Uninstalling…' : 'Uninstall'}
				</button>
			</div>
		</div>
	</div>
{/if}
