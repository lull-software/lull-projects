<script lang="ts">
	import { vaultManager, vaultState } from '$lib/managers/VaultManager.svelte';
	import { isTauri } from '$lib/vault/adapter.tauri';
	import LullMark from './LullMark.svelte';
	import WindowClose from './WindowClose.svelte';

	const desktop = isTauri();
	const opening = $derived(vaultState.status === 'opening');
</script>

<div class="flex min-h-screen flex-col bg-[#0A0A0B]">
	<div data-tauri-drag-region class="flex h-14 items-center px-3">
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
				Tasks, projects, and goals in plain markdown notes.
			</p>

			{#if vaultState.error}
				<p
					class="mt-6 w-full rounded-[2px] bg-[#111113] px-5 py-3.5 text-left text-[14px] text-[#E6E7EA]"
					role="alert"
				>
					{vaultState.error}
				</p>
			{:else if vaultState.found}
				<p class="mt-6 max-w-[320px] text-[14px] text-[#7E8189]">
					Lull keeps everything in one folder, your Lull database. There is none in
					<span class="break-all text-[#9A9DA4]">{vaultState.found.path}</span> yet.
				</p>
			{/if}

			<div class="mt-10 flex w-full max-w-[320px] flex-col gap-2">
				<button
					class="lull-btn-primary w-full"
					disabled={opening}
					onclick={() => vaultManager.start()}
				>
					{opening ? 'Opening…' : 'Start a new one'}
				</button>
				<button
					class="lull-btn-surface w-full disabled:opacity-40"
					disabled={!desktop || opening}
					onclick={() => vaultManager.useFolder()}
				>
					Use a folder I already have
				</button>
				{#if vaultState.found}
					<p class="mt-2 text-[13px] text-[#7E8189]">
						A new one goes in <span class="break-all">{vaultState.found.fresh}</span>. A folder you
						already have can be an Obsidian vault.
					</p>
				{:else if !desktop}
					<p class="mt-2 text-[13px] text-[#7E8189]">
						Using a folder on disk needs the desktop app.
					</p>
					<button
						class="mx-auto flex min-h-11 items-center px-2 text-[#9A9DA4] hover:text-[#E6E7EA]"
						onclick={() => vaultManager.openSample()}
					>
						Try the sample
					</button>
				{/if}
			</div>
		</div>
	</main>
</div>
