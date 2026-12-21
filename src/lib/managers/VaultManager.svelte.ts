import { browser } from '$app/environment';
import type { VaultAdapter } from '$lib/vault/adapter';
import { isTauri, TauriVaultAdapter } from '$lib/vault/adapter.tauri';
import { createSampleVault } from '$lib/vault/sample';
import { createStarterWorkspace } from '$lib/vault/workspace';

export type VaultStatus = 'idle' | 'opening' | 'ready' | 'error';

/** Where this computer keeps the Lull database, as the database spec in lull-app finds it. */
export interface Database {
	path: string;
	/** False when the folder is no Lull database yet, so the setup step shows. */
	open: boolean;
	/** Where **Start a new one** makes the database. */
	fresh: string;
}

export const vaultState = $state({
	adapter: null as VaultAdapter | null,
	found: null as Database | null,
	status: 'idle' as VaultStatus,
	error: null as string | null,
	isSample: false,
	hasObsidian: false
});

function opened(adapter: VaultAdapter, isSample: boolean, hasObsidian: boolean): void {
	vaultState.adapter = adapter;
	vaultState.isSample = isSample;
	vaultState.hasObsidian = hasObsidian;
	vaultState.status = 'ready';
	vaultState.error = null;
}

function failed(error: unknown): void {
	vaultState.adapter = null;
	vaultState.status = 'error';
	vaultState.error = error instanceof Error ? error.message : String(error);
}

async function chooseFolder(title: string): Promise<string | null> {
	const { open } = await import('@tauri-apps/plugin-dialog');
	const chosen = await open({ directory: true, multiple: false, title });
	return typeof chosen === 'string' ? chosen : null;
}

/** Asks the backend where the database is, and opens it when it is there. */
async function find(command: string, args?: Record<string, unknown>): Promise<void> {
	vaultState.status = 'opening';
	vaultState.error = null;
	try {
		const { invoke } = await import('@tauri-apps/api/core');
		const database = await invoke<Database>(command, args);
		vaultState.found = database;
		if (!database.open) {
			vaultState.adapter = null;
			vaultState.status = 'idle';
			return;
		}
		await invoke('allow_vault', { path: database.path });
		const adapter = new TauriVaultAdapter(database.path);
		opened(adapter, false, await adapter.exists('.obsidian'));
	} catch (error) {
		failed(error);
	}
}

export const vaultManager = {
	/** Starts a new database in `~/lull`. A plain browser gets one in memory. */
	async start(): Promise<void> {
		if (isTauri()) await find('database_start');
		else opened(createStarterWorkspace(), false, false);
	},

	/** Makes a folder the user already has the database, such as an Obsidian vault. */
	async useFolder(): Promise<void> {
		if (!isTauri()) return;
		const chosen = await chooseFolder('Choose a folder for your Lull database');
		if (chosen) await find('database_use', { path: chosen });
	},

	openSample(): void {
		const adapter = createSampleVault();
		opened(adapter, true, adapter.hasDirectory('.obsidian'));
	},

	async openFolder(): Promise<void> {
		if (!isTauri() || !vaultState.adapter) return;
		const { invoke } = await import('@tauri-apps/api/core');
		await invoke('open_workspace_folder', { path: vaultState.adapter.root });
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
		vaultState.adapter = null;
		vaultState.found = null;
		vaultState.status = 'idle';
		vaultState.error = null;
		vaultState.isSample = false;
		vaultState.hasObsidian = false;
	},

	async openInObsidian(path: string): Promise<void> {
		if (!vaultState.adapter) return;
		const { obsidianUri } = await import('$lib/vault/adapter');
		const uri = obsidianUri(vaultState.adapter, path);

		if (isTauri()) {
			const { openUrl } = await import('@tauri-apps/plugin-opener');
			await openUrl(uri);
		} else {
			window.open(uri, '_blank');
		}
	}
};
