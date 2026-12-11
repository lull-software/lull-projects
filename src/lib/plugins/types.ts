export type PluginKind = 'app' | 'plugin' | 'device-setup';

export type PluginCategory = 'productivity' | 'assistant' | 'devices';

export type PluginAvailability = 'available' | 'coming-soon';

export interface PluginPermissions {
	reads: string[];
	writes: string[];
	network: string[];
	system: string[];
}

export interface PluginManifest {
	id: string;
	name: string;
	kind: PluginKind;
	category: PluginCategory;
	availability: PluginAvailability;
	author: string;
	repo: string;
	summary: string;
	adds: string[];
	writes: string[];
	permissions: PluginPermissions;
	binaryName?: string;
	configSubdir?: string;
	initArgs?: string[];
	allowedSubcommands?: string[];
	omarchyPluginUrl?: string;
	omarchyPluginId?: string;
	assets?: Record<string, string>;
}

export interface PluginRegistry {
	schemaVersion: number;
	plugins: PluginManifest[];
}

export type PluginPlatform = 'linux' | 'macos' | 'windows' | 'other';

export interface PluginStatus {
	id: string;
	installed: boolean;
	binaryPath: string | null;
	version: string | null;
	configuredVault: string | null;
	omarchyAvailable: boolean;
	omarchyPluginInstalled: boolean;
	platform: PluginPlatform;
}

export interface PluginInstallResult {
	status: PluginStatus;
	needsVaultConfirm: boolean;
	existingVault: string | null;
}

export type InstallStepId = 'download' | 'verify' | 'place' | 'init' | 'omarchy';

export type InstallStepStatus = 'running' | 'done' | 'skipped' | 'error';

export interface InstallProgressEvent {
	pluginId: string;
	step: InstallStepId;
	status: InstallStepStatus;
	detail: string;
}

export type HabitKind = 'daily' | 'weekly' | 'usual';

export type DayState = 'full' | 'partial' | 'none' | 'nodata';

export type NoteState = 'ok' | 'missing' | 'malformed';

export interface BarState {
	done: number;
	goal: number;
	full: boolean;
	extra: number;
}

export interface WeekProgress {
	done: number;
	target: number;
	met: boolean;
}

export interface HabitItem {
	name: string;
	kind: HabitKind;
	icon: string | null;
	value: boolean | null;
	done: boolean;
	countsTowardBar: boolean;
	times?: number;
	week?: WeekProgress;
	assumed?: true;
}

export interface ArchivedHabit {
	name: string;
	kind: HabitKind;
	times?: number;
	icon: string | null;
}

export interface WeekDay {
	date: string;
	done: number;
	goal: number;
	full: boolean;
	state: DayState;
}

export interface GoalRaise {
	eligible: boolean;
	to: number | null;
	fullDays: number;
}

export interface HabitWarning {
	code: string;
	message: string;
	habit?: string;
	path?: string;
}

export interface HabitsStatus {
	vaultPath: string;
	vaultName: string;
	date: string;
	today: string;
	isoWeek: string;
	noteExists: boolean;
	notePath: string;
	noteState: NoteState;
	bar: BarState;
	habits: HabitItem[];
	archived: ArchivedHabit[];
	week: WeekDay[];
	goalRaise: GoalRaise;
	warnings: HabitWarning[];
}

export interface HistoryDay {
	date: string;
	state: DayState;
	done: number;
	goal: number;
	ratio: number;
}

export interface HistoryWeek {
	isoWeek: string;
	done: number;
	target: number;
	met: boolean;
}

export interface HistoryHabit {
	name: string;
	kind: HabitKind;
	done: number;
	logged: number;
	rate: number | null;
	weeks?: HistoryWeek[];
	misses?: number;
}

export interface GoalPeriod {
	from: string;
	goal: number;
}

export interface HabitsHistory {
	from: string;
	to: string;
	today: string;
	days: HistoryDay[];
	summary: { fullDays: number; loggedDays: number; calendarDays: number };
	habits: HistoryHabit[];
	goalHistory: GoalPeriod[];
	warnings: HabitWarning[];
}

export interface GoalInfo {
	goal: number;
	goalToday: number;
	autoRaise: boolean;
	barHabits: number;
	history: GoalPeriod[];
	raise: GoalRaise;
	warnings: HabitWarning[];
	raised?: boolean;
	effectiveFrom?: string;
}

export interface Habit {
	name: string;
	kind: HabitKind;
	times?: number;
	icon: string | null;
	default: boolean;
}

export interface DoctorReport {
	ok: boolean;
	vault: string;
	settings: { folder: string; format: string; template: string | null };
	habits: Habit[];
	notes: number;
	warnings: HabitWarning[];
}

export interface ChangeResult {
	changed: string[];
	journalId: string | null;
	warnings: HabitWarning[];
	status: HabitsStatus;
}

export interface HabitsErrorDetail {
	code: string;
	message: string;
	path?: string;
	habit?: string;
	tags?: string[];
	notePath?: string;
	noteRelPath?: string;
}
