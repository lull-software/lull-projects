import { indexVault, type VaultIndex } from '$lib/vault/notes';
import { vaultState } from './VaultManager.svelte';

export const indexState = $state({
	isLoading: false,
	/** Notes in the last snapshot, so pages can say what was searched. */
	noteCount: 0
});

let index: VaultIndex | null = null;
let inFlight: Promise<VaultIndex> | null = null;

export const indexManager = {
	/**
	 * The current snapshot, building it if there is none.
	 *
	 * Concurrent callers share one walk: three pages mounting at once should not read the vault
	 * three times.
	 */
	async ensure(): Promise<VaultIndex> {
		if (index) return index;
		if (inFlight) return inFlight;

		const adapter = vaultState.adapter;
		if (!adapter) throw new Error('No Lull database is open.');

		indexState.isLoading = true;
		inFlight = indexVault(adapter)
			.then((built) => {
				index = built;
				indexState.noteCount = built.all.length;
				return built;
			})
			.finally(() => {
				inFlight = null;
				indexState.isLoading = false;
			});

		return inFlight;
	},

	/** Drop the snapshot, so the next `ensure` re-reads. Called after a write or a vault change. */
	invalidate(): void {
		index = null;
	},

	reset(): void {
		index = null;
		inFlight = null;
		indexState.noteCount = 0;
	}
};
