<script lang="ts">
	import { onMount } from 'svelte';
	import { vaultManager, vaultState } from '$lib/managers/VaultManager.svelte';
	import { recentVaults, vaultLabel } from '$lib/stores/recentVaults';
	import { uiState } from '$lib/stores/ui.svelte';
	import { isTauri } from '$lib/vault/adapter.tauri';
	import LullMark from './LullMark.svelte';
	import WindowClose from './WindowClose.svelte';

	const desktop = isTauri();
	const recents = desktop ? recentVaults() : [];
	let dir = $state<string | null>(null);
	let found = $state<string[]>([]);
	let name = $state('');
	let nameError = $state<string | null>(null);
	const known = $derived([...recents, ...found.filter((path) => !recents.includes(path))]);
	const opening = $derived(vaultState.status === 'opening');
	const canGoBack = $derived(vaultState.status === 'ready' && vaultState.adapter !== null);

	onMount(async () => {
		const workspaces = await vaultManager.workspaces().catch(() => null);
		dir = workspaces?.dir ?? null;
		found = workspaces?.found ?? [];
	});

	function startNaming() {
		name = '';
		nameError = null;
		uiState.naming = true;
	}

	async function create(event: SubmitEvent) {
		event.preventDefault();
		nameError = null;
		try {
			await vaultManager.createWorkspace(name);
		} catch (error) {
			nameError = String(error);
		}
	}
</script>

<div class="flex min-h-screen flex-col bg-[#0A0A0B]">
	<div data-tauri-drag-region class="flex h-14 items-center px-3">
		{#if canGoBack}
			<button
				class="lull-btn-ghost h-11 px-3.5 text-[14px]"
				onclick={() => (uiState.pickerOpen = false)}
			>
				Back to {vaultState.adapter?.name}
			</button>
		{/if}
		<div data-tauri-drag-region class="h-full flex-1"></div>
		<WindowClose />
	</div>

	<main class="grid flex-1 place-items-center px-6 pb-20">
		<div class="flex w-full max-w-[400px] flex-col items-center text-center">
			<LullMark width={52} height={44} class="text-[#E6E7EA]" />
			<h1
				class="mt-7 pl-[0.34em] text-[28px] leading-none font-light tracking-[0.34em] text-[#E6E7EA]"
			>
				lull
			</h1>
			<p class="mt-6 max-w-[320px] text-[16px] text-[#9A9DA4]">
				Your tasks, projects, and goals in plain markdown files.
			</p>

			{#if vaultState.error}
				<p
					class="mt-6 w-full rounded-[2px] bg-[#111113] px-5 py-3.5 text-left text-[14px] text-[#E6E7EA]"
					role="alert"
				>
					{vaultState.error}
				</p>
			{/if}

			{#if uiState.naming}
				<form class="mt-10 flex w-full max-w-[320px] flex-col gap-2 text-left" onsubmit={create}>
					<label class="flex flex-col gap-2 text-[14px] text-[#E6E7EA]">
						Name of the workspace
						<!-- svelte-ignore a11y_autofocus -->
						<input
							class="h-12 w-full rounded-[2px] bg-[#111113] px-3.5 text-[16px] text-[#E6E7EA] outline-none placeholder:text-[#7E8189] focus:shadow-[inset_0_0_0_1px_#6A6D75]"
							placeholder="Personal, or your business"
							autocomplete="off"
							spellcheck="false"
							autofocus
							aria-describedby="workspace-place"
							bind:value={name}
						/>
					</label>
					<p id="workspace-place" class="pb-2 text-[13px] text-[#7E8189]">
						{#if nameError}
							<span class="text-[#E6E7EA]" role="alert">{nameError}</span>
						{:else if dir}
							It gets its own folder in {dir}
						{/if}
					</p>
					<button class="lull-btn-primary w-full" disabled={opening || !name.trim()}>
						{opening ? 'Opening…' : 'Create'}
					</button>
					<button
						type="button"
						class="lull-btn-ghost h-11 w-full text-[14px]"
						onclick={() => (uiState.naming = false)}
					>
						Cancel
					</button>
				</form>
			{:else}
				<div class="mt-10 flex w-full max-w-[320px] flex-col gap-2">
					<button class="lull-btn-primary w-full" disabled={opening} onclick={startNaming}>
						{opening ? 'Opening…' : 'Create a workspace'}
					</button>
					<button
						class="lull-btn-surface w-full disabled:opacity-40"
						disabled={!desktop || opening}
						onclick={() => vaultManager.pickFolder()}
					>
						Open an existing workspace
					</button>
					{#if !desktop}
						<p class="mt-2 text-[13px] text-[#7E8189]">
							Opening a folder on disk needs the desktop app.
						</p>
						<button
							class="mx-auto flex min-h-11 items-center px-2 text-[#9A9DA4] hover:text-[#E6E7EA]"
							onclick={() => vaultManager.openSample()}
						>
							Try sample workspace
						</button>
					{/if}
				</div>
			{/if}

			{#if !uiState.naming && known.length > 0}
				<div class="mt-12 flex w-full flex-col text-left">
					<h2 class="px-3.5 pb-1 text-[13px] text-[#7E8189]">Your workspaces</h2>
					{#each known as path (path)}
						<button
							class="flex min-h-[52px] flex-col justify-center rounded-[2px] px-3.5 py-2 text-left hover:bg-[#111113]"
							disabled={opening}
							onclick={() => vaultManager.openPath(path)}
						>
							<span class="truncate text-[#E6E7EA]">{vaultLabel(path)}</span>
							<span class="truncate text-[13px] text-[#7E8189]">{path}</span>
						</button>
					{/each}
				</div>
			{/if}
		</div>
	</main>
</div>
