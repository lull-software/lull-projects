<script lang="ts">
	import { isTauri } from '$lib/database/adapter.tauri';

	async function close() {
		const { getCurrentWindow } = await import('@tauri-apps/api/window');
		await getCurrentWindow().close();
	}
</script>

{#if isTauri()}
	<button
		class="grid size-8 place-items-center rounded-[2px] text-[#7E8189] hover:bg-[#1B1C1F] hover:text-[#E6E7EA]"
		aria-label="Close window"
		onclick={close}
	>
		<svg
			width="14"
			height="14"
			viewBox="0 0 14 14"
			fill="none"
			stroke="currentColor"
			stroke-width="1.3"
			aria-hidden="true"><path d="M3.5 3.5l7 7M10.5 3.5l-7 7" /></svg
		>
	</button>
{/if}
