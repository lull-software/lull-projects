import { vaultManager, vaultState } from '$lib/managers/VaultManager.svelte';
import { todayYMD } from '$lib/stores/taskFilters';
import { isTauri } from '$lib/vault/adapter.tauri';
import {
	createHabitsMock,
	HabitsCliError,
	sampleVault,
	type HabitsMock
} from './habitsBrowserMock';
import type {
	ChangeResult,
	DoctorReport,
	GoalInfo,
	HabitItem,
	HabitKind,
	HabitsErrorDetail,
	HabitsHistory,
	HabitsStatus
} from './types';

export interface TemplateBlock {
	date: string;
	message: string;
	noteRelPath: string;
}

export interface HabitDraft {
	name: string;
	kind: HabitKind;
	times?: number;
	icon?: string;
	today?: boolean;
}

export function kindLabel(habit: { kind: HabitKind; times?: number }): string {
	return habit.kind === 'weekly' ? `${habit.times ?? 1}× a week` : habit.kind;
}

export function progressLabel(habit: HabitItem): string | null {
	if (habit.week) return `${habit.week.done} of ${habit.week.target} this week`;
	return habit.kind === 'usual' ? 'usual' : null;
}

export function vaultRelative(status: HabitsStatus): string {
	return status.notePath.slice(status.vaultPath.length + 1);
}

export const habitsState = $state({
	status: null as HabitsStatus | null,
	viewed: null as HabitsStatus | null,
	history: null as HabitsHistory | null,
	goal: null as GoalInfo | null,
	doctor: null as DoctorReport | null,
	isLoading: false,
	error: null as string | null,
	busyHabit: null as string | null,
	watching: false,
	templateBlocked: null as TemplateBlock | null
});

let loadedFor: string | null = null;
let stopWatch: (() => void) | null = null;
let mock: HabitsMock | null = null;

const MOCK_STORAGE = (): Storage | null => {
	try {
		return localStorage;
	} catch {
		return null;
	}
};

async function run<T>(args: string[]): Promise<T> {
	if (isTauri()) {
		const { invoke } = await import('@tauri-apps/api/core');
		return invoke<T>('habits_run', { args, vaultPath: loadedFor });
	}
	mock ??= createHabitsMock({
		storage: MOCK_STORAGE(),
		state: sampleVault(todayYMD(), vaultState.adapter?.name)
	});
	return mock.run(args) as T;
}

function errorDetail(error: unknown): HabitsErrorDetail {
	if (error instanceof HabitsCliError) return error.detail;
	const raw = error instanceof Error ? error.message : String(error);
	if (raw.startsWith('{')) {
		try {
			const parsed = JSON.parse(raw) as Partial<HabitsErrorDetail>;
			if (typeof parsed.code === 'string' && typeof parsed.message === 'string') {
				return parsed as HabitsErrorDetail;
			}
		} catch {
			return { code: 'error', message: raw };
		}
	}
	return { code: 'error', message: raw };
}

function fail(error: unknown): null {
	habitsState.error = errorDetail(error).message;
	return null;
}

function statusOn(date: string): HabitsStatus | null {
	if (habitsState.viewed?.date === date) return habitsState.viewed;
	return habitsState.status?.date === date ? habitsState.status : null;
}

async function watch(vault: string): Promise<void> {
	const [{ invoke }, { listen }] = await Promise.all([
		import('@tauri-apps/api/core'),
		import('@tauri-apps/api/event')
	]);
	const offStatus = await listen<HabitsStatus>('habits-status', (event) => {
		if (loadedFor !== vault) return;
		habitsState.status = event.payload;
		if (habitsState.history) void habitsManager.loadHistory();
	});
	const offError = await listen<HabitsErrorDetail>('habits-watch-error', (event) => {
		if (loadedFor !== vault) return;
		habitsState.error = event.payload.message;
		if (event.payload.code === 'watch_exited') habitsState.watching = false;
	});
	const stop = () => {
		offStatus();
		offError();
		void invoke('habits_watch_stop');
	};
	if (loadedFor !== vault) return stop();
	stopWatch = stop;
	await invoke('habits_watch_start', { vaultPath: vault });
	habitsState.watching = true;
}

async function reloadAfterChange(status?: HabitsStatus): Promise<void> {
	const [today, viewed, history, goal, doctor] = await Promise.all([
		status ?? run<HabitsStatus>(['status']),
		habitsState.viewed && run<HabitsStatus>(['status', '--date', habitsState.viewed.date]),
		habitsState.history && run<HabitsHistory>(['history']),
		habitsState.goal && run<GoalInfo>(['goal']),
		habitsState.doctor && run<DoctorReport>(['doctor'])
	]);
	habitsState.status = today;
	if (viewed) habitsState.viewed = viewed;
	if (history) habitsState.history = history;
	if (goal) habitsState.goal = goal;
	if (doctor) habitsState.doctor = doctor;
}

export const habitsManager = {
	async ensure(): Promise<void> {
		const vault = vaultState.adapter?.root ?? null;
		if (vault === null || vault === loadedFor) return;
		this.stop();
		loadedFor = vault;
		habitsState.isLoading = true;
		try {
			const status = await run<HabitsStatus>(['status']);
			if (loadedFor !== vault) return;
			habitsState.status = status;
			if (isTauri()) await watch(vault);
		} catch (error) {
			if (loadedFor === vault) fail(error);
		} finally {
			if (loadedFor === vault) habitsState.isLoading = false;
		}
	},

	stop(): void {
		loadedFor = null;
		stopWatch?.();
		stopWatch = null;
		Object.assign(habitsState, {
			status: null,
			viewed: null,
			history: null,
			goal: null,
			doctor: null,
			isLoading: false,
			error: null,
			busyHabit: null,
			watching: false,
			templateBlocked: null
		});
	},

	restart(): Promise<void> {
		this.stop();
		return this.ensure();
	},

	async view(date: string | null): Promise<void> {
		habitsState.templateBlocked = null;
		if (date === null || date === habitsState.status?.today) {
			habitsState.viewed = null;
			return;
		}
		try {
			habitsState.viewed = await run<HabitsStatus>(['status', '--date', date]);
		} catch (error) {
			fail(error);
		}
	},

	async toggle(name: string, date?: string): Promise<void> {
		const today = habitsState.status?.today ?? todayYMD();
		const day = date ?? today;
		habitsState.busyHabit = name;
		habitsState.templateBlocked = null;
		try {
			const status = await run<HabitsStatus>(
				day === today ? ['toggle', name] : ['toggle', name, '--date', day]
			);
			if (day === today) {
				habitsState.status = status;
			} else {
				habitsState.viewed = status;
				habitsState.status = await run<HabitsStatus>(['status']);
			}
		} catch (error) {
			const detail = errorDetail(error);
			const status = statusOn(day);
			if (detail.code !== 'template_unsupported') return void fail(error);
			const relPath =
				detail.noteRelPath ?? (status ? vaultRelative(status).replace(/\.md$/i, '') : null);
			if (relPath === null) return void fail(error);
			habitsState.templateBlocked = { date: day, message: detail.message, noteRelPath: relPath };
		} finally {
			habitsState.busyHabit = null;
		}
	},

	openBlockedNote(): Promise<void> {
		const block = habitsState.templateBlocked;
		return block ? vaultManager.openInObsidian(block.noteRelPath) : Promise.resolve();
	},

	async loadHistory(): Promise<void> {
		try {
			habitsState.history = await run<HabitsHistory>(['history']);
		} catch (error) {
			fail(error);
		}
	},

	async loadGoal(): Promise<void> {
		try {
			habitsState.goal = await run<GoalInfo>(['goal']);
		} catch (error) {
			fail(error);
		}
	},

	async loadDoctor(): Promise<void> {
		try {
			habitsState.doctor = await run<DoctorReport>(['doctor']);
		} catch (error) {
			fail(error);
		}
	},

	setGoal(goal: number): Promise<GoalInfo | null> {
		return this.changeGoal(['goal', 'set', String(goal)]);
	},

	setAutoRaise(on: boolean): Promise<GoalInfo | null> {
		return this.changeGoal(['goal', 'auto', on ? 'on' : 'off']);
	},

	raiseGoalIfEligible(): Promise<GoalInfo | null> {
		return this.changeGoal(['goal', 'raise-if-eligible']);
	},

	async changeGoal(args: string[]): Promise<GoalInfo | null> {
		habitsState.error = null;
		try {
			const info = await run<GoalInfo>(args);
			habitsState.goal = info;
			await reloadAfterChange();
			return info;
		} catch (error) {
			return fail(error);
		}
	},

	add(draft: HabitDraft): Promise<{ result: ChangeResult | null; error: string | null }> {
		const args = ['add', draft.name, '--kind', draft.kind];
		if (draft.kind === 'weekly' && draft.times) args.push('--times', String(draft.times));
		if (draft.icon) args.push('--icon', draft.icon);
		if (draft.today) args.push('--today');
		return this.changeLocal(args, draft.name);
	},

	update(
		name: string,
		edit: { kind: HabitKind; times?: number; icon: string }
	): Promise<{ result: ChangeResult | null; error: string | null }> {
		const args = ['set', name, '--kind', edit.kind, '--icon', edit.icon];
		if (edit.kind === 'weekly' && edit.times) args.push('--times', String(edit.times));
		return this.changeLocal(args, name);
	},

	reorder(names: string[]): Promise<ChangeResult | null> {
		return this.change(['reorder', ...names], null);
	},

	archive(name: string): Promise<ChangeResult | null> {
		return this.change(['archive', name], name);
	},

	unarchive(name: string): Promise<ChangeResult | null> {
		return this.change(['unarchive', name], name);
	},

	async changeLocal(
		args: string[],
		habit: string | null
	): Promise<{ result: ChangeResult | null; error: string | null }> {
		habitsState.busyHabit = habit;
		try {
			const result = await run<ChangeResult>(args);
			await reloadAfterChange(result.status);
			return { result, error: null };
		} catch (error) {
			return { result: null, error: errorDetail(error).message };
		} finally {
			habitsState.busyHabit = null;
		}
	},

	async change(args: string[], habit: string | null): Promise<ChangeResult | null> {
		habitsState.error = null;
		const { result, error } = await this.changeLocal(args, habit);
		if (error) habitsState.error = error;
		return result;
	}
};
