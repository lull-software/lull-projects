<script lang="ts">
	import { databaseManager, databaseState } from '$lib/managers/DatabaseManager.svelte';
	import { isTauri } from '$lib/database/adapter.tauri';
	import LullMark from './LullMark.svelte';
	import WindowClose from './WindowClose.svelte';

	const desktop = isTauri();
	const opening = $derived(databaseState.status === 'opening');
	const found = $derived(databaseState.found);
	const hint = 'px-1 pb-3 text-[13px] text-[#7E8189]';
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

			<div class="mt-10 flex w-full flex-col items-center gap-4">
				{#if found || !desktop}
					<p class="max-w-[320px] text-[14px] break-words text-[#E6E7EA]">
						{#if found && found.path !== found.fresh}
							Lull looked in {found.path} and found no Lull database there.
						{:else}
							This computer has no Lull database yet.
						{/if}
					</p>
				{/if}
				{#if databaseState.error}
					<p
						class="w-full rounded-[2px] bg-[#111113] px-5 py-3.5 text-left text-[14px] break-words text-[#E6E7EA]"
						role="alert"
					>
						{databaseState.error}
					</p>
				{/if}
			</div>

			<div class="mt-6 flex w-full max-w-[320px] flex-col gap-2">
				<button
					class="lull-btn-primary w-full"
					disabled={opening}
					aria-describedby="setup-new"
					onclick={() => databaseManager.start()}
				>
					Start a new one
				</button>
				<p id="setup-new" class={hint}>
					{#if found}
						<span class="break-all">In {found.fresh}</span>
					{:else if !desktop}
						Held in browser memory. Nothing is written to disk.
					{/if}
				</p>
				<button
					class="lull-btn-surface w-full disabled:opacity-40"
					disabled={!desktop || opening}
					aria-describedby="setup-folder"
					onclick={() => databaseManager.useFolder()}
				>
					Use a folder I already have
				</button>
				<p id="setup-folder" class={hint}>
					{#if desktop}
						Such as an Obsidian vault. Lull adds a .lull folder to it and changes nothing else.
					{:else}
						A folder on disk needs the desktop app.
					{/if}
				</p>
				{#if !desktop}
					<button
						class="mx-auto flex min-h-11 items-center px-2 text-[#9A9DA4] hover:text-[#E6E7EA]"
						onclick={() => databaseManager.openSample()}
					>
						Try the sample
					</button>
				{/if}
			</div>
		</div>
	</main>
</div>
