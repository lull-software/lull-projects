<script lang="ts">
	import { taskState } from '$lib/managers/TaskManager.svelte';
	import {
		keyHint,
		matchCommands,
		paletteCommands,
		type Command
	} from '$lib/stores/commands.svelte';
	import type { PaletteScope } from '$lib/stores/keyboard';
	import { targetPaths, uiState } from '$lib/stores/ui.svelte';
	import { cn } from '$lib/utils';

	let query = $state('');
	let active = $state(0);
	let list = $state<HTMLDivElement>();

	const targets = $derived(uiState.paletteOpen ? targetPaths() : []);
	const targetName = $derived(
		targets.length === 1
			? (taskState.tasks.find((t) => t.path === targets[0])?.name ?? 'Selected task')
			: `${targets.length} selected tasks`
	);
	const results = $derived(
		uiState.paletteOpen ? matchCommands(paletteCommands(), query, uiState.paletteScope) : []
	);

	const SCOPED: Record<PaletteScope, string> = {
		status: 'Set status',
		priority: 'Set priority',
		bucket: 'Move to a bucket'
	};
	const placeholder = $derived(
		uiState.paletteScope ? SCOPED[uiState.paletteScope] : 'Search or run a command'
	);

	$effect(() => {
		void uiState.paletteScope;
		if (uiState.paletteOpen) search('');
	});

	$effect(() => {
		list?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' });
	});

	function search(value: string) {
		query = value;
		active = 0;
	}

	function close() {
		uiState.paletteOpen = false;
	}

	function run(command: Command) {
		close();
		void command.run();
	}

	function onkeydown(event: KeyboardEvent) {
		if (event.key === 'ArrowDown') {
			event.preventDefault();
			active = Math.min(results.length - 1, active + 1);
		} else if (event.key === 'ArrowUp') {
			event.preventDefault();
			active = Math.max(0, active - 1);
		} else if (event.key === 'Enter') {
			event.preventDefault();
			const command = results[active];
			if (command) run(command);
		}
	}
</script>

{#if uiState.paletteOpen}
	<div class="fixed inset-0 z-50 flex justify-center bg-black/60 px-4 pt-[14vh]">
		<button class="absolute inset-0 cursor-default" aria-label="Close" onclick={close}></button>
		<div
			class="relative flex h-fit max-h-[min(560px,72vh)] w-full max-w-[600px] flex-col rounded-[2px] bg-[#151618] shadow-[0_24px_64px_rgba(0,0,0,0.6)]"
			role="dialog"
			aria-modal="true"
			aria-label="Search and commands"
		>
			<div class="flex h-[60px] shrink-0 items-center gap-3.5 px-[22px] text-[#7E8189]">
				<svg
					width="16"
					height="16"
					viewBox="0 0 16 16"
					fill="none"
					stroke="currentColor"
					stroke-width="1.3"
					aria-hidden="true"
					class="shrink-0"><circle cx="7" cy="7" r="4.2" /><path d="M10.2 10.2L13.5 13.5" /></svg
				>
				<input
					value={query}
					oninput={(event) => search(event.currentTarget.value)}
					{@attach (node) => node.focus()}
					{placeholder}
					aria-label={placeholder}
					role="combobox"
					aria-expanded="true"
					aria-controls="palette-results"
					class="min-w-0 flex-1 bg-transparent text-[#E6E7EA] outline-none placeholder:text-[#7E8189]"
					{onkeydown}
				/>
				<span class="text-[13px]">Esc</span>
			</div>
			<div
				bind:this={list}
				id="palette-results"
				class="flex flex-col overflow-y-auto px-2 pb-2.5"
				role="listbox"
			>
				{#each results as command, i (command.id)}
					{#if command.group !== results[i - 1]?.group}
						<span class="shrink-0 truncate px-3.5 pt-2 pb-0.5 text-[13px] text-[#7E8189]">
							{command.group === 'Selected task' ? targetName : command.group}
						</span>
					{/if}
					<button
						role="option"
						aria-selected={i === active}
						data-index={i}
						class={cn(
							'flex h-10 shrink-0 items-center justify-between gap-4 rounded-[2px] px-3.5 text-left',
							i === active ? 'bg-[#1E1F23] text-[#E6E7EA]' : 'text-[#9A9DA4]'
						)}
						onpointermove={() => (active = i)}
						onclick={() => run(command)}
					>
						<span class="min-w-0 truncate">{command.label}</span>
						{#if command.keys?.length}
							<span
								class={cn(
									'shrink-0 text-[13px]',
									i === active ? 'text-[#9A9DA4]' : 'text-[#7E8189]'
								)}
							>
								{keyHint(command.keys)}
							</span>
						{/if}
					</button>
				{:else}
					<p class="px-3.5 py-4 text-[#7E8189]">Nothing matches.</p>
				{/each}
			</div>
		</div>
	</div>
{/if}
