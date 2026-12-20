import { indexDatabase, type DatabaseIndex } from '$lib/database/notes';
import { databaseState } from './DatabaseManager.svelte';

export const indexState = $state({
	isLoading: false,
	/** Notes in the last snapshot, so pages can say what was searched. */
	noteCount: 0
});

let index: DatabaseIndex | null = null;
let inFlight: Promise<DatabaseIndex> | null = null;

export const indexManager = {
	/**
	 * The current snapshot, building it if there is none.
	 *
	 * Concurrent callers share one walk: three pages mounting at once should not read the database
	 * three times.
	 */
	async ensure(): Promise<DatabaseIndex> {
		if (index) return index;
		if (inFlight) return inFlight;

		const adapter = databaseState.adapter;
		if (!adapter) throw new Error('No Lull database is open.');

		indexState.isLoading = true;
		inFlight = indexDatabase(adapter)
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

	/** Drop the snapshot, so the next `ensure` re-reads. Called after a write or a database change. */
	invalidate(): void {
		index = null;
	},

	reset(): void {
		index = null;
		inFlight = null;
		indexState.noteCount = 0;
	}
};
