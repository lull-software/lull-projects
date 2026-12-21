import { browser } from '$app/environment';
import type { DatabaseAdapter } from '$lib/database/adapter';
import { isTauri, TauriDatabaseAdapter } from '$lib/database/adapter.tauri';
import { createSampleDatabase } from '$lib/database/sample';
import { createStarterDatabase } from '$lib/database/starter';

export type DatabaseStatus = 'idle' | 'opening' | 'ready' | 'error';

/** Where this computer keeps the Lull database, as the database spec in lull-app finds it. */
export interface Database {
	path: string;
	/** False when the folder is no Lull database yet, so the setup step shows. */
	open: boolean;
	/** Where **Start a new one** makes the database. */
	fresh: string;
}

export const databaseState = $state({
	adapter: null as DatabaseAdapter | null,
	found: null as Database | null,
	status: 'idle' as DatabaseStatus,
	error: null as string | null,
	isSample: false,
	hasObsidian: false
});

function opened(adapter: DatabaseAdapter, isSample: boolean, hasObsidian: boolean): void {
	databaseState.adapter = adapter;
	databaseState.isSample = isSample;
	databaseState.hasObsidian = hasObsidian;
	databaseState.status = 'ready';
	databaseState.error = null;
}

function failed(error: unknown): void {
	databaseState.adapter = null;
	databaseState.status = 'error';
	databaseState.error = error instanceof Error ? error.message : String(error);
}

async function chooseFolder(title: string): Promise<string | null> {
	const { open } = await import('@tauri-apps/plugin-dialog');
	const chosen = await open({ directory: true, multiple: false, title });
	return typeof chosen === 'string' ? chosen : null;
}

/** Asks the backend where the database is, and opens it when it is there. */
async function find(command: string, args?: Record<string, unknown>): Promise<void> {
	databaseState.status = 'opening';
	databaseState.error = null;
	try {
		const { invoke } = await import('@tauri-apps/api/core');
		const database = await invoke<Database>(command, args);
		databaseState.found = database;
		if (!database.open) {
			databaseState.adapter = null;
			databaseState.status = 'idle';
			return;
		}
		await invoke('allow_database', { path: database.path });
		const adapter = new TauriDatabaseAdapter(database.path);
		opened(adapter, false, await adapter.exists('.obsidian'));
	} catch (error) {
		failed(error);
	}
}

export const databaseManager = {
	/** Starts a new database in `~/lull`. A plain browser gets one in memory. */
	async start(): Promise<void> {
		if (isTauri()) await find('database_start');
		else opened(createStarterDatabase(), false, false);
	},

	/** Makes a folder the user already has the database, such as an Obsidian vault. */
	async useFolder(): Promise<void> {
		if (!isTauri()) return;
		const chosen = await chooseFolder('Choose a folder for your Lull database');
		if (chosen) await find('database_use', { path: chosen });
	},

	openSample(): void {
		const adapter = createSampleDatabase();
		opened(adapter, true, adapter.hasDirectory('.obsidian'));
	},

	async openFolder(): Promise<void> {
		if (!isTauri() || !databaseState.adapter) return;
		const { invoke } = await import('@tauri-apps/api/core');
		await invoke('open_database_folder', { path: databaseState.adapter.root });
	},

	async restore(): Promise<void> {
		if (!browser) return;

		if (!isTauri()) {
			this.openSample();
			return;
		}

		await find('database');
	},

	close(): void {
		databaseState.adapter = null;
		databaseState.found = null;
		databaseState.status = 'idle';
		databaseState.error = null;
		databaseState.isSample = false;
		databaseState.hasObsidian = false;
	},

	async openInObsidian(path: string): Promise<void> {
		if (!databaseState.adapter) return;
		const { obsidianUri } = await import('$lib/database/adapter');
		const uri = obsidianUri(databaseState.adapter, path);

		if (isTauri()) {
			const { openUrl } = await import('@tauri-apps/plugin-opener');
			await openUrl(uri);
		} else {
			window.open(uri, '_blank');
		}
	}
};
