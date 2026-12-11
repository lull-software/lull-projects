import { HABITS_PLUGIN_ID, pluginState } from '$lib/plugins/PluginManager.svelte';
import type { PluginCategory, PluginKind, PluginManifest, PluginStatus } from '$lib/plugins/types';

export interface AppModule {
	id: string;
	navLabel: string;
	route: `/${string}`;
	todaySlot?: boolean;
	category: PluginCategory;
	kind: PluginKind;
	isInstalled: () => boolean;
}

const isInstalledIn = (statuses: Record<string, PluginStatus>, id: string) =>
	statuses[id]?.installed ?? false;

function appModule(module: Omit<AppModule, 'isInstalled'>): AppModule {
	return { ...module, isInstalled: () => isInstalledIn(pluginState.statuses, module.id) };
}

export const APP_MODULES: readonly AppModule[] = [
	appModule({
		id: HABITS_PLUGIN_ID,
		navLabel: 'Habits',
		route: '/habits',
		todaySlot: true,
		category: 'productivity',
		kind: 'app'
	})
];

export function installedModules(statuses: Record<string, PluginStatus>): AppModule[] {
	return APP_MODULES.filter((module) => isInstalledIn(statuses, module.id));
}

export const CATEGORY_ORDER: readonly PluginCategory[] = ['productivity', 'assistant', 'devices'];

export interface CatalogSection {
	category: PluginCategory;
	available: PluginManifest[];
	comingSoon: PluginManifest[];
}

export function catalogByCategory(manifests: readonly PluginManifest[]): CatalogSection[] {
	return CATEGORY_ORDER.map((category) => {
		const inCategory = manifests.filter((m) => m.category === category);
		return {
			category,
			available: inCategory.filter((m) => m.availability === 'available'),
			comingSoon: inCategory.filter((m) => m.availability === 'coming-soon')
		};
	});
}
