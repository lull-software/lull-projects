import {
	isUntriaged,
	priorityRank,
	type Task,
	type TaskPriority,
	type TaskStatus
} from '$lib/models/Task';
import { formatLocalDateYMD } from '$lib/utils/DateHelper';

export const LIST_GROUP_ORDER: readonly TaskStatus[] = [
	'In Progress',
	'Unstarted',
	'Inbox',
	'Whenever',
	'Done'
];

export const BOARD_COLUMN_ORDER: readonly TaskStatus[] = [
	'Inbox',
	'Whenever',
	'Unstarted',
	'In Progress',
	'Done'
];

export interface TaskFilters {
	statuses: TaskStatus[];
	priorities: TaskPriority[];
	bucket: string | null;
	project: string | null;
}

export const NO_FILTERS: TaskFilters = {
	statuses: [],
	priorities: [],
	bucket: null,
	project: null
};

export function todayYMD(date: Date = new Date()): string {
	return formatLocalDateYMD(date);
}

function same(a: string | null, b: string | null): boolean {
	return a !== null && b !== null && a.toLowerCase() === b.toLowerCase();
}

export function inBucket(task: Task, bucket: string | null): boolean {
	return bucket === null || same(task.bucket, bucket);
}

export function inProject(task: Task, project: string | null): boolean {
	return project === null || task.projects.some((name) => same(name, project));
}

export function isInboxTask(task: Task): boolean {
	return task.status === 'Inbox' || (task.status === 'Unstarted' && isUntriaged(task));
}

export function isTodayTask(task: Task, today: string): boolean {
	if (task.status === 'Done') return task.done === today;
	return (task.doDate !== null && task.doDate <= today) || (task.due !== null && task.due <= today);
}

export function isOverdue(task: Task, today: string): boolean {
	return task.status !== 'Done' && task.due !== null && task.due < today;
}

export function inboxTasks(tasks: Task[], bucket: string | null): Task[] {
	return tasks.filter((task) => isInboxTask(task) && inBucket(task, bucket));
}

export function todayTasks(tasks: Task[], today: string, bucket: string | null): Task[] {
	return tasks.filter((task) => isTodayTask(task, today) && inBucket(task, bucket));
}

export function activeTasks(tasks: Task[], bucket: string | null): Task[] {
	return tasks.filter((task) => task.status !== 'Done' && inBucket(task, bucket));
}

export function applyFilters(tasks: Task[], filters: TaskFilters): Task[] {
	return tasks.filter(
		(task) =>
			(filters.statuses.length === 0 || filters.statuses.includes(task.status)) &&
			(filters.priorities.length === 0 || filters.priorities.includes(task.priority)) &&
			inBucket(task, filters.bucket) &&
			inProject(task, filters.project)
	);
}

export function hasFilters(filters: TaskFilters): boolean {
	return (
		filters.statuses.length > 0 ||
		filters.priorities.length > 0 ||
		filters.bucket !== null ||
		filters.project !== null
	);
}

function nextDate(task: Task): string {
	const dates = [task.due, task.doDate].filter((d): d is string => d !== null);
	return dates.length === 0 ? '9999-99-99' : dates.sort()[0];
}

export function sortTasks(tasks: Task[]): Task[] {
	return [...tasks].sort(
		(a, b) =>
			priorityRank(a.priority) - priorityRank(b.priority) ||
			nextDate(a).localeCompare(nextDate(b)) ||
			a.name.localeCompare(b.name)
	);
}

export interface StatusGroup {
	status: TaskStatus;
	tasks: Task[];
}

export function groupByStatus(tasks: Task[], order: readonly TaskStatus[]): StatusGroup[] {
	const sorted = sortTasks(tasks);
	return order.map((status) => ({ status, tasks: sorted.filter((t) => t.status === status) }));
}
