import type { VaultAdapter } from './adapter';

export const LULL_CONFIG_PATH = '.lull/config.json';

export interface ObsidianAppSettings {
	/** Where new notes are created, e.g. `_Inbox Notes`. */
	newFileFolderPath: string | null;
	attachmentFolderPath: string | null;
}

export async function readAppSettings(adapter: VaultAdapter): Promise<ObsidianAppSettings> {
	const raw = await readJson<{ newFileFolderPath?: string; attachmentFolderPath?: string }>(
		adapter,
		'.obsidian/app.json'
	);
	return {
		newFileFolderPath: raw?.newFileFolderPath ?? null,
		attachmentFolderPath: raw?.attachmentFolderPath ?? null
	};
}

/* -------------------------------------------------------------------------- */
/* Templater                                                                   */
/* -------------------------------------------------------------------------- */

export const TEMPLATER_CONFIG_PATH = '.obsidian/plugins/templater-obsidian/data.json';

export interface FolderTemplate {
	/** Vault-relative folder. Templater writes the vault root as `/`; normalised to `''` here. */
	folder: string;
	/** Vault-relative path to the template note. */
	template: string;
}

export interface TemplaterSettings {
	/** Where templates live, e.g. `Templates`. Null when Templater is not installed. */
	templatesFolder: string | null;
	enableFolderTemplates: boolean;
	folderTemplates: FolderTemplate[];
}

interface RawTemplater {
	templates_folder?: string;
	enable_folder_templates?: boolean;
	folder_templates?: { folder?: string; template?: string }[];
}

export async function readTemplaterSettings(adapter: VaultAdapter): Promise<TemplaterSettings> {
	const raw = await readJson<RawTemplater>(adapter, TEMPLATER_CONFIG_PATH);

	return {
		templatesFolder: raw?.templates_folder?.trim() || null,
		enableFolderTemplates: raw?.enable_folder_templates ?? false,
		folderTemplates: (raw?.folder_templates ?? [])
			// Templater keeps an empty pair in its list when the user has never added one.
			.filter((entry) => (entry.template ?? '').trim() !== '')
			.map((entry) => ({
				folder: normaliseFolder(entry.folder ?? ''),
				template: entry.template!.trim()
			}))
	};
}

/**
 * The template Templater would apply to a note created in `folder`, or null for none.
 *
 * Matches Templater's own resolution: the most specific folder that is an ancestor of (or equal to)
 * the destination wins, with `/` as the catch-all.
 */
export function templateForFolder(settings: TemplaterSettings, folder: string): string | null {
	if (!settings.enableFolderTemplates) return null;

	const target = normaliseFolder(folder);
	let best: FolderTemplate | null = null;

	for (const entry of settings.folderTemplates) {
		const matches =
			entry.folder === '' || target === entry.folder || target.startsWith(`${entry.folder}/`);
		if (!matches) continue;
		if (!best || entry.folder.length > best.folder.length) best = entry;
	}

	return best?.template ?? null;
}

function normaliseFolder(folder: string): string {
	const trimmed = folder.trim();
	if (trimmed === '/' || trimmed === '') return '';
	return trimmed.replace(/^\/+/, '').replace(/\/+$/, '');
}

export interface LullProjectsConfig {
	folders: {
		tasks: string;
		projects: string;
		companies: string;
		goals: string;
		buckets: string;
		/** Where Obsidian drops a new note. Not a typed folder — see `AuditManager`. */
		inbox: string;
	};
}

export const DEFAULT_CONFIG: LullProjectsConfig = {
	folders: {
		tasks: 'Tasks',
		projects: 'Projects',
		companies: 'Companies',
		goals: 'Notes/Goals',
		buckets: 'Buckets',
		inbox: '_Inbox Notes'
	}
};

export async function readLullConfig(adapter: VaultAdapter): Promise<LullProjectsConfig> {
	const raw = await readJson<Partial<LullProjectsConfig>>(adapter, LULL_CONFIG_PATH);
	if (!raw) return structuredClone(DEFAULT_CONFIG);

	return {
		folders: { ...DEFAULT_CONFIG.folders, ...raw.folders }
	};
}

export async function writeLullConfig(
	adapter: VaultAdapter,
	config: LullProjectsConfig
): Promise<void> {
	await adapter.mkdir('.lull');
	const existing = (await readJson<Record<string, unknown>>(adapter, LULL_CONFIG_PATH)) ?? {};
	const merged = { ...existing, folders: config.folders };
	await adapter.write(LULL_CONFIG_PATH, `${JSON.stringify(merged, null, '\t')}\n`);
}

/* -------------------------------------------------------------------------- */

async function readJson<T>(adapter: VaultAdapter, path: string): Promise<T | null> {
	try {
		if (!(await adapter.exists(path))) return null;
		return JSON.parse(await adapter.read(path)) as T;
	} catch {
		// A malformed config is not worth failing startup over; the defaults are sane.
		return null;
	}
}
