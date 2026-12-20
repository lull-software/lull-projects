<script lang="ts">
	import { auditManager, auditState } from '$lib/managers/AuditManager.svelte';
	import { databaseManager, databaseState } from '$lib/managers/DatabaseManager.svelte';
	import { uiState } from '$lib/stores/ui.svelte';
	import { cn } from '$lib/utils';

	const close = () => (uiState.healthOpen = false);
	const attention = $derived(new Set(auditState.findings.map((f) => f.path)).size);
</script>

{#if uiState.healthOpen}
	<div class="fixed inset-0 z-50 flex justify-end bg-black/60">
		<button class="absolute inset-0 cursor-default" aria-label="Close" onclick={close}></button>
		<div
			class="relative flex h-full w-full max-w-[460px] flex-col gap-[22px] overflow-y-auto bg-[#151618] px-8 pt-6 pb-8 shadow-[-24px_0_64px_rgba(0,0,0,0.5)] max-md:px-6"
			role="dialog"
			aria-modal="true"
			aria-label="Note health"
		>
			<div class="-mx-3 flex items-center justify-between gap-3">
				<button
					class="lull-btn-ghost flex h-11 items-center gap-2.5 px-3 text-[13.5px]"
					onclick={close}
				>
					Close<span class="text-[#7E8189]">Esc</span>
				</button>
				<button
					class="lull-btn-ghost h-11 px-3 text-[13.5px]"
					disabled={auditState.isLoading}
					onclick={() => auditManager.run()}
				>
					{auditState.isLoading ? 'Checking…' : 'Check again'}
				</button>
			</div>

			<div class="flex flex-col gap-2.5">
				<h2 class="flex items-center gap-3.5 text-[26px] leading-[1.25] font-light text-[#E6E7EA]">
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
				</h2>
				<p>
					{auditState.notesChecked}
					{auditState.notesChecked === 1 ? 'note' : 'notes'} checked in your Lull database. Lull only
					reports what it cannot place. Fixing a note is your call.
				</p>
				{#if auditState.error}
					<p class="text-[#E6E7EA]">{auditState.error}</p>
				{/if}
			</div>

			<ul class="flex flex-col gap-7">
				{#each auditState.findings as finding (`${finding.kind}:${finding.path}`)}
					<li class="flex gap-3.5">
						<span
							class={cn(
								'mt-[9px] size-1.5 shrink-0 rounded-full',
								finding.severity === 'blocking' ? 'bg-[#C2C5CB]' : 'bg-[#7E8189]'
							)}
							title={finding.severity === 'blocking'
								? 'Lull will not edit this note until it is fixed'
								: 'Works, but probably not what you meant'}
						></span>
						<div class="flex min-w-0 flex-1 flex-col gap-1">
							<p class="font-medium text-[#E6E7EA]">{finding.title}</p>
							<p class="text-[14px] text-[#C2C5CB]">{finding.detail}</p>
							<p class="text-[14px]">{finding.suggestion}</p>
							<p class="text-[13px] [overflow-wrap:anywhere] text-[#7E8189]">{finding.path}</p>
							{#if databaseState.hasObsidian}
								<button
									class="mt-1 -ml-3 flex min-h-11 w-fit items-center gap-2 rounded-[2px] px-3 text-[13.5px] text-[#9A9DA4] hover:bg-[#1E1F23] hover:text-[#E6E7EA]"
									onclick={() => databaseManager.openInObsidian(finding.path)}
								>
									Open in Obsidian
									<svg
										width="16"
										height="16"
										viewBox="0 0 16 16"
										fill="none"
										stroke="currentColor"
										stroke-width="1.3"
										aria-hidden="true"
										><path d="M6.5 3.5H3.5v9h9V9.5M9.5 3.5h3v3M12.5 3.5L7.5 8.5" /></svg
									>
								</button>
							{/if}
						</div>
					</li>
				{/each}
			</ul>
		</div>
	</div>
{/if}
