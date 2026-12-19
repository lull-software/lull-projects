import { browser } from '$app/environment';
import type { VaultAdapter } from '$lib/vault/adapter';
import { isTauri, TauriVaultAdapter } from '$lib/vault/adapter.tauri';
import { createSampleVault } from '$lib/vault/sample';
import { createStarterWorkspace } from '$lib/vault/workspace';
import { rememberVault } from '$lib/stores/recentVaults';

const LAST_VAULT_KEY = 'lull-projects.vault.path';

const NOT_A_WORKSPACE =
	'This folder is not a Lull workspace or an Obsidian vault yet. Create a workspace or choose an Obsidian vault.';

export type VaultStatus = 'idle' | 'opening' | 'ready' | 'error';

export interface WorkspaceInfo {
	path: string;
	hasObsidian: boolean;
}

interface TasksHome {
	path: string;
	vault: string | null;
}

export const vaultState = $state({
	adapter: null as VaultAdapter | null,
	/** The workspace whose tasks are open. `adapter` is its Obsidian vault when tasks go there. */
	workspace: null as string | null,
	status: 'idle' as VaultStatus,
	error: null as string | null,
	isSample: false,
	hasObsidian: false
});

function opened(adapter: VaultAdapter, isSample: boolean, hasObsidian: boolean): void {
	vaultState.adapter = adapter;
	vaultState.workspace = null;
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

async function tasksHome(workspace: string): Promise<TasksHome> {
	const { invoke } = await import('@tauri-apps/api/core');
	return invoke<TasksHome>('tasks_home', { path: workspace });
}

async function chooseFolder(title: string): Promise<string | null> {
	const { open } = await import('@tauri-apps/plugin-dialog');
	const chosen = await open({ directory: true, multiple: false, title });
	return typeof chosen === 'string' ? chosen : null;
}

export const vaultManager = {
	async pickFolder(): Promise<void> {
		if (!isTauri()) {
			this.openSample();
			return;
		}

		const chosen = await chooseFolder('Choose a workspace or Obsidian vault');
		if (chosen) await this.openPath(chosen);
	},

	async openPath(root: string): Promise<void> {
		vaultState.status = 'opening';
		vaultState.error = null;

		try {
			const { invoke } = await import('@tauri-apps/api/core');
			const home = await tasksHome(root);
			await invoke('allow_vault', { path: home.path });

			const adapter = new TauriVaultAdapter(home.path);
			const [hasObsidian, hasLull] = await Promise.all([
				adapter.exists('.obsidian'),
				adapter.exists('.lull')
			]);
			if (!hasObsidian && !hasLull) throw new Error(NOT_A_WORKSPACE);

			opened(adapter, false, hasObsidian);
			vaultState.workspace = root;
			if (browser) {
				localStorage.setItem(LAST_VAULT_KEY, root);
				rememberVault(root);
			}
		} catch (error) {
			failed(error);
		}
	},

	/** Reopens the workspace when the user chose another place for tasks in Lull. */
	async followTasks(): Promise<void> {
		const { workspace, adapter, status } = vaultState;
		if (!isTauri() || !workspace || !adapter || status !== 'ready') return;
		const home = await tasksHome(workspace).catch(() => null);
		if (home?.path !== adapter.root) await this.openPath(workspace);
	},

	openSample(): void {
		const adapter = createSampleVault();
		opened(adapter, true, adapter.hasDirectory('.obsidian'));
	},

	async defaultWorkspaceDir(): Promise<string | null> {
		if (!isTauri()) return null;
		const { invoke } = await import('@tauri-apps/api/core');
		return invoke<string>('default_workspace_dir');
	},

	async createWorkspace(path?: string): Promise<void> {
		if (!isTauri()) {
			opened(createStarterWorkspace('Lull'), false, false);
			return;
		}

		try {
			const target =
				path ??
				(await this.defaultWorkspaceDir()) ??
				(await chooseFolder('Choose where to create your workspace'));
			if (!target) return;
			if ((await tasksHome(target)).vault) return await this.openPath(target);

			const { invoke } = await import('@tauri-apps/api/core');
			const info = await invoke<WorkspaceInfo>('create_workspace', { path: target });
			await this.openPath(info.path);
		} catch (error) {
			failed(error);
		}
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

		const last = localStorage.getItem(LAST_VAULT_KEY);
		if (last) await this.openPath(last);
	},

	close(): void {
		vaultState.adapter = null;
		vaultState.workspace = null;
		vaultState.status = 'idle';
		vaultState.error = null;
		vaultState.isSample = false;
		vaultState.hasObsidian = false;
		if (browser) localStorage.removeItem(LAST_VAULT_KEY);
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
