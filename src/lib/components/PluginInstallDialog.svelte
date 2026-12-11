<script lang="ts">
	import { untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { vaultState } from '$lib/managers/VaultManager.svelte';
	import {
		HABITS_PLUGIN_ID,
		installBlocker,
		pluginManager,
		pluginState,
		type InstallStep
	} from '$lib/plugins/PluginManager.svelte';
	import type { InstallStepId } from '$lib/plugins/types';
	import { isTauri } from '$lib/vault/adapter.tauri';
	import { cn } from '$lib/utils';

	let {
		open = $bindable(false),
		pluginId = HABITS_PLUGIN_ID
	}: {
		open?: boolean;
		pluginId?: string;
	} = $props();

	let dialog = $state<HTMLDivElement>();
	let enableOmarchy = $state(false);

	const plugin = $derived(pluginState.registry.plugins.find((p) => p.id === pluginId));
	const status = $derived(pluginState.statuses[pluginId]);
	const phase = $derived(pluginState.installPhase);
	const running = $derived(phase === 'running');
	const omarchyAvailable = $derived(status?.omarchyAvailable ?? false);
	const blocker = $derived(installBlocker(pluginId));

	$effect(() => {
		if (!open) return;
		untrack(() => {
			pluginManager.resetInstall();
			enableOmarchy = omarchyAvailable;
			dialog?.focus();
		});
	});

	function close() {
		if (running) return;
		open = false;
		pluginManager.resetInstall();
	}

	function install(overwriteVault = false) {
		void pluginManager.install(pluginId, { overwriteVault, enableOmarchy });
	}

	async function openHabits() {
		close();
		await goto(resolve('/habits'));
	}

	function onkeydown(event: KeyboardEvent) {
		if (event.key !== 'Escape') return;
		event.preventDefault();
		close();
	}

	const placeHint = $derived(
		status?.platform === 'linux' || !isTauri() ? '~/.local/bin/habits' : "Lull's app data folder"
	);

	const copy: Record<InstallStepId, string> = {
		download: 'Download the release for this machine',
		verify: 'Check it against SHA256SUMS',
		place: 'Place the habits binary',
		init: 'Point it at this workspace',
		omarchy: 'Add the Omarchy top-bar widget, if you want it'
	};

	function hint(step: InstallStep): string {
		if (step.detail) return step.detail;
		switch (step.id) {
			case 'download':
				return `Latest release of ${plugin?.repo ?? pluginId} from GitHub`;
			case 'verify':
				return 'Stops on any mismatch';
			case 'place':
				return placeHint;
			case 'init': {
				const target = isTauri()
					? (vaultState.adapter?.root ?? '…')
					: (vaultState.adapter?.name ?? '…');
				const args = plugin?.initArgs?.map((arg) => arg.replace('{vault}', target)) ?? [];
				return args.length > 0 ? `${plugin?.binaryName ?? pluginId} ${args.join(' ')}` : target;
			}
			case 'omarchy':
				if (omarchyAvailable) return 'Shows the habit bar in your Omarchy top bar';
				return isTauri() ? 'Omarchy is not installed here' : 'Not available in the browser preview';
		}
	}

	const permissionRows = $derived(
		plugin
			? [
					{ label: 'Reads', items: plugin.permissions.reads },
					{ label: 'Writes', items: plugin.permissions.writes },
					{ label: 'Network', items: plugin.permissions.network },
					{ label: 'System', items: plugin.permissions.system }
				]
			: []
	);
</script>

{#snippet stepIcon(state: InstallStep['status'])}
	<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" class="shrink-0">
		{#if state === 'running'}
			<circle cx="8" cy="8" r="6.4" fill="none" stroke="#3A3C42" stroke-width="1.2" />
			<path
				d="M8 1.6a6.4 6.4 0 0 1 6.4 6.4"
				fill="none"
				stroke="#E6E7EA"
				stroke-width="1.2"
				class="origin-center animate-spin"
			/>
		{:else if state === 'done'}
			<circle cx="8" cy="8" r="7" fill="#C2C5CB" />
			<path
				d="M5 8.2 7 10.2 11 5.8"
				fill="none"
				stroke="#0A0A0B"
				stroke-width="1.5"
				stroke-linecap="round"
				stroke-linejoin="round"
			/>
		{:else if state === 'skipped'}
			<circle cx="8" cy="8" r="6.4" fill="none" stroke="#3A3C42" stroke-width="1.2" />
			<path d="M5.5 8h5" stroke="#7E8189" stroke-width="1.2" stroke-linecap="round" />
		{:else if state === 'error'}
			<circle cx="8" cy="8" r="6.4" fill="none" stroke="#E6E7EA" stroke-width="1.2" />
			<path
				d="M5.8 5.8l4.4 4.4M10.2 5.8l-4.4 4.4"
				stroke="#E6E7EA"
				stroke-width="1.2"
				stroke-linecap="round"
			/>
		{:else}
			<circle cx="8" cy="8" r="6.4" fill="none" stroke="#3A3C42" stroke-width="1.2" />
		{/if}
	</svg>
{/snippet}

{#if open && plugin}
	<div class="fixed inset-0 z-50 flex items-start justify-center bg-black/60 px-4 pt-[10vh]">
		<button class="absolute inset-0 cursor-default" aria-label="Close" tabindex="-1" onclick={close}
		></button>
		<div
			bind:this={dialog}
			class="cut relative flex max-h-[84vh] w-full max-w-[560px] flex-col bg-[#151618] outline-none"
			role="dialog"
			aria-modal="true"
			aria-labelledby="plugin-install-title"
			tabindex="-1"
			{onkeydown}
		>
			<header class="flex flex-col gap-2 px-7 pt-6 pb-2 max-md:px-5.5">
				<h2
					id="plugin-install-title"
					class="text-[24px] leading-[1.2] font-light tracking-[-0.01em] text-[#E6E7EA]"
				>
					Install {plugin.name}
				</h2>
				<p class="text-[#9A9DA4]">
					Lull downloads it from GitHub, checks the checksum, and points it at this workspace.
				</p>
			</header>

			<div class="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-7 pt-4 pb-6 max-md:px-5.5">
				{#if phase === 'conflict' && pluginState.vaultConflict}
					<div class="flex flex-col gap-1.5 rounded-[2px] bg-[#111113] px-5 py-4">
						<p class="font-medium text-[#E6E7EA]">Habits is set up for another workspace</p>
						<p class="truncate text-[13px] text-[#7E8189]" title={pluginState.vaultConflict}>
							{pluginState.vaultConflict}
						</p>
						<p class="text-[#9A9DA4]">
							Switching points habits and its Omarchy widget at {vaultState.adapter?.name} instead. Nothing
							in either workspace changes.
						</p>
					</div>
				{/if}

				<ol class="flex flex-col">
					{#each pluginState.installSteps as step (step.id)}
						<li class="flex min-h-[52px] items-center gap-4">
							{@render stepIcon(step.status)}
							<div class="min-w-0 flex-1">
								<p
									class={cn(
										step.status === 'pending' || step.status === 'skipped'
											? 'text-[#9A9DA4]'
											: 'text-[#E6E7EA]'
									)}
								>
									{copy[step.id]}
								</p>
								<p
									class={cn(
										'truncate text-[13px]',
										step.status === 'error' ? 'text-[#C2C5CB]' : 'text-[#7E8189]'
									)}
									title={hint(step)}
								>
									{hint(step)}
								</p>
							</div>
							{#if step.id === 'omarchy' && omarchyAvailable && phase !== 'done'}
								<button
									role="switch"
									aria-checked={enableOmarchy}
									aria-label="Add the Omarchy top-bar widget"
									disabled={running}
									class={cn(
										'relative h-5 w-9 shrink-0 rounded-full transition-colors disabled:opacity-50',
										enableOmarchy ? 'bg-[#C2C5CB]' : 'bg-[#26272B]'
									)}
									onclick={() => (enableOmarchy = !enableOmarchy)}
								>
									<span
										class={cn(
											'absolute top-[3px] left-[3px] size-[14px] rounded-full transition-transform',
											enableOmarchy ? 'translate-x-4 bg-[#0A0A0B]' : 'bg-[#7E8189]'
										)}
									></span>
								</button>
							{/if}
						</li>
					{/each}
				</ol>

				{#if blocker}
					<p class="rounded-[2px] bg-[#111113] px-5 py-3 text-[#E6E7EA]" role="alert">
						{blocker}
					</p>
				{:else if phase === 'failed' && pluginState.error}
					<p class="rounded-[2px] bg-[#111113] px-5 py-3 text-[#E6E7EA]" role="alert">
						{pluginState.error}
					</p>
				{/if}

				<section class="flex flex-col gap-3">
					<h3 class="text-[13px] text-[#7E8189]">What it may touch</h3>
					<dl class="grid grid-cols-[76px_minmax(0,1fr)] gap-x-4 gap-y-2.5 text-[14px]">
						{#each permissionRows as row (row.label)}
							<dt class="text-[#7E8189]">{row.label}</dt>
							<dd class="flex flex-col text-[#C2C5CB]">
								{#each row.items as item (item)}<span>{item}</span>{/each}
							</dd>
						{/each}
					</dl>
				</section>
			</div>

			<footer
				class="flex flex-wrap items-center gap-2 bg-[#111113] py-3 pr-4.5 pl-7 max-md:pr-3 max-md:pl-5.5"
			>
				<span class="min-w-0 flex-1 text-[13px] text-[#7E8189] max-sm:basis-full">
					Uninstall removes the binary and leaves your notes alone.
				</span>
				{#if phase === 'done'}
					<button class="lull-btn-ghost h-11 px-3.5 max-sm:ml-auto" onclick={openHabits}>
						Open Habits
					</button>
					<button class="lull-btn-primary" onclick={close}>Done</button>
				{:else}
					<button
						class="lull-btn-ghost h-11 px-3.5 max-sm:ml-auto"
						disabled={running}
						onclick={close}
					>
						Cancel
					</button>
					<button
						class="lull-btn-primary"
						disabled={running || !vaultState.adapter || Boolean(blocker)}
						onclick={() => install(phase === 'conflict')}
					>
						{#if running}
							Installing…
						{:else if phase === 'conflict'}
							Switch to this workspace
						{:else if phase === 'failed'}
							Try again
						{:else}
							Install
						{/if}
					</button>
				{/if}
			</footer>
		</div>
	</div>
{/if}
