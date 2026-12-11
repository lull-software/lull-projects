import { vaultState } from '$lib/managers/VaultManager.svelte';
import { uiState } from '$lib/stores/ui.svelte';
import { isTauri } from '$lib/vault/adapter.tauri';
import registry from '../../../static/plugins.json';
import { habitsManager } from './HabitsManager.svelte';
import type {
	InstallProgressEvent,
	InstallStepId,
	InstallStepStatus,
	PluginInstallResult,
	PluginManifest,
	PluginRegistry,
	PluginStatus
} from './types';

export const HABITS_PLUGIN_ID = 'lull-habits';

export const HABITS_NEEDS_OBSIDIAN =
	'Lull Habits currently needs an Obsidian vault (.obsidian folder). Support for standalone Lull folders is coming in the next Lull Habits update.';

export function installBlocker(pluginId: string): string | null {
	if (pluginId === HABITS_PLUGIN_ID && vaultState.adapter && !vaultState.hasObsidian) {
		return HABITS_NEEDS_OBSIDIAN;
	}
	return null;
}

export const INSTALL_STEPS: readonly InstallStepId[] = [
	'download',
	'verify',
	'place',
	'init',
	'omarchy'
];

export interface InstallStep {
	id: InstallStepId;
	status: 'pending' | InstallStepStatus;
	detail: string;
}

export type InstallPhase = 'idle' | 'running' | 'conflict' | 'done' | 'failed';

const pendingSteps = (): InstallStep[] =>
	INSTALL_STEPS.map((id) => ({ id, status: 'pending', detail: '' }));

export const pluginState = $state({
	registry: registry as PluginRegistry,
	statuses: {} as Record<string, PluginStatus>,
	isLoading: false,
	error: null as string | null,
	installingId: null as string | null,
	installPhase: 'idle' as InstallPhase,
	installSteps: pendingSteps(),
	vaultConflict: null as string | null
});

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

const manifest = (id: string): PluginManifest | undefined =>
	pluginState.registry.plugins.find((p) => p.id === id);

function notInstalled(id: string): PluginStatus {
	return {
		id,
		installed: false,
		binaryPath: null,
		version: null,
		configuredVault: null,
		omarchyAvailable: false,
		omarchyPluginInstalled: false,
		platform: 'other'
	};
}

function applyStatus(status: PluginStatus): void {
	pluginState.statuses[status.id] = status;
	if (status.id !== HABITS_PLUGIN_ID) return;
	uiState.habitsInstalled = status.installed;
	if (!status.installed) habitsManager.stop();
}

function applyProgress(event: InstallProgressEvent): void {
	const step = pluginState.installSteps.find((s) => s.id === event.step);
	if (!step) return;
	step.status = event.status;
	step.detail = event.detail;
}

const INSTALLED_KEY = 'lull-pm.plugins.installed';
const PREVIEW_VERSION = '0.1.0';
const TICK_MS = 120;

interface PreviewInstall {
	installed: boolean;
	version: string;
	configuredVault: string | null;
}

let previewMemory: Record<string, PreviewInstall> = {};
let previewStorageUnavailable = false;

function previewInstalls(): Record<string, PreviewInstall> {
	if (previewStorageUnavailable) return { ...previewMemory };
	try {
		const raw = localStorage.getItem(INSTALLED_KEY);
		return raw ? JSON.parse(raw) : {};
	} catch {
		return { ...previewMemory };
	}
}

function savePreviewInstall(id: string, install: PreviewInstall): void {
	const next = { ...previewInstalls(), [id]: install };
	try {
		localStorage.setItem(INSTALLED_KEY, JSON.stringify(next));
		previewStorageUnavailable = false;
		previewMemory = {};
	} catch {
		previewStorageUnavailable = true;
		previewMemory = next;
	}
}

const previewBinary = (id: string) => `~/.local/bin/${manifest(id)?.binaryName ?? id}`;

function previewStatus(id: string): PluginStatus {
	const install = previewInstalls()[id];
	const installed = install?.installed ?? false;
	return {
		id,
		installed,
		binaryPath: installed ? previewBinary(id) : null,
		version: installed ? install.version : null,
		configuredVault: install?.configuredVault ?? null,
		omarchyAvailable: false,
		omarchyPluginInstalled: false,
		platform: 'linux'
	};
}

const tick = () => new Promise((resolve) => setTimeout(resolve, TICK_MS));

async function previewInstall(
	plugin: PluginManifest,
	vaultPath: string,
	overwriteVault: boolean,
	enableOmarchy: boolean
): Promise<PluginInstallResult> {
	const pluginId = plugin.id;
	const existing = previewInstalls()[pluginId]?.configuredVault ?? null;
	if (!overwriteVault && existing !== null && existing !== vaultPath) {
		return { status: previewStatus(pluginId), needsVaultConfirm: true, existingVault: existing };
	}
	const asset =
		plugin.assets?.['linux-x86_64']?.replace('{version}', PREVIEW_VERSION) ?? plugin.repo;
	const binary = previewBinary(pluginId);
	const vaultName = vaultState.adapter?.name ?? vaultPath;
	const steps: [InstallStepId, string, string][] = [
		['download', `Fetching the latest ${plugin.repo}`, asset],
		['verify', 'Checking SHA256SUMS', 'Checksum matches'],
		['place', binary, binary],
		['init', vaultName, vaultName]
	];
	const emit = (step: InstallStepId, status: InstallStepStatus, detail: string) =>
		applyProgress({ pluginId, step, status, detail });
	for (const [step, running, done] of steps) {
		emit(step, 'running', running);
		await tick();
		emit(step, 'done', done);
	}
	emit('omarchy', 'skipped', enableOmarchy ? 'Omarchy is not installed' : 'Not requested');

	savePreviewInstall(pluginId, {
		installed: true,
		version: PREVIEW_VERSION,
		configuredVault: vaultPath
	});
	return { status: previewStatus(pluginId), needsVaultConfirm: false, existingVault: null };
}

async function loadStatus(plugin: PluginManifest): Promise<PluginStatus> {
	if (plugin.availability !== 'available') return notInstalled(plugin.id);
	if (!isTauri()) return previewStatus(plugin.id);
	const { invoke } = await import('@tauri-apps/api/core');
	return invoke<PluginStatus>('plugin_status', { pluginId: plugin.id });
}

let loaded: Promise<void> | null = null;

export const pluginManager = {
	ensureLoaded(): Promise<void> {
		loaded ??= this.refresh();
		return loaded;
	},

	async refresh(): Promise<void> {
		pluginState.isLoading = true;
		pluginState.error = null;
		for (const plugin of pluginState.registry.plugins) {
			try {
				applyStatus(await loadStatus(plugin));
			} catch (error) {
				pluginState.error = message(error);
			}
		}
		pluginState.isLoading = false;
	},

	resetInstall(): void {
		if (pluginState.installPhase === 'running') return;
		pluginState.installPhase = 'idle';
		pluginState.installSteps = pendingSteps();
		pluginState.vaultConflict = null;
		pluginState.error = null;
	},

	async install(
		pluginId: string,
		{ overwriteVault = false, enableOmarchy = false } = {}
	): Promise<void> {
		if (pluginState.installingId !== null) return;
		const plugin = manifest(pluginId);
		if (plugin?.availability !== 'available') {
			pluginState.error = `${plugin?.name ?? pluginId} is not available to install yet.`;
			return;
		}
		const blocker = installBlocker(pluginId);
		if (blocker) {
			pluginState.error = blocker;
			return;
		}
		pluginState.installingId = pluginId;
		pluginState.installPhase = 'running';
		pluginState.installSteps = pendingSteps();
		pluginState.vaultConflict = null;
		pluginState.error = null;

		let unlisten: (() => void) | null = null;
		try {
			const vaultPath = vaultState.adapter?.root;
			if (!vaultPath) throw new Error('Open a vault first, so habits knows which one to use.');

			let result: PluginInstallResult;
			if (isTauri()) {
				const [{ invoke }, { listen }] = await Promise.all([
					import('@tauri-apps/api/core'),
					import('@tauri-apps/api/event')
				]);
				unlisten = await listen<InstallProgressEvent>('plugin-install-progress', (event) => {
					if (event.payload.pluginId === pluginId) applyProgress(event.payload);
				});
				result = await invoke<PluginInstallResult>('plugin_install', {
					pluginId,
					vaultPath,
					overwriteVault,
					enableOmarchy
				});
			} else {
				result = await previewInstall(plugin, vaultPath, overwriteVault, enableOmarchy);
			}

			applyStatus(result.status);
			if (result.needsVaultConfirm) {
				pluginState.vaultConflict = result.existingVault;
				pluginState.installPhase = 'conflict';
				return;
			}
			pluginState.installPhase = 'done';
			if (pluginId === HABITS_PLUGIN_ID) void habitsManager.restart();
		} catch (error) {
			pluginState.error = message(error);
			pluginState.installPhase = 'failed';
			if (!pluginState.installSteps.some((s) => s.status === 'error')) {
				const stuck = pluginState.installSteps.find(
					(s) => s.status === 'pending' || s.status === 'running'
				);
				if (stuck) stuck.status = 'error';
			}
		} finally {
			unlisten?.();
			pluginState.installingId = null;
		}
	},

	async uninstall(pluginId: string, { removeOmarchy = false } = {}): Promise<boolean> {
		if (pluginState.installingId !== null) return false;
		pluginState.installingId = pluginId;
		pluginState.error = null;
		if (pluginId === HABITS_PLUGIN_ID) habitsManager.stop();
		try {
			if (isTauri()) {
				const { invoke } = await import('@tauri-apps/api/core');
				applyStatus(await invoke<PluginStatus>('plugin_uninstall', { pluginId, removeOmarchy }));
			} else {
				const install = previewInstalls()[pluginId];
				if (install) savePreviewInstall(pluginId, { ...install, installed: false });
				applyStatus(previewStatus(pluginId));
			}
			return true;
		} catch (error) {
			pluginState.error = message(error);
			return false;
		} finally {
			pluginState.installingId = null;
			if (pluginId === HABITS_PLUGIN_ID && uiState.habitsInstalled) void habitsManager.ensure();
		}
	}
};
