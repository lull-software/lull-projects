import { describe, expect, it } from 'vitest';
import type { Task } from '$lib/models/Task';
import { IDLE, resolveKey, SEQUENCE_MS, type KeyInput, type KeyState } from './keyboard';
import {
	applyFilters,
	BOARD_COLUMN_ORDER,
	groupByStatus,
	inboxTasks,
	isOverdue,
	LIST_GROUP_ORDER,
	NO_FILTERS,
	sortTasks,
	todayTasks
} from './taskFilters';

const TODAY = '2026-12-03';

function task(name: string, fields: Partial<Task> = {}): Task {
	return {
		path: `Tasks/${name}.md`,
		name,
		status: 'Unstarted',
		priority: 'Medium',
		parent: null,
		parentViolation: null,
		bucket: null,
		projects: [],
		due: null,
		doDate: null,
		created: null,
		done: null,
		steps: [],
		notes: '',
		...fields
	};
}

const names = (tasks: Task[]) => tasks.map((t) => t.name);

describe('inboxTasks', () => {
	const tasks = [
		task('captured', { status: 'Inbox' }),
		task('captured with a date', { status: 'Inbox', doDate: TODAY }),
		task('unstarted, no date', { status: 'Unstarted' }),
		task('unstarted, scheduled', { status: 'Unstarted', doDate: '2026-12-10' }),
		task('whenever', { status: 'Whenever' }),
		task('in progress', { status: 'In Progress' }),
		task('done', { status: 'Done', done: TODAY })
	];

	it('holds what is still waiting to be triaged', () => {
		expect(names(inboxTasks(tasks, null))).toEqual([
			'captured',
			'captured with a date',
			'unstarted, no date'
		]);
	});

	it('narrows to the active bucket, ignoring case', () => {
		const mixed = [
			task('personal', { status: 'Inbox', bucket: 'Personal' }),
			task('work', { status: 'Inbox', bucket: 'lull Software' }),
			task('nowhere', { status: 'Inbox' })
		];
		expect(names(inboxTasks(mixed, 'personal'))).toEqual(['personal']);
	});
});

describe('todayTasks', () => {
	const tasks = [
		task('planned today', { doDate: TODAY }),
		task('planned last week', { doDate: '2026-11-26' }),
		task('due today', { due: TODAY }),
		task('overdue', { due: '2026-12-01' }),
		task('planned tomorrow', { doDate: '2026-12-04' }),
		task('due next week', { due: '2026-12-10' }),
		task('undated'),
		task('finished today', { status: 'Done', done: TODAY, doDate: '2026-11-01' }),
		task('finished yesterday', { status: 'Done', done: '2026-12-02', doDate: TODAY })
	];

	it('holds what is planned or due by today, and what was finished today', () => {
		expect(names(todayTasks(tasks, TODAY, null))).toEqual([
			'planned today',
			'planned last week',
			'due today',
			'overdue',
			'finished today'
		]);
	});

	it('narrows to the active bucket', () => {
		const mixed = [
			task('personal', { doDate: TODAY, bucket: 'Personal' }),
			task('work', { doDate: TODAY, bucket: 'lull Software' })
		];
		expect(names(todayTasks(mixed, TODAY, 'lull Software'))).toEqual(['work']);
	});
});

describe('isOverdue', () => {
	it('flags an open task whose deadline has passed', () => {
		expect(isOverdue(task('late', { due: '2026-12-02' }), TODAY)).toBe(true);
	});

	it('does not flag a task due today, a finished task, or a missed plan', () => {
		expect(isOverdue(task('today', { due: TODAY }), TODAY)).toBe(false);
		expect(isOverdue(task('done', { status: 'Done', due: '2026-11-01' }), TODAY)).toBe(false);
		expect(isOverdue(task('plan', { doDate: '2026-11-01' }), TODAY)).toBe(false);
	});
});

describe('applyFilters', () => {
	const tasks = [
		task('urgent in progress', { status: 'In Progress', priority: 'Urgent', bucket: 'Personal' }),
		task('low inbox', { status: 'Inbox', priority: 'Low', bucket: 'Personal' }),
		task('site copy', {
			status: 'Unstarted',
			priority: 'High',
			bucket: 'Student Events',
			projects: ['Marketing Website']
		})
	];

	it('keeps everything with no filters set', () => {
		expect(applyFilters(tasks, NO_FILTERS)).toHaveLength(3);
	});

	it('combines status, priority, bucket and project', () => {
		expect(
			names(applyFilters(tasks, { ...NO_FILTERS, statuses: ['In Progress', 'Inbox'] }))
		).toEqual(['urgent in progress', 'low inbox']);
		expect(
			names(applyFilters(tasks, { ...NO_FILTERS, statuses: ['Inbox'], priorities: ['Urgent'] }))
		).toEqual([]);
		expect(names(applyFilters(tasks, { ...NO_FILTERS, bucket: 'student events' }))).toEqual([
			'site copy'
		]);
		expect(names(applyFilters(tasks, { ...NO_FILTERS, project: 'marketing website' }))).toEqual([
			'site copy'
		]);
	});
});

describe('sortTasks', () => {
	it('puts the most urgent first, then the soonest date, then the name', () => {
		const sorted = sortTasks([
			task('low', { priority: 'Low' }),
			task('medium later', { due: '2026-12-20' }),
			task('b medium undated'),
			task('urgent', { priority: 'Urgent' }),
			task('medium sooner', { doDate: '2026-12-05', due: '2026-12-30' }),
			task('a medium undated'),
			task('high', { priority: 'High' })
		]);
		expect(names(sorted)).toEqual([
			'urgent',
			'high',
			'medium sooner',
			'medium later',
			'a medium undated',
			'b medium undated',
			'low'
		]);
	});
});

describe('groupByStatus', () => {
	const tasks = [
		task('done', { status: 'Done' }),
		task('low progress', { status: 'In Progress', priority: 'Low' }),
		task('urgent progress', { status: 'In Progress', priority: 'Urgent' })
	];

	it('lists groups in the order asked for, each sorted, empty ones kept', () => {
		const groups = groupByStatus(tasks, LIST_GROUP_ORDER);
		expect(groups.map((g) => g.status)).toEqual([
			'In Progress',
			'Unstarted',
			'Inbox',
			'Whenever',
			'Done'
		]);
		expect(names(groups[0].tasks)).toEqual(['urgent progress', 'low progress']);
		expect(groups[1].tasks).toEqual([]);
	});

	it('lays the board out along the path a task takes', () => {
		expect(groupByStatus(tasks, BOARD_COLUMN_ORDER).map((g) => g.status)).toEqual([
			'Inbox',
			'Whenever',
			'Unstarted',
			'In Progress',
			'Done'
		]);
	});
});

describe('resolveKey', () => {
	function press(state: KeyState, key: string, extra: Partial<KeyInput> = {}) {
		return resolveKey(state, {
			key,
			meta: false,
			ctrl: false,
			alt: false,
			typing: false,
			overlay: false,
			now: 1000,
			...extra
		});
	}

	it('maps single keys to their actions', () => {
		expect(press(IDLE, 'c').action).toEqual({ type: 'newTask' });
		expect(press(IDLE, 'j').action).toEqual({ type: 'move', by: 1 });
		expect(press(IDLE, 'ArrowUp').action).toEqual({ type: 'move', by: -1 });
		expect(press(IDLE, ' ').action).toEqual({ type: 'togglePeek' });
		expect(press(IDLE, 'x').action).toEqual({ type: 'toggleSelect' });
		expect(press(IDLE, 's').action).toEqual({ type: 'palette', scope: 'status' });
		expect(press(IDLE, 'D').action).toEqual({ type: 'doToday' });
		expect(press(IDLE, 'q').action).toBeNull();
	});

	it('runs a G sequence when the second key comes in time', () => {
		const first = press(IDLE, 'g');
		expect(first.action).toBeNull();
		expect(press(first.state, 'i', { now: 1500 }).action).toEqual({ type: 'goto', path: '/inbox' });
		expect(press(first.state, 'a', { now: 1500 }).action).toEqual({ type: 'goto', path: '/tasks' });
		expect(press(first.state, 'g', { now: 1500 }).action).toEqual({ type: 'goto', path: '/goals' });
	});

	it('lets a G sequence lapse, so the late key acts on its own', () => {
		const first = press(IDLE, 'g');
		const late = press(first.state, 'p', { now: 1000 + SEQUENCE_MS + 1 });
		expect(late.action).toEqual({ type: 'palette', scope: 'priority' });
		expect(late.state).toEqual(IDLE);
	});

	it('drops a G sequence on a key that finishes nothing', () => {
		const first = press(IDLE, 'g');
		const stray = press(first.state, 'z', { now: 1100 });
		expect(stray.action).toBeNull();
		expect(press(stray.state, 'i', { now: 1200 }).action).toBeNull();
	});

	it('stays out of the way while typing or while a modal is open', () => {
		expect(press(IDLE, 'c', { typing: true }).action).toBeNull();
		expect(press(IDLE, 'j', { overlay: true }).action).toBeNull();
		expect(press(IDLE, 'g', { typing: true }).state).toEqual(IDLE);
	});

	it('still answers Cmd+K, Ctrl+K and Esc from anywhere', () => {
		expect(press(IDLE, 'k', { meta: true, typing: true }).action).toEqual({
			type: 'palette',
			scope: null
		});
		expect(press(IDLE, 'k', { ctrl: true, overlay: true }).action).toEqual({
			type: 'palette',
			scope: null
		});
		expect(press(IDLE, 'Escape', { typing: true, overlay: true }).action).toEqual({
			type: 'escape'
		});
	});

	it('leaves other modified keys to the browser', () => {
		expect(press(IDLE, 'c', { meta: true }).action).toBeNull();
		expect(press(IDLE, 'j', { alt: true }).action).toBeNull();
	});
});
