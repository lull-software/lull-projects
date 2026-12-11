import { beforeEach, describe, expect, it, vi } from 'vitest';
import { vaultState } from '$lib/managers/VaultManager.svelte';
import { uiState } from '$lib/stores/ui.svelte';
import { MemoryVaultAdapter } from '$lib/vault/adapter.memory';
import { createHabitsMock, HabitsCliError, sampleVault, type MockVault } from './habitsBrowserMock';
import { HABITS_NEEDS_OBSIDIAN, pluginManager, pluginState } from './PluginManager.svelte';
import type {
	ChangeResult,
	GoalInfo,
	HabitsHistory,
	HabitsStatus,
	PluginManifest,
	PluginStatus
} from './types';

const tauri = vi.hoisted(() => ({
	on: false,
	installed: new Set<string>(),
	calls: [] as { command: string; args: Record<string, unknown> }[]
}));

vi.mock('$lib/vault/adapter.tauri', async (importOriginal) => ({
	...(await importOriginal<typeof import('$lib/vault/adapter.tauri')>()),
	isTauri: () => tauri.on
}));

vi.mock('@tauri-apps/api/event', () => ({ listen: async () => () => {} }));

vi.mock('@tauri-apps/api/core', () => ({
	invoke: async (command: string, args: Record<string, unknown> = {}) => {
		tauri.calls.push({ command, args });
		const id = args.pluginId as string;
		const status = (installed: boolean): PluginStatus => ({
			id,
			installed,
			binaryPath: installed ? `/bin/${id}` : null,
			version: installed ? '1.0.0' : null,
			configuredVault: null,
			omarchyAvailable: false,
			omarchyPluginInstalled: false,
			platform: 'linux'
		});
		if (command === 'plugin_status') return status(tauri.installed.has(id));
		if (command === 'plugin_install') {
			return { status: status(true), needsVaultConfirm: false, existingVault: null };
		}
		if (command === 'plugin_uninstall') return status(false);
	}
}));

const TODAY = '2026-11-21';

function fixture(): MockVault {
	return {
		vaultPath: '/v/Vault',
		vaultName: 'Vault',
		goal: 3,
		autoRaise: true,
		goalHistory: [{ from: '2026-10-01', goal: 3 }],
		habits: [
			{ name: 'A', kind: 'daily', icon: null, archived: false },
			{ name: 'B', kind: 'daily', icon: null, archived: false },
			{ name: 'W', kind: 'weekly', times: 3, icon: '🏃', archived: false },
			{ name: 'U', kind: 'usual', icon: null, archived: false }
		],
		notes: {
			'2026-11-16': { A: true, B: true, W: true, U: true },
			'2026-11-17': { A: true, B: false, W: false, U: true },
			'2026-11-18': { A: false, B: false, W: false, U: false },
			'2026-11-20': { A: false, B: false, W: false, U: true },
			'2026-11-21': { A: true, B: false, W: true }
		}
	};
}

function mock(state: MockVault = fixture(), storage: Storage | null = null) {
	const habits = createHabitsMock({ today: () => TODAY, state, storage });
	return {
		status: (...args: string[]) => habits.run(['status', ...args]) as HabitsStatus,
		toggle: (...args: string[]) => habits.run(['toggle', ...args]) as HabitsStatus,
		history: (...args: string[]) => habits.run(['history', ...args]) as HabitsHistory,
		goal: (...args: string[]) => habits.run(['goal', ...args]) as GoalInfo,
		change: (...args: string[]) => habits.run(args) as ChangeResult,
		run: habits.run
	};
}

function habit(status: HabitsStatus, name: string) {
	const found = status.habits.find((h) => h.name === name);
	if (!found) throw new Error(`${name} is not an active habit`);
	return found;
}

function cliError(fn: () => unknown): HabitsCliError {
	try {
		fn();
	} catch (error) {
		if (error instanceof HabitsCliError) return error;
		throw error;
	}
	throw new Error('expected a HabitsCliError');
}

function memoryStorage(): Storage {
	const data = new Map<string, string>();
	return {
		get length() {
			return data.size;
		},
		clear: () => data.clear(),
		getItem: (key) => data.get(key) ?? null,
		key: (i) => [...data.keys()][i] ?? null,
		removeItem: (key) => void data.delete(key),
		setItem: (key, value) => void data.set(key, value)
	};
}

describe('habits browser mock: status', () => {
	it('counts daily and weekly habits toward the bar, never usual ones', () => {
		const habits = mock();
		const status = habits.status();
		expect(status.bar).toEqual({ done: 2, goal: 3, full: false, extra: 0 });
		expect(habit(status, 'U')).toMatchObject({
			value: null,
			done: true,
			countsTowardBar: false,
			assumed: true
		});

		expect(habits.toggle('U').bar.done).toBe(2);
		expect(habits.toggle('B').bar).toEqual({ done: 3, goal: 3, full: true, extra: 0 });
	});

	it('reports the ISO week, Monday first, with each day state', () => {
		const status = mock().status();
		expect(status.isoWeek).toBe('2026-W47');
		expect(status.week.map((d) => [d.date, d.state, d.done])).toEqual([
			['2026-11-16', 'full', 3],
			['2026-11-17', 'partial', 1],
			['2026-11-18', 'none', 0],
			['2026-11-19', 'nodata', 0],
			['2026-11-20', 'nodata', 0],
			['2026-11-21', 'partial', 2],
			['2026-11-22', 'nodata', 0]
		]);
	});

	it('reads another date and says when its note is missing', () => {
		const status = mock().status('--date', '2026-11-19');
		expect(status).toMatchObject({
			date: '2026-11-19',
			today: TODAY,
			noteExists: false,
			noteState: 'missing',
			notePath: '/v/Vault/Daily Notes/2026-11-19.md'
		});
		expect(status.bar.done).toBe(0);
	});
});

describe('habits browser mock: toggle', () => {
	it('flips a usual habit from done to a miss and back', () => {
		const habits = mock();
		const missed = habit(habits.toggle('U'), 'U');
		expect(missed).toMatchObject({ value: false, done: false });
		expect(missed.assumed).toBeUndefined();
		expect(habit(habits.toggle('U'), 'U')).toMatchObject({ value: true, done: true });
	});

	it('counts a weekly habit once per ticked day of the week', () => {
		const habits = mock();
		expect(habit(habits.status(), 'W').week).toEqual({ done: 2, target: 3, met: false });

		const friday = habits.toggle('W', '--date', '2026-11-20');
		expect(friday.date).toBe('2026-11-20');
		expect(habit(friday, 'W').week).toEqual({ done: 3, target: 3, met: true });
		expect(habit(habits.status(), 'W').week).toEqual({ done: 3, target: 3, met: true });
	});

	it('creates a missing note from the template defaults', () => {
		const habits = mock();
		const thursday = habits.toggle('A', '--date', '2026-11-19');
		expect(thursday.noteExists).toBe(true);
		expect(thursday.habits.map((h) => [h.name, h.value])).toEqual([
			['A', true],
			['B', false],
			['W', false],
			['U', true]
		]);
	});

	it('sets a value with --set and matches names case-insensitively', () => {
		const habits = mock();
		expect(habit(habits.toggle('a', '--set', 'true'), 'A').value).toBe(true);
		expect(habit(habits.toggle('a', '--set', 'false'), 'A').value).toBe(false);
	});

	it('refuses an unknown habit with habit_not_found', () => {
		const error = cliError(() => mock().toggle('Nope'));
		expect(error.detail).toEqual({
			code: 'habit_not_found',
			message: 'unknown habit: Nope',
			habit: 'Nope'
		});
	});
});

describe('habits browser mock: definitions', () => {
	it('archives a habit without touching any note, and unarchives it with its history', () => {
		const habits = mock();
		const before = habits.history('--from', '2026-11-16').habits.find((h) => h.name === 'A');

		const archived = habits.change('archive', 'A').status;
		expect(archived.habits.map((h) => h.name)).toEqual(['B', 'W', 'U']);
		expect(archived.archived).toEqual([{ name: 'A', kind: 'daily', icon: null }]);
		expect(archived.bar).toEqual({ done: 1, goal: 2, full: false, extra: 0 });
		expect(habits.history('--from', '2026-11-16').habits.map((h) => h.name)).not.toContain('A');

		const back = habits.change('unarchive', 'A').status;
		expect(back.archived).toEqual([]);
		expect(back.habits.map((h) => h.name)).toEqual(['A', 'B', 'W', 'U']);
		const after = habits.history('--from', '2026-11-16').habits.find((h) => h.name === 'A');
		expect(after).toEqual(before);
		expect(after?.done).toBe(3);
	});

	it('adds a habit, optionally into today’s note with its template default', () => {
		const habits = mock();
		const result = habits.change('add', 'Meditate', '--kind', 'usual', '--icon', '🧘', '--today');
		expect(result.changed).toEqual([
			'/v/Vault/Templates/Daily Note.md',
			'/v/Vault/Habits.md',
			'/v/Vault/.obsidian/types.json'
		]);
		expect(result.journalId).not.toBeNull();
		expect(habit(result.status, 'Meditate')).toMatchObject({
			kind: 'usual',
			icon: '🧘',
			value: true
		});

		const weekly = habits.change('add', 'Swim', '--kind', 'weekly', '--times', '2').status;
		expect(habit(weekly, 'Swim')).toMatchObject({
			value: null,
			times: 2,
			week: { done: 0, target: 2, met: false }
		});
	});

	it('refuses duplicate names (archived included) and weekly habits without times', () => {
		const habits = mock();
		habits.change('archive', 'B');
		expect(cliError(() => habits.change('add', 'b')).detail.code).toBe('duplicate_habit');
		expect(cliError(() => habits.change('add', 'X', '--kind', 'weekly')).detail.code).toBe(
			'invalid_argument'
		);
	});

	it('changes a habit’s kind, times and icon', () => {
		const habits = mock();
		const status = habits.change(
			'set',
			'B',
			'--kind',
			'weekly',
			'--times',
			'4',
			'--icon',
			'📖'
		).status;
		expect(habit(status, 'B')).toMatchObject({ kind: 'weekly', times: 4, icon: '📖' });
		expect(habit(habits.change('set', 'B', '--icon', '').status, 'B').icon).toBeNull();
		const usual = habit(habits.change('set', 'B', '--kind', 'usual').status, 'B');
		expect(usual).toMatchObject({ kind: 'usual', countsTowardBar: false });
		expect(usual.times).toBeUndefined();
	});

	it('reorders with the named habits first', () => {
		const status = mock().change('reorder', 'W', 'U').status;
		expect(status.habits.map((h) => h.name)).toEqual(['W', 'U', 'A', 'B']);
	});
});

describe('habits browser mock: goal', () => {
	it('keeps the goal asked for but caps the goal in force at the bar habits', () => {
		const habits = mock();
		const info = habits.goal('set', '9');
		expect(info).toMatchObject({
			goal: 9,
			goalToday: 3,
			barHabits: 3,
			effectiveFrom: TODAY
		});
		expect(info.warnings.map((w) => w.code)).toEqual(['goal_capped']);
		expect(habits.status().bar.goal).toBe(3);
		expect(cliError(() => habits.goal('set', '0')).detail.code).toBe('invalid_argument');
	});

	it('turns auto-raise on and off', () => {
		const habits = mock();
		expect(habits.goal('auto', 'off').autoRaise).toBe(false);
		expect(habits.goal().autoRaise).toBe(false);
		expect(habits.goal('auto', 'on').autoRaise).toBe(true);
	});

	it('raises the goal from tomorrow after 5 full days of the last 7', () => {
		const state = fixture();
		state.goal = 2;
		state.goalHistory = [{ from: '2026-10-01', goal: 2 }];
		for (const day of ['14', '15', '16', '17', '19']) {
			state.notes[`2026-11-${day}`] = { A: true, B: true, W: false, U: true };
		}
		const habits = mock(state);
		expect(habits.status().goalRaise).toEqual({ eligible: true, to: 3, fullDays: 5 });

		const raised = habits.goal('raise-if-eligible');
		expect(raised).toMatchObject({
			raised: true,
			effectiveFrom: '2026-11-22',
			goal: 3,
			goalToday: 2
		});
		expect(habits.status().bar.goal).toBe(2);
		expect(habits.status('--date', '2026-11-22').bar.goal).toBe(3);
		expect(habits.goal('raise-if-eligible').raised).toBe(false);
	});

	it('never offers a raise with auto-raise off', () => {
		const habits = mock();
		habits.goal('auto', 'off');
		expect(habits.status().goalRaise.eligible).toBe(false);
	});
});

describe('habits browser mock: history', () => {
	it('summarises full, logged and calendar days over the range', () => {
		const history = mock().history('--from', '2026-11-16');
		expect(history).toMatchObject({ from: '2026-11-16', to: TODAY, today: TODAY });
		expect(history.summary).toEqual({ fullDays: 1, loggedDays: 4, calendarDays: 6 });
		expect(history.days.map((d) => [d.state, d.ratio])).toEqual([
			['full', 1],
			['partial', 1 / 3],
			['none', 0],
			['nodata', 0],
			['nodata', 0],
			['partial', 2 / 3]
		]);
	});

	it('rates bar habits over logged days and usual habits by their misses', () => {
		const byName = Object.fromEntries(
			mock()
				.history('--from', '2026-11-16')
				.habits.map((h) => [h.name, h])
		);
		expect(byName.A).toEqual({ name: 'A', kind: 'daily', done: 3, logged: 4, rate: 0.75 });
		expect(byName.W).toEqual({
			name: 'W',
			kind: 'weekly',
			done: 2,
			logged: 4,
			rate: 0.5,
			weeks: [{ isoWeek: '2026-W47', done: 2, target: 3, met: false }]
		});
		expect(byName.U).toEqual({
			name: 'U',
			kind: 'usual',
			done: 5,
			logged: 4,
			rate: 1 - 1 / 6,
			misses: 1
		});
	});

	it('defaults to the 18 ISO weeks ending this week', () => {
		const history = mock().history();
		expect(history.from).toBe('2026-07-20');
		expect(history.days).toHaveLength(17 * 7 + 6);
	});
});

describe('habits browser mock: sample vault and storage', () => {
	it('starts the preview at 3 of 4 with Floss stopped', () => {
		const habits = mock(sampleVault(TODAY));
		const status = habits.status();
		expect(status.bar).toEqual({ done: 3, goal: 4, full: false, extra: 0 });
		expect(status.habits.map((h) => h.name)).toEqual([
			'Up Before 8',
			'Read 20 Pages',
			'Run/Workout',
			"Don't Snooze",
			'Stretch',
			'Drink Water'
		]);
		expect(status.archived.map((h) => h.name)).toEqual(['Floss']);
		expect(habits.history().summary.loggedDays).toBeGreaterThan(60);
	});

	it('keeps changes across a reload from the same storage', () => {
		const storage = memoryStorage();
		mock(fixture(), storage).toggle('B');
		const reloaded = mock(fixture(), storage);
		expect(habit(reloaded.status(), 'B').value).toBe(true);
	});

	it('reports no streak anywhere', () => {
		const habits = mock(sampleVault(TODAY));
		const outputs = [
			habits.status(),
			habits.toggle('Stretch'),
			habits.history(),
			habits.goal(),
			habits.goal('set', '3'),
			habits.change('add', 'Journal', '--today'),
			habits.change('archive', 'Journal'),
			habits.run(['doctor'])
		];
		expect(JSON.stringify(outputs)).not.toMatch(/streak/i);
	});
});

describe('pluginManager on desktop', () => {
	const shipped = pluginState.registry;
	const commands = () => tauri.calls.map((c) => [c.command, c.args.pluginId]);

	beforeEach(() => {
		tauri.on = true;
		tauri.installed.clear();
		tauri.calls = [];
		pluginState.registry = shipped;
		pluginState.statuses = {};
		pluginState.error = null;
		pluginManager.resetInstall();
		vaultState.adapter = new MemoryVaultAdapter({}, 'Vault');
		vaultState.hasObsidian = true;
	});

	it('asks Rust only about available entries and gives coming-soon ones a not-installed status', async () => {
		await pluginManager.refresh();

		expect(commands()).toEqual([['plugin_status', 'lull-habits']]);
		expect(pluginState.statuses['lull-focus']).toEqual({
			id: 'lull-focus',
			installed: false,
			binaryPath: null,
			version: null,
			configuredVault: null,
			omarchyAvailable: false,
			omarchyPluginInstalled: false,
			platform: 'other'
		});
		expect(Object.keys(pluginState.statuses).sort()).toEqual([
			'lull-assistant',
			'lull-focus',
			'lull-habits',
			'lull-node-setup'
		]);
		expect(pluginState.error).toBeNull();
	});

	it('keeps the Habits flag in step with what Rust reports', async () => {
		tauri.installed.add('lull-habits');
		await pluginManager.refresh();
		expect(uiState.habitsInstalled).toBe(true);

		tauri.installed.clear();
		await pluginManager.refresh();
		expect(uiState.habitsInstalled).toBe(false);
	});

	it('refuses to install a coming-soon entry without calling Rust', async () => {
		await pluginManager.install('lull-focus');

		expect(tauri.calls).toEqual([]);
		expect(pluginState.error).toBe('Lull Focus is not available to install yet.');
		expect(pluginState.installPhase).toBe('idle');
		expect(pluginState.installingId).toBeNull();
	});

	it('installs and uninstalls any available entry, not only Habits', async () => {
		const notes: PluginManifest = {
			id: 'lull-notes',
			name: 'Lull Notes',
			kind: 'app',
			category: 'productivity',
			availability: 'available',
			author: 'lull-software',
			repo: 'lull-software/lull-notes',
			summary: '',
			adds: [],
			writes: [],
			permissions: { reads: [], writes: [], network: [], system: [] },
			binaryName: 'notes',
			assets: {}
		};
		pluginState.registry = { schemaVersion: 2, plugins: [...shipped.plugins, notes] };

		await pluginManager.install('lull-notes');
		expect(pluginState.installPhase).toBe('done');
		expect(pluginState.statuses['lull-notes'].installed).toBe(true);
		expect(tauri.calls[0]).toMatchObject({
			command: 'plugin_install',
			args: { pluginId: 'lull-notes', vaultPath: 'memory://vault' }
		});

		expect(await pluginManager.uninstall('lull-notes')).toBe(true);
		expect(pluginState.statuses['lull-notes'].installed).toBe(false);
	});

	it('refuses to install Lull Habits in a standalone Lull folder without .obsidian', async () => {
		vaultState.hasObsidian = false;

		await pluginManager.install('lull-habits');

		expect(tauri.calls).toEqual([]);
		expect(pluginState.error).toBe(HABITS_NEEDS_OBSIDIAN);
		expect(pluginState.installPhase).toBe('idle');
		expect(pluginState.installingId).toBeNull();
	});

	it('keeps browser preview installs in memory when localStorage.setItem throws', async () => {
		tauri.on = false;
		const brokenStorage: Storage = {
			length: 0,
			clear: () => {},
			getItem: () => null,
			key: () => null,
			removeItem: () => {},
			setItem: () => {
				throw new Error('QuotaExceededError');
			}
		};
		vi.stubGlobal('localStorage', brokenStorage);
		try {
			await pluginManager.install('lull-habits');
			expect(pluginState.installPhase).toBe('done');
			expect(pluginState.statuses['lull-habits'].installed).toBe(true);

			await pluginManager.refresh();
			expect(pluginState.statuses['lull-habits'].installed).toBe(true);

			expect(await pluginManager.uninstall('lull-habits')).toBe(true);
			expect(pluginState.statuses['lull-habits'].installed).toBe(false);
		} finally {
			vi.unstubAllGlobals();
		}
	});
});
