<script lang="ts">
	import { projectTypeState } from '$lib/managers/ProjectTypeManager.svelte';
	import { vaultManager, vaultState } from '$lib/managers/VaultManager.svelte';
	import { NAV_PAGES } from '$lib/stores/commands.svelte';
	import { LULL_CONFIG_PATH, readLullConfig, type LullProjectsConfig } from '$lib/vault/settings';
	import { vaultLabel } from '$lib/stores/recentVaults';
	import { cn } from '$lib/utils';

	let { open, onClose }: { open: boolean; onClose: () => void } = $props();

	let config = $state<LullProjectsConfig | null>(null);
	let configured = $state(false);

	$effect(() => {
		const adapter = vaultState.adapter;
		if (!open || !adapter) return;
		let stale = false;
		void Promise.all([readLullConfig(adapter), adapter.exists(LULL_CONFIG_PATH)]).then(
			([read, exists]) => {
				if (stale) return;
				config = read;
				configured = exists;
			}
		);
		return () => {
			stale = true;
		};
	});

	const folders = $derived(
		config
			? [
					{ label: 'Tasks', path: config.folders.tasks },
					{ label: 'Projects', path: config.folders.projects },
					{ label: 'Goals', path: config.folders.goals },
					{ label: 'Buckets', path: config.folders.buckets },
					{ label: 'Inbox', path: config.folders.inbox }
				]
			: []
	);

	const shortcuts: { label: string; keys: readonly string[] }[] = [
		{ label: 'New task', keys: ['C'] },
		{ label: 'Set status', keys: ['S'] },
		{ label: 'Set priority', keys: ['P'] },
		{ label: 'Move to bucket', keys: ['B'] },
		{ label: 'Do today', keys: ['D'] },
		{ label: 'Open in Obsidian', keys: ['O'] },
		{ label: 'Select task', keys: ['X'] },
		{ label: 'Next or previous task', keys: ['J', 'K'] },
		{ label: 'Peek task', keys: ['Space'] },
		{ label: 'Command palette', keys: ['Ctrl K'] },
		{ label: 'Close or clear', keys: ['Esc'] },
		...NAV_PAGES.filter((p) => p.keys.length > 0).map((p) => ({
			label: `Go to ${p.label}`,
			keys: p.keys
		}))
	];

	const workspaceKind = $derived(
		vaultState.isSample
			? 'Sample workspace held in browser memory. Nothing is written to disk.'
			: vaultState.workspace && vaultState.workspace !== vaultState.adapter?.root
				? `The workspace ${vaultLabel(vaultState.workspace)} keeps tasks and projects in this Obsidian vault. Change it in Lull, in Settings under Where things go.`
				: vaultState.hasObsidian
					? 'Obsidian vault. Lull reads some Obsidian settings and writes none of them.'
					: 'Standalone workspace. Open it in Obsidian later and both apps share the same notes.'
	);

	const heading = 'text-[13px] text-[#7E8189]';
	const card = 'rounded-[2px] bg-[#111113]';
</script>

{#if open}
	<div
		class="fixed inset-0 z-50 flex justify-center bg-black/60 px-4 pt-[8vh] pb-4"
		role="dialog"
		aria-modal="true"
		aria-labelledby="settings-title"
	>
		<button class="absolute inset-0 cursor-default" aria-label="Close" onclick={onClose}></button>
		<div class="cut relative flex max-h-full w-full max-w-[680px] flex-col self-start bg-[#151618]">
			<header class="flex items-center gap-2 pt-6 pr-4.5 pb-4 pl-7 max-md:pl-5.5">
				<h2
					id="settings-title"
					class="flex-1 text-[24px] leading-[1.2] font-light tracking-[-0.01em] text-[#E6E7EA]"
				>
					Settings
				</h2>
				<button class="lull-btn-ghost h-11 px-3.5" onclick={onClose}>Close</button>
			</header>

			<div
				class="flex min-h-0 flex-1 flex-col gap-8 overflow-y-auto px-7 pb-7 max-md:px-5.5 max-md:pb-5.5"
			>
				<section class="flex flex-col gap-2.5" aria-labelledby="settings-workspace">
					<h3 id="settings-workspace" class={heading}>Workspace</h3>
					<div class={cn(card, 'flex flex-col gap-1 px-5 py-4')}>
						<p class="text-[#E6E7EA]">
							{vaultState.isSample
								? 'Sample workspace'
								: (vaultState.adapter?.name ?? 'No workspace')}
						</p>
						{#if !vaultState.isSample && vaultState.adapter}
							<p class="truncate text-[13px] text-[#7E8189]" title={vaultState.adapter.root}>
								{vaultState.adapter.root}
							</p>
						{/if}
						<p class="text-[13.5px] text-[#9A9DA4]">{workspaceKind}</p>
					</div>
				</section>

				<section class="flex flex-col gap-2.5" aria-labelledby="settings-folders">
					<h3 id="settings-folders" class={heading}>Folders</h3>
					<dl class={cn(card, 'flex flex-col px-5 py-2')}>
						{#each folders as folder (folder.label)}
							<div class="flex min-h-10 items-center gap-4">
								<dt class="w-24 shrink-0 text-[#9A9DA4]">{folder.label}</dt>
								<dd class="min-w-0 truncate text-[#C2C5CB]">{folder.path}</dd>
							</div>
						{/each}
					</dl>
					<p class="text-[13px] text-[#7E8189]">
						{#if configured}
							Read from {LULL_CONFIG_PATH} in the workspace.
						{:else}
							Lull's defaults. Add {LULL_CONFIG_PATH} to the workspace to change them.
						{/if}
					</p>
				</section>

				<section class="flex flex-col gap-2.5" aria-labelledby="settings-types">
					<h3 id="settings-types" class={heading}>Project types</h3>
					<p class="text-[13.5px]">
						Each type is a template note with categories set to Projects. Lull reads the templates
						and never writes them.
					</p>
					<ul class="flex flex-col gap-2">
						{#each projectTypeState.types as type (type.template)}
							<li class={cn(card, 'flex flex-col gap-2 px-5 py-4')}>
								<div class="flex items-center gap-2">
									<p class="flex-1 text-[#E6E7EA]">{type.name || 'Default'}</p>
									{#if type.template && vaultState.hasObsidian}
										<button
											class="lull-btn-ghost -my-2 -mr-2.5 h-11 px-2.5 text-[13.5px]"
											onclick={() => vaultManager.openInObsidian(type.template)}
										>
											Open template
										</button>
									{/if}
								</div>
								<dl class="grid grid-cols-[110px_minmax(0,1fr)] gap-x-4 gap-y-0.5 text-[13.5px]">
									<dt class="text-[#7E8189]">Template</dt>
									<dd class="truncate text-[#9A9DA4]">{type.template || 'None'}</dd>
									<dt class="text-[#7E8189]">New notes in</dt>
									<dd class="truncate text-[#9A9DA4]">
										{type.folders.map((f) => f || 'Workspace root').join(', ') ||
											'No folder mapped'}
									</dd>
								</dl>
								<ol
									class="flex flex-wrap items-center gap-x-2 gap-y-1 pt-1 text-[13px]"
									aria-label="{type.name || 'Default'} stages"
								>
									{#each type.statuses as stage, i (stage)}
										<li class="flex items-center gap-2">
											{#if i > 0}<span class="h-px w-3 bg-[#3A3C42]" aria-hidden="true"></span>{/if}
											<span
												class={type.terminal.includes(stage) ? 'text-[#E6E7EA]' : 'text-[#9A9DA4]'}
												>{stage}</span
											>
										</li>
									{/each}
								</ol>
							</li>
						{:else}
							<li class="text-[13.5px] text-[#7E8189]">
								{projectTypeState.isLoading ? 'Reading templates…' : 'No project templates found.'}
							</li>
						{/each}
					</ul>
				</section>

				<section class="flex flex-col gap-2.5" aria-labelledby="settings-keys">
					<h3 id="settings-keys" class={heading}>Keyboard shortcuts</h3>
					<dl class={cn(card, 'grid grid-cols-2 gap-x-8 px-5 py-2 max-sm:grid-cols-1')}>
						{#each shortcuts as shortcut (shortcut.label)}
							<div class="flex min-h-10 items-center gap-3">
								<dt class="min-w-0 flex-1 truncate text-[14px] text-[#C2C5CB]">{shortcut.label}</dt>
								<dd class="shrink-0 text-[13px] text-[#7E8189]">{shortcut.keys.join(' ')}</dd>
							</div>
						{/each}
					</dl>
				</section>

				<section class="flex flex-col gap-2.5" aria-labelledby="settings-format">
					<h3 id="settings-format" class={heading}>Workspace format</h3>
					<p class="text-[13.5px]">
						Every task, project, goal, and bucket is a plain markdown note, and every edit changes
						one frontmatter line. Other apps can share the workspace by following
						docs/notes-format.md in the lull-projects repository.
					</p>
				</section>
			</div>
		</div>
	</div>
{/if}
