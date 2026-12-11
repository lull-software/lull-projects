import { resolve } from '$app/paths';
import type { MenuOption } from '$lib/components/Menu.svelte';
import type { Bucket } from '$lib/models/Bucket';
import { GOAL_STATUSES, type Goal } from '$lib/models/Goal';
import type { Parent } from '$lib/models/Parent';
import type { Project } from '$lib/models/Project';
import {
	defaultType,
	phaseOf,
	statusesFor,
	typeFor,
	type Phase,
	type ProjectType
} from '$lib/models/ProjectType';
import type { Task, TaskStatus } from '$lib/models/Task';

function same(a: string, b: string): boolean {
	return a.toLowerCase() === b.toLowerCase();
}

function inBucket(item: { parent: Parent | null }, bucket: string | null): boolean {
	return bucket === null || (item.parent?.kind === 'bucket' && same(item.parent.name, bucket));
}

function matchesAny(value: string, wanted: string[]): boolean {
	return wanted.length === 0 || wanted.some((w) => same(w, value));
}

export interface ProjectFilters {
	statuses: string[];
	types: string[];
}

export const NO_PROJECT_FILTERS: ProjectFilters = { statuses: [], types: [] };

export const PHASE_ORDER: readonly Phase[] = ['active', 'idea', 'done'];

export const PHASE_LABEL: Record<Phase, string> = { active: 'Active', idea: 'Idea', done: 'Done' };

export const PHASE_ICON: Record<Phase, TaskStatus> = {
	idea: 'Inbox',
	active: 'In Progress',
	done: 'Done'
};

export interface PhaseGroup {
	phase: Phase;
	projects: Project[];
}

export function filterProjects(
	projects: Project[],
	types: ProjectType[],
	bucket: string | null,
	filters: ProjectFilters = NO_PROJECT_FILTERS
): PhaseGroup[] {
	const kept = projects
		.filter(
			(project) =>
				inBucket(project, bucket) &&
				matchesAny(project.status, filters.statuses) &&
				matchesAny(typeFor(project.type, types).name, filters.types)
		)
		.sort((a, b) => a.name.localeCompare(b.name));

	return PHASE_ORDER.map((phase) => ({
		phase,
		projects: kept.filter((p) => phaseOf(p.status, typeFor(p.type, types)) === phase)
	})).filter((group) => group.projects.length > 0);
}

export function projectStatuses(projects: Project[], types: ProjectType[]): string[] {
	const all = [
		...[defaultType(), ...types].flatMap((type) => type.statuses),
		...projects.map((p) => p.status)
	];
	const seen = new Set<string>();
	return all.filter((status) => {
		const key = status.toLowerCase();
		if (status === '' || seen.has(key)) return false;
		seen.add(key);
		return true;
	});
}

export type StageState = 'passed' | 'current' | 'upcoming';

export function stageStrip(
	status: string,
	type: ProjectType
): { stage: string; state: StageState }[] {
	const stages = statusesFor(status, type);
	const current = stages.findIndex((s) => same(s, status));
	const passed = current < type.statuses.length ? current : 0;
	return stages.map((stage, i) => ({
		stage,
		state: i === current ? 'current' : i < passed ? 'passed' : 'upcoming'
	}));
}

export function tasksForProject(tasks: Task[], projectName: string): Task[] {
	return tasks.filter(
		(task) =>
			task.projects.some((name) => same(name, projectName)) ||
			(task.parent?.kind === 'project' && same(task.parent.name, projectName))
	);
}

export function projectProgress(
	tasks: Task[],
	projectName: string
): { total: number; done: number } {
	const linked = tasksForProject(tasks, projectName);
	return { total: linked.length, done: linked.filter((t) => t.status === 'Done').length };
}

export function projectDetailHref(path: string) {
	return resolve(`/projects/detail?path=${encodeURIComponent(path)}`);
}

export function projectDestinationFolder(type: ProjectType): string | undefined {
	return type.folders.find((folder) => folder !== '');
}

export function filterGoals(goals: Goal[], bucket: string | null, statuses: string[] = []): Goal[] {
	return goals.filter((goal) => inBucket(goal, bucket) && matchesAny(goal.status, statuses));
}

export interface GoalGroup {
	status: string;
	goals: Goal[];
}

export function goalPhase(status: string): Phase {
	return phaseOf(status, defaultType());
}

export function groupGoals(goals: Goal[]): GoalGroup[] {
	const groups = new Map<string, GoalGroup>();
	for (const goal of [...goals].sort((a, b) => a.name.localeCompare(b.name))) {
		const status = GOAL_STATUSES.find((s) => same(s, goal.status)) ?? goal.status;
		const key = status.toLowerCase();
		const group = groups.get(key) ?? { status, goals: [] };
		group.goals.push(goal);
		groups.set(key, group);
	}
	return [...groups.values()].sort(
		(a, b) => goalRank(a.status) - goalRank(b.status) || a.status.localeCompare(b.status)
	);
}

const LEADING_GOAL_STATUSES = ['In Progress', 'Idea', 'On Hold'];

function goalRank(status: string): number {
	const at = LEADING_GOAL_STATUSES.indexOf(status);
	if (at !== -1) return at;
	if (status === 'Done') return 5;
	return status === '' ? 4 : 3;
}

export function bucketOptions(buckets: Bucket[], current: Parent | null): MenuOption[] {
	const name = current?.kind === 'bucket' ? current.name : null;
	return [
		{ id: '', label: 'No bucket', checked: name === null },
		...buckets.map((b) => ({
			id: b.name,
			label: b.name,
			checked: name !== null && same(name, b.name)
		}))
	];
}

export function bucketParent(id: string): Parent | null {
	return id === '' ? null : { kind: 'bucket', name: id };
}
