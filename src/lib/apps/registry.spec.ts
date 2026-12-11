import { afterEach, describe, expect, it } from 'vitest';
import { pluginState } from '$lib/plugins/PluginManager.svelte';
import type { PluginManifest, PluginStatus } from '$lib/plugins/types';
import shipped from '../../../static/plugins.json';
import { APP_MODULES, catalogByCategory, installedModules } from './registry';

const status = (id: string, installed: boolean): PluginStatus => ({
	id,
	installed,
	binaryPath: null,
	version: null,
	configuredVault: null,
	omarchyAvailable: false,
	omarchyPluginInstalled: false,
	platform: 'linux'
});

function manifest(
	id: string,
	category: PluginManifest['category'],
	availability: PluginManifest['availability']
): PluginManifest {
	return {
		id,
		name: id,
		kind: 'app',
		category,
		availability,
		author: 'lull-software',
		repo: `lull-software/${id}`,
		summary: '',
		adds: [],
		writes: [],
		permissions: { reads: [], writes: [], network: [], system: [] }
	};
}

describe('static/plugins.json', () => {
	const entries = shipped.plugins as Record<string, unknown>[];

	it('is schemaVersion 2 and uses only known kinds, categories and availabilities', () => {
		expect(shipped.schemaVersion).toBe(2);
		for (const entry of entries) {
			expect(['app', 'plugin', 'device-setup']).toContain(entry.kind);
			expect(['productivity', 'assistant', 'devices']).toContain(entry.category);
			expect(['available', 'coming-soon']).toContain(entry.availability);
		}
	});

	it('discloses reads, writes, network and system access in plain words for every entry', () => {
		for (const entry of entries) {
			const permissions = entry.permissions as Record<string, unknown>;
			for (const key of ['reads', 'writes', 'network', 'system']) {
				const lines = permissions[key];
				expect(Array.isArray(lines) && lines.length > 0, `${entry.id}.${key}`).toBe(true);
				for (const line of lines as unknown[]) expect(line).toMatch(/\S/);
			}
		}
	});

	it('gives every available entry what the installer needs', () => {
		const available = entries.filter((entry) => entry.availability === 'available');
		expect(available.map((entry) => entry.id)).toEqual(['lull-habits']);
		for (const entry of available) {
			expect(entry.binaryName).toEqual(expect.any(String));
			expect(Object.keys(entry.assets as object)).toContain('linux-x86_64');
		}
	});
});

describe('APP_MODULES', () => {
	afterEach(() => {
		pluginState.statuses = {};
	});

	it('puts Habits in the shell at /habits with a slot on Today', () => {
		expect(APP_MODULES).toContainEqual(
			expect.objectContaining({
				id: 'lull-habits',
				navLabel: 'Habits',
				route: '/habits',
				todaySlot: true
			})
		);
	});

	it('matches each module to an available registry entry with the same category and kind', () => {
		for (const module of APP_MODULES) {
			const entry = pluginState.registry.plugins.find((p) => p.id === module.id);
			expect(entry, module.id).toMatchObject({
				availability: 'available',
				category: module.category,
				kind: module.kind
			});
		}
	});

	it('reads installed state from the plugin statuses', () => {
		const habits = APP_MODULES.find((m) => m.id === 'lull-habits')!;
		expect(habits.isInstalled()).toBe(false);
		pluginState.statuses['lull-habits'] = status('lull-habits', true);
		expect(habits.isInstalled()).toBe(true);
		pluginState.statuses['lull-habits'] = status('lull-habits', false);
		expect(habits.isInstalled()).toBe(false);
	});
});

describe('installedModules', () => {
	it('lists only modules whose plugin is installed', () => {
		expect(installedModules({})).toEqual([]);
		expect(installedModules({ 'lull-habits': status('lull-habits', false) })).toEqual([]);
		expect(
			installedModules({
				'lull-habits': status('lull-habits', true),
				'lull-focus': status('lull-focus', true)
			}).map((m) => m.route)
		).toEqual(['/habits']);
	});
});

describe('catalogByCategory', () => {
	it('groups the shipped registry into productivity, assistant and devices', () => {
		const ids = (list: PluginManifest[]) => list.map((m) => m.id);
		const sections = catalogByCategory(pluginState.registry.plugins).map((section) => ({
			category: section.category,
			available: ids(section.available),
			comingSoon: ids(section.comingSoon)
		}));

		expect(sections).toEqual([
			{ category: 'productivity', available: ['lull-habits'], comingSoon: ['lull-focus'] },
			{ category: 'assistant', available: [], comingSoon: ['lull-assistant'] },
			{ category: 'devices', available: [], comingSoon: ['lull-node-setup'] }
		]);
	});

	it('keeps the category order fixed and the registry order within each category', () => {
		const sections = catalogByCategory([
			manifest('node', 'devices', 'coming-soon'),
			manifest('b', 'productivity', 'coming-soon'),
			manifest('assistant', 'assistant', 'available'),
			manifest('a', 'productivity', 'coming-soon'),
			manifest('c', 'productivity', 'available')
		]);

		expect(sections.map((s) => s.category)).toEqual(['productivity', 'assistant', 'devices']);
		expect(sections[0].available.map((m) => m.id)).toEqual(['c']);
		expect(sections[0].comingSoon.map((m) => m.id)).toEqual(['b', 'a']);
		expect(sections[1].available.map((m) => m.id)).toEqual(['assistant']);
	});

	it('returns every category, empty ones included, for an empty registry', () => {
		expect(catalogByCategory([])).toEqual([
			{ category: 'productivity', available: [], comingSoon: [] },
			{ category: 'assistant', available: [], comingSoon: [] },
			{ category: 'devices', available: [], comingSoon: [] }
		]);
	});
});
