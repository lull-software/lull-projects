<script lang="ts">
	import '../app.css';
	import { untrack } from 'svelte';
	import { afterNavigate } from '$app/navigation';
	import CommandPalette from '$lib/components/CommandPalette.svelte';
	import MobileNav from '$lib/components/MobileNav.svelte';
	import PeekPanel from '$lib/components/PeekPanel.svelte';
	import SettingsModal from '$lib/components/SettingsModal.svelte';
	import Sidebar from '$lib/components/Sidebar.svelte';
	import TaskCreateModal from '$lib/components/TaskCreateModal.svelte';
	import DatabaseHealthSheet from '$lib/components/DatabaseHealthSheet.svelte';
	import DatabaseSetup from '$lib/components/DatabaseSetup.svelte';
	import WindowClose from '$lib/components/WindowClose.svelte';
	import { taskState } from '$lib/managers/TaskManager.svelte';
	import { databaseManager, databaseState } from '$lib/managers/DatabaseManager.svelte';
	import { loadDatabaseData, refreshDatabaseData, runKeyAction } from '$lib/stores/commands.svelte';
	import { IDLE, isTypingTarget, resolveKey, type KeyState } from '$lib/stores/keyboard';
	import { openPalette, overlayOpen, uiState } from '$lib/stores/ui.svelte';
	import { cn } from '$lib/utils';
	import { isTauri } from '$lib/database/adapter.tauri';

	let { children } = $props();

	if (!new URLSearchParams(location.search).has('picker')) void databaseManager.restore();

	const showSetup = $derived(databaseState.status !== 'ready');

	$effect(() => {
		const adapter = databaseState.adapter;
		if (!adapter || databaseState.status !== 'ready') return;

		let disposed = false;
		let unwatch: (() => void) | null = null;
		let timer: ReturnType<typeof setTimeout> | undefined;

		untrack(() => {
			void loadDatabaseData();
		});

		adapter
			.watch(() => {
				clearTimeout(timer);
				timer = setTimeout(() => void refreshDatabaseData(), 400);
			})
			.then((stop) => (disposed ? stop() : (unwatch = stop)))
			.catch(() => {});

		return () => {
			disposed = true;
			clearTimeout(timer);
			unwatch?.();
		};
	});

	afterNavigate(() => {
		uiState.sidebarOpen = false;
		uiState.rowOrder = [];
		uiState.focusedPath = null;
	});

	let keys: KeyState = IDLE;

	function onkeydown(event: KeyboardEvent) {
		if (event.defaultPrevented) return;
		if (showSetup) return;
		const target = event.target as HTMLElement | null;
		if ((event.key === ' ' || event.key === 'Enter') && target?.closest('button, a')) return;

		const next = resolveKey(keys, {
			key: event.key,
			meta: event.metaKey,
			ctrl: event.ctrlKey,
			alt: event.altKey,
			typing: isTypingTarget(target),
			overlay: overlayOpen(),
			now: event.timeStamp
		});
		keys = next.state;
		if (!next.action) return;
		event.preventDefault();
		runKeyAction(next.action);
	}
</script>

<svelte:window {onkeydown} />

{#if showSetup}
	<DatabaseSetup />
{:else}
	<div class="flex h-screen flex-col overflow-hidden bg-[#0A0A0B]">
		{#if isTauri()}
			<div data-tauri-drag-region class="flex h-8 shrink-0 items-center justify-end px-1">
				<WindowClose />
			</div>
		{/if}
		<div class="flex min-h-0 flex-1">
			<div
				class={cn(
					'h-full shrink-0 max-md:fixed max-md:inset-y-0 max-md:left-0 max-md:z-50 max-md:transition-transform max-md:duration-200',
					!uiState.sidebarOpen && 'max-md:-translate-x-full'
				)}
			>
				<Sidebar />
			</div>
			{#if uiState.sidebarOpen}
				<button
					class="fixed inset-0 z-40 bg-black/60 md:hidden"
					aria-label="Close menu"
					onclick={() => (uiState.sidebarOpen = false)}
				></button>
			{/if}
			<div class="flex min-w-0 flex-1 flex-col">
				<main class="relative min-h-0 flex-1 overflow-y-auto">
					<div class="absolute top-1 right-2 flex text-[#7E8189] md:hidden">
						<button
							class="grid size-11 place-items-center rounded-[2px] hover:text-[#E6E7EA]"
							aria-label="Search"
							onclick={() => openPalette()}
						>
							<svg
								width="18"
								height="18"
								viewBox="0 0 16 16"
								fill="none"
								stroke="currentColor"
								stroke-width="1.3"
								aria-hidden="true"
								><circle cx="7" cy="7" r="4.2" /><path d="M10.2 10.2L13.5 13.5" /></svg
							>
						</button>
						<button
							class="grid size-11 place-items-center rounded-[2px] hover:text-[#E6E7EA]"
							aria-label="Open menu"
							onclick={() => (uiState.sidebarOpen = true)}
						>
							<svg
								width="18"
								height="18"
								viewBox="0 0 16 16"
								fill="none"
								stroke="currentColor"
								stroke-width="1.3"
								aria-hidden="true"><path d="M2.5 5h11M2.5 8h11M2.5 11h11" /></svg
							>
						</button>
					</div>
					{@render children()}
				</main>
				<MobileNav />
			</div>
			<PeekPanel />
		</div>
	</div>

	<CommandPalette />
	<TaskCreateModal />
	<DatabaseHealthSheet />
	<SettingsModal open={uiState.settingsOpen} onClose={() => (uiState.settingsOpen = false)} />

	{#if taskState.error}
		<div
			class="fixed bottom-6 left-1/2 z-[70] flex w-max max-w-[min(520px,calc(100vw-32px))] -translate-x-1/2 items-center gap-3 rounded-[2px] bg-[#151618] py-1.5 pr-1.5 pl-5 shadow-[0_18px_48px_rgba(0,0,0,0.55)] max-md:bottom-[132px]"
			role="alert"
		>
			<p class="py-2 text-[14px] text-[#E6E7EA]">{taskState.error}</p>
			<button
				class="lull-btn-ghost h-11 shrink-0 px-3.5 text-[14px]"
				onclick={() => (taskState.error = null)}
			>
				Dismiss
			</button>
		</div>
	{/if}
{/if}

<style>
	:global(:focus-visible) {
		outline: 2px solid #c2c5cb;
		outline-offset: 2px;
	}
	:global(input:focus-visible) {
		outline: none;
	}
</style>
