import type {
	ArchivedHabit,
	ChangeResult,
	DoctorReport,
	GoalInfo,
	GoalPeriod,
	GoalRaise,
	HabitItem,
	HabitKind,
	HabitsErrorDetail,
	HabitsHistory,
	HabitsStatus,
	HistoryHabit,
	WeekDay,
	WeekProgress
} from './types';

export class HabitsCliError extends Error {
	readonly detail: HabitsErrorDetail;

	constructor(detail: HabitsErrorDetail) {
		super(detail.message);
		this.name = 'HabitsCliError';
		this.detail = detail;
	}
}

interface MockHabit {
	name: string;
	kind: HabitKind;
	times?: number;
	icon: string | null;
	archived: boolean;
}

export interface MockVault {
	vaultPath: string;
	vaultName: string;
	goal: number;
	autoRaise: boolean;
	goalHistory: GoalPeriod[];
	habits: MockHabit[];
	notes: Record<string, Record<string, boolean>>;
}

export interface HabitsMockOptions {
	today?: () => string;
	storage?: Storage | null;
	state?: MockVault;
}

export const HABITS_MOCK_STORAGE_KEY = 'lull-pm.habits.mock';

const DAY_MS = 86_400_000;

function dayNumber(ymd: string): number {
	const [y, m, d] = ymd.split('-').map(Number);
	return Date.UTC(y, m - 1, d) / DAY_MS;
}

function fromDayNumber(n: number): string {
	return new Date(n * DAY_MS).toISOString().slice(0, 10);
}

export function addDays(ymd: string, days: number): string {
	return fromDayNumber(dayNumber(ymd) + days);
}

export function weekdayIndex(ymd: string): number {
	return (new Date(dayNumber(ymd) * DAY_MS).getUTCDay() + 6) % 7;
}

export function weekStart(ymd: string): string {
	return addDays(ymd, -weekdayIndex(ymd));
}

export function isoWeek(ymd: string): string {
	const thursday = addDays(weekStart(ymd), 3);
	const year = thursday.slice(0, 4);
	const week = Math.floor((dayNumber(thursday) - dayNumber(`${year}-01-01`)) / 7) + 1;
	return `${year}-W${String(week).padStart(2, '0')}`;
}

function dateRange(from: string, to: string): string[] {
	const out: string[] = [];
	for (let n = dayNumber(from); n <= dayNumber(to); n++) out.push(fromDayNumber(n));
	return out;
}

function localToday(): string {
	const now = new Date();
	const pad = (n: number) => String(n).padStart(2, '0');
	return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

const isBarKind = (kind: HabitKind) => kind !== 'usual';
const templateDefault = (kind: HabitKind) => kind === 'usual';
const isDone = (kind: HabitKind, value: boolean | null) =>
	kind === 'usual' ? value !== false : value === true;

const active = (v: MockVault) => v.habits.filter((h) => !h.archived);
const barHabits = (v: MockVault) => active(v).filter((h) => isBarKind(h.kind));
const valueOn = (v: MockVault, date: string, name: string): boolean | null =>
	v.notes[date]?.[name] ?? null;

function goalOn(v: MockVault, date: string): number {
	const history = v.goalHistory;
	if (history.length === 0) return v.goal;
	return (history.findLast((c) => c.from <= date) ?? history[0]).goal;
}

function cappedGoal(v: MockVault, date: string): number {
	return Math.max(1, Math.min(goalOn(v, date), barHabits(v).length));
}

function hasData(v: MockVault, date: string, today: string): boolean {
	const note = v.notes[date];
	if (!note) return false;
	if (date >= today) return true;
	return active(v).some(
		(h) => (note[h.name] ?? templateDefault(h.kind)) !== templateDefault(h.kind)
	);
}

function daySummary(v: MockVault, date: string, today: string): WeekDay {
	const goal = cappedGoal(v, date);
	if (!hasData(v, date, today)) return { date, done: 0, goal, full: false, state: 'nodata' };
	const done = barHabits(v).filter((h) => valueOn(v, date, h.name) === true).length;
	const full = done >= goal;
	return { date, done, goal, full, state: full ? 'full' : done > 0 ? 'partial' : 'none' };
}

function weekProgress(v: MockVault, habit: MockHabit, monday: string): WeekProgress {
	const done = dateRange(monday, addDays(monday, 6)).filter(
		(d) => valueOn(v, d, habit.name) === true
	).length;
	const target = habit.times ?? 1;
	return { done, target, met: done >= target };
}

function goalRaise(v: MockVault, today: string): GoalRaise {
	let fullDays = 0;
	for (let i = 1; i <= 7; i++) if (daySummary(v, addDays(today, -i), today).full) fullDays++;
	const last = v.goalHistory.at(-1);
	const lastChangeOk = !last || addDays(last.from, 7) <= today;
	const eligible = v.autoRaise && fullDays >= 5 && lastChangeOk && v.goal < barHabits(v).length;
	return { eligible, to: eligible ? v.goal + 1 : null, fullDays };
}

function status(v: MockVault, date: string, today: string): HabitsStatus {
	const monday = weekStart(date);
	const habits = active(v).map((h): HabitItem => {
		const value = valueOn(v, date, h.name);
		const done = isDone(h.kind, value);
		const item: HabitItem = {
			name: h.name,
			kind: h.kind,
			icon: h.icon,
			value,
			done,
			countsTowardBar: isBarKind(h.kind)
		};
		if (h.kind === 'weekly') {
			item.times = h.times ?? 1;
			item.week = weekProgress(v, h, monday);
		}
		if (h.kind === 'usual' && value === null && done) item.assumed = true;
		return item;
	});
	const done = habits.filter((h) => h.countsTowardBar && h.done).length;
	const goal = cappedGoal(v, date);
	return {
		vaultPath: v.vaultPath,
		vaultName: v.vaultName,
		date,
		today,
		isoWeek: isoWeek(date),
		noteExists: date in v.notes,
		notePath: `${v.vaultPath}/Daily Notes/${date}.md`,
		noteState: date in v.notes ? 'ok' : 'missing',
		bar: { done, goal, full: done >= goal, extra: Math.max(0, done - goal) },
		habits,
		archived: v.habits
			.filter((h) => h.archived)
			.map((h): ArchivedHabit => ({
				name: h.name,
				kind: h.kind,
				...(h.kind === 'weekly' ? { times: h.times ?? 1 } : {}),
				icon: h.icon
			})),
		week: dateRange(monday, addDays(monday, 6)).map((d) => daySummary(v, d, today)),
		goalRaise: goalRaise(v, today),
		warnings: []
	};
}

function history(
	v: MockVault,
	today: string,
	range: { from?: string; to?: string; weeks?: number }
): HabitsHistory {
	const to = range.to ?? today;
	const weeks = Math.max(1, range.weeks ?? 18);
	const from = range.from ?? addDays(weekStart(to), -7 * (weeks - 1));
	if (from > to) fail('invalid_argument', '--from must not be after --to');

	const days = dateRange(from, to).map((d) => {
		const s = daySummary(v, d, today);
		return {
			date: d,
			state: s.state,
			done: s.done,
			goal: s.goal,
			ratio: s.goal === 0 ? 0 : Math.min(1, s.done / s.goal)
		};
	});
	const loggedDays = days.filter((d) => d.state !== 'nodata').length;

	const habits = active(v).map((h): HistoryHabit => {
		if (h.kind === 'usual') {
			const considered = dateRange(from, to < today ? to : today);
			const misses = considered.filter((d) => valueOn(v, d, h.name) === false).length;
			return {
				name: h.name,
				kind: h.kind,
				done: considered.length - misses,
				logged: loggedDays,
				rate: considered.length > 0 ? 1 - misses / considered.length : null,
				misses
			};
		}
		const done = days.filter(
			(d) => d.state !== 'nodata' && valueOn(v, d.date, h.name) === true
		).length;
		const out: HistoryHabit = {
			name: h.name,
			kind: h.kind,
			done,
			logged: loggedDays,
			rate: loggedDays > 0 ? done / loggedDays : null
		};
		if (h.kind === 'weekly') {
			out.weeks = [];
			for (let w = weekStart(from); w <= to; w = addDays(w, 7)) {
				out.weeks.push({ isoWeek: isoWeek(w), ...weekProgress(v, h, w) });
			}
		}
		return out;
	});

	return {
		from,
		to,
		today,
		days,
		summary: {
			fullDays: days.filter((d) => d.state === 'full').length,
			loggedDays,
			calendarDays: days.length
		},
		habits,
		goalHistory: v.goalHistory.map((c) => ({ ...c })),
		warnings: []
	};
}

function goalInfo(v: MockVault, today: string): GoalInfo {
	const bar = barHabits(v).length;
	return {
		goal: v.goal,
		goalToday: cappedGoal(v, today),
		autoRaise: v.autoRaise,
		barHabits: bar,
		history: v.goalHistory.map((c) => ({ ...c })),
		raise: goalRaise(v, today),
		warnings:
			v.goal > bar
				? [
						{
							code: 'goal_capped',
							message: `the goal (${v.goal}) is higher than the number of bar habits (${bar}); it is capped`
						}
					]
				: []
	};
}

function setGoalFrom(v: MockVault, from: string, goal: number): void {
	v.goalHistory = [...v.goalHistory.filter((c) => c.from < from), { from, goal }];
	v.goal = goal;
}

function fail(code: string, message: string, extra: Partial<HabitsErrorDetail> = {}): never {
	throw new HabitsCliError({ code, message, ...extra });
}

function resolve(v: MockVault, input: string, archived: boolean): MockHabit {
	const pool = v.habits.filter((h) => h.archived === archived);
	const exact = pool.find((h) => h.name === input);
	if (exact) return exact;
	const hits = pool.filter((h) => h.name.toLowerCase() === input.toLowerCase());
	if (hits.length === 1) return hits[0];
	return fail('habit_not_found', `unknown habit: ${input}`, { habit: input });
}

function parseKind(raw: string | undefined): HabitKind | undefined {
	if (raw === undefined) return undefined;
	if (raw === 'daily' || raw === 'weekly' || raw === 'usual') return raw;
	return fail('invalid_argument', `unknown kind: ${raw} (daily, weekly or usual)`);
}

function parseTimes(raw: string | undefined): number | undefined {
	if (raw === undefined) return undefined;
	const times = Number(raw);
	if (!Number.isInteger(times) || times < 1 || times > 7) {
		fail('invalid_argument', 'weekly habits take --times 1..7');
	}
	return times;
}

const VALUE_FLAGS = new Set([
	'--vault',
	'--date',
	'--set',
	'--weeks',
	'--from',
	'--to',
	'--kind',
	'--times',
	'--icon'
]);

function parseArgs(args: readonly string[]) {
	const positional: string[] = [];
	const flags = new Map<string, string>();
	for (let i = 0; i < args.length; i++) {
		const arg = args[i];
		if (VALUE_FLAGS.has(arg)) {
			const value = args[++i];
			if (value === undefined) fail('invalid_arguments', `${arg} needs a value`);
			flags.set(arg, value);
		} else if (arg.startsWith('--')) {
			flags.set(arg, 'true');
		} else {
			positional.push(arg);
		}
	}
	return { positional, flags };
}

export interface HabitsMock {
	run(args: readonly string[]): unknown;
}

export function createHabitsMock(options: HabitsMockOptions = {}): HabitsMock {
	const today = options.today ?? localToday;
	const storage = options.storage ?? null;
	const v: MockVault = load(storage) ?? options.state ?? sampleVault(today());
	let journal = 0;

	function save() {
		try {
			storage?.setItem(HABITS_MOCK_STORAGE_KEY, JSON.stringify(v));
		} catch {
			// A full or blocked storage only costs persistence across reloads.
		}
	}

	function changed(files: string[]): ChangeResult {
		save();
		const paths = files.map((f) => `${v.vaultPath}/${f}`);
		return {
			changed: paths,
			journalId: paths.length > 1 ? `${today().replaceAll('-', '')}T120000-mock${++journal}` : null,
			warnings: [],
			status: status(v, today(), today())
		};
	}

	const TEMPLATE = 'Templates/Daily Note.md';
	const HABITS_FILE = 'Habits.md';
	const TYPES = '.obsidian/types.json';

	function run(args: readonly string[]): unknown {
		const parsed = parseArgs(args);
		const [sub, ...positional] = parsed.positional;
		const flags = parsed.flags;
		const date = flags.get('--date') ?? today();

		switch (sub) {
			case 'status':
				return status(v, date, today());

			case 'toggle': {
				const habit = resolve(v, positional.join(' '), false);
				v.notes[date] ??= Object.fromEntries(
					active(v).map((h) => [h.name, templateDefault(h.kind)])
				);
				const set = flags.get('--set');
				const current = v.notes[date][habit.name] ?? null;
				v.notes[date][habit.name] =
					set === undefined ? !isDone(habit.kind, current) : set === 'true';
				save();
				return status(v, date, today());
			}

			case 'history':
				return history(v, today(), {
					from: flags.get('--from'),
					to: flags.get('--to'),
					weeks: flags.has('--weeks') ? Number(flags.get('--weeks')) : undefined
				});

			case 'add': {
				const name = positional.join(' ').trim();
				if (name === '') fail('invalid_argument', 'a habit needs a name');
				if (v.habits.some((h) => h.name.toLowerCase() === name.toLowerCase())) {
					fail('duplicate_habit', `a habit or property named "${name}" already exists`, {
						habit: name
					});
				}
				const kind = parseKind(flags.get('--kind')) ?? 'daily';
				const times = parseTimes(flags.get('--times'));
				if (kind === 'weekly' && times === undefined) {
					fail('invalid_argument', 'weekly habits take --times 1..7');
				}
				v.habits.push({
					name,
					kind,
					...(kind === 'weekly' ? { times } : {}),
					icon: flags.get('--icon') || null,
					archived: false
				});
				const todayNote = v.notes[today()];
				if (flags.has('--today') && todayNote) todayNote[name] = templateDefault(kind);
				return changed([TEMPLATE, HABITS_FILE, TYPES]);
			}

			case 'set': {
				const habit = resolve(v, positional.join(' '), false);
				const kind = parseKind(flags.get('--kind')) ?? habit.kind;
				const times = parseTimes(flags.get('--times')) ?? habit.times;
				if (kind === 'weekly' && times === undefined) {
					fail('invalid_argument', 'weekly habits take --times 1..7');
				}
				const flipsDefault = templateDefault(kind) !== templateDefault(habit.kind);
				habit.kind = kind;
				if (kind === 'weekly') habit.times = times;
				else delete habit.times;
				const icon = flags.get('--icon');
				if (icon !== undefined) habit.icon = icon === '' ? null : icon;
				return changed(flipsDefault ? [TEMPLATE, HABITS_FILE] : [HABITS_FILE]);
			}

			case 'reorder': {
				const named = positional.map((name) => resolve(v, name, false));
				v.habits = [...named, ...v.habits.filter((h) => !named.includes(h))];
				return changed([HABITS_FILE]);
			}

			case 'archive':
				resolve(v, positional.join(' '), false).archived = true;
				return changed([TEMPLATE, HABITS_FILE]);

			case 'unarchive':
				resolve(v, positional.join(' '), true).archived = false;
				return changed([TEMPLATE, HABITS_FILE]);

			case 'goal':
				return goal(positional, flags);

			case 'doctor':
				return doctor();

			default:
				return fail('invalid_arguments', `unknown command: ${sub ?? ''}`);
		}
	}

	function goal(positional: string[], flags: Map<string, string>): GoalInfo {
		const [action = 'show', value] = positional;
		const now = today();
		switch (action) {
			case 'show':
				return goalInfo(v, now);
			case 'set': {
				const n = Number(value);
				if (!Number.isInteger(n) || n < 1) fail('invalid_argument', 'the goal must be at least 1');
				const from = flags.get('--date') ?? now;
				setGoalFrom(v, from, n);
				save();
				return { ...goalInfo(v, now), effectiveFrom: from };
			}
			case 'auto':
				if (value !== 'on' && value !== 'off') fail('invalid_arguments', 'goal auto takes on|off');
				v.autoRaise = value === 'on';
				save();
				return goalInfo(v, now);
			case 'raise-if-eligible': {
				const info = goalInfo(v, now);
				if (!info.raise.eligible || info.raise.to === null) return { ...info, raised: false };
				const from = addDays(now, 1);
				setGoalFrom(v, from, info.raise.to);
				save();
				return { ...goalInfo(v, now), raised: true, effectiveFrom: from };
			}
			default:
				return fail('invalid_arguments', `unknown goal action: ${action}`);
		}
	}

	function doctor(): DoctorReport {
		const warnings =
			barHabits(v).length === 0
				? [{ code: 'no_bar_habits', message: 'no daily or weekly habits, so the bar is empty' }]
				: [];
		return {
			ok: warnings.length === 0,
			vault: v.vaultPath,
			settings: { folder: 'Daily Notes', format: 'YYYY-MM-DD', template: TEMPLATE },
			habits: active(v).map((h) => ({
				name: h.name,
				kind: h.kind,
				...(h.kind === 'weekly' ? { times: h.times ?? 1 } : {}),
				icon: h.icon,
				default: templateDefault(h.kind)
			})),
			notes: Object.keys(v.notes).length,
			warnings
		};
	}

	return { run };
}

function load(storage: Storage | null): MockVault | null {
	try {
		const raw = storage?.getItem(HABITS_MOCK_STORAGE_KEY);
		return raw ? (JSON.parse(raw) as MockVault) : null;
	} catch {
		return null;
	}
}

function seeded(text: string): () => number {
	let seed = [...text].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 0x01000193), 0x811c9dc5);
	return () => {
		seed = (seed + 0x6d2b79f5) | 0;
		let t = Math.imul(seed ^ (seed >>> 15), seed | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

const UP = 'Up Before 8';
const READ = 'Read 20 Pages';
const RUN = 'Run/Workout';
const SNOOZE = "Don't Snooze";
const STRETCH = 'Stretch';
const WATER = 'Drink Water';
const FLOSS = 'Floss';

interface WeekSample {
	up: boolean;
	read: boolean;
	run: boolean;
	stretch: boolean;
}

const THIS_WEEK: WeekSample[] = [
	{ up: true, read: true, run: true, stretch: false },
	{ up: true, read: true, run: true, stretch: true },
	{ up: true, read: false, run: false, stretch: false },
	{ up: true, read: true, run: false, stretch: true },
	{ up: true, read: true, run: true, stretch: true },
	{ up: false, read: true, run: false, stretch: true }
];

export function sampleVault(today: string, vaultName = 'Sample Vault'): MockVault {
	const start = addDays(weekStart(today), -7 * 17);
	const raisedOn = addDays(today, -42);
	const flossStopped = addDays(today, -60);
	const monday = weekStart(today);
	const notes: MockVault['notes'] = {};

	for (const date of dateRange(start, addDays(today, -1))) {
		const rnd = seeded(date);
		const age = dayNumber(today) - dayNumber(date);
		const thisWeek = date >= monday ? THIS_WEEK[weekdayIndex(date)] : null;
		if (!thisWeek && rnd() > (age > 90 ? 0.6 : 0.9)) continue;
		const note: Record<string, boolean> = {
			[UP]: thisWeek?.up ?? rnd() < 0.78,
			[READ]: thisWeek?.read ?? rnd() < 0.72,
			[RUN]: thisWeek?.run ?? rnd() < 0.55,
			[SNOOZE]: rnd() > 0.14,
			[STRETCH]: thisWeek?.stretch ?? rnd() < 0.55,
			[WATER]: rnd() > 0.1
		};
		if (date < flossStopped) note[FLOSS] = rnd() < 0.5;
		notes[date] = note;
	}
	notes[today] = { [UP]: true, [READ]: true, [RUN]: false, [STRETCH]: true, [WATER]: true };

	return {
		vaultPath: `/home/you/${vaultName}`,
		vaultName,
		goal: 4,
		autoRaise: true,
		goalHistory: [
			{ from: start, goal: 3 },
			{ from: raisedOn, goal: 4 }
		],
		habits: [
			{ name: UP, kind: 'daily', icon: null, archived: false },
			{ name: READ, kind: 'daily', icon: '📖', archived: false },
			{ name: RUN, kind: 'weekly', times: 3, icon: '🏃', archived: false },
			{ name: SNOOZE, kind: 'usual', icon: null, archived: false },
			{ name: STRETCH, kind: 'weekly', times: 3, icon: '🧘', archived: false },
			{ name: WATER, kind: 'usual', icon: '💧', archived: false },
			{ name: FLOSS, kind: 'daily', icon: null, archived: true }
		],
		notes
	};
}
