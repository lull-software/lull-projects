import { goto } from '$app/navigation';
import { resolve } from '$app/paths';
import type { Pathname } from '$app/types';
import { installedModules } from '$lib/apps/registry';
import { auditManager } from '$lib/managers/AuditManager.svelte';
import { bucketManager, bucketState } from '$lib/managers/BucketManager.svelte';
import { goalManager } from '$lib/managers/GoalManager.svelte';
import { indexManager } from '$lib/managers/IndexManager.svelte';
import { projectManager } from '$lib/managers/ProjectManager.svelte';
import { projectTypeManager } from '$lib/managers/ProjectTypeManager.svelte';
import { taskManager, taskState } from '$lib/managers/TaskManager.svelte';
import { vaultManager, vaultState } from '$lib/managers/VaultManager.svelte';
import type { Parent } from '$lib/models/Parent';
import {
	TASK_PRIORITIES,
	TASK_STATUSES,
	type TaskPriority,
	type TaskStatus
} from '$lib/models/Task';
import { pluginState } from '$lib/plugins/PluginManager.svelte';
import { tomorrowYMD } from './dates';
import type { KeyAction, PaletteScope } from './keyboard';
import { todayYMD } from './taskFilters';
import {
	escape,
	moveFocus,
	openCreate,
	openPalette,
	resetView,
	statusLabel,
	targetPaths,
	togglePeek,
	toggleSelected,
	uiState
} from './ui.svelte';

export async function loadVaultData(): Promise<void> {
	indexManager.reset();
	taskManager.reset();
	projectManager.reset();
	goalManager.reset();
	bucketManager.reset();
	projectTypeManager.reset();
	auditManager.reset();
	resetView();
	await Promise.all([
		taskManager.load(),
		projectManager.load(),
		goalManager.load(),
		bucketManager.load(),
		projectTypeManager.load(),
		auditManager.run()
	]);
}

export async function refreshVaultData(): Promise<void> {
	await Promise.all([
		taskManager.refreshQuietly(),
		projectManager.refreshQuietly(),
		goalManager.refreshQuietly(),
		bucketManager.refreshQuietly(),
		projectTypeManager.refreshQuietly(),
		auditManager.run()
	]);
}

function eachTarget(run: (path: string) => Promise<void>): Promise<void> {
	return Promise.all(targetPaths().map(run)).then(() => undefined);
}

export const setTargetStatus = (status: TaskStatus) =>
	eachTarget((path) => taskManager.setStatus(path, status));

export const setTargetPriority = (priority: TaskPriority) =>
	eachTarget((path) => taskManager.setPriority(path, priority));

export async function scheduleTask(path: string, date: string | null): Promise<void> {
	await taskManager.setDoDate(path, date);
	const task = taskState.tasks.find((t) => t.path === path);
	if (date && task?.status === 'Inbox') await taskManager.setStatus(path, 'Unstarted');
}

export const setTargetDoDate = (date: string | null) =>
	eachTarget((path) => scheduleTask(path, date));

export const setTargetParent = (parent: Parent | null) =>
	eachTarget((path) => taskManager.setParent(path, parent));

export function openTargetInObsidian(): void {
	const path = uiState.peekTaskPath ?? uiState.focusedPath;
	if (path) void vaultManager.openInObsidian(path);
}

export interface NavPage {
	label: string;
	path: Pathname;
	keys: readonly string[];
}

export const NAV_PAGES: readonly NavPage[] = [
	{ label: 'Inbox', path: '/inbox', keys: ['G', 'I'] },
	{ label: 'Today', path: '/today', keys: ['G', 'T'] },
	{ label: 'Tasks', path: '/tasks', keys: ['G', 'A'] },
	{ label: 'Projects', path: '/projects', keys: ['G', 'P'] },
	{ label: 'Goals', path: '/goals', keys: ['G', 'G'] },
	{ label: 'Apps', path: '/apps', keys: [] }
];

export function navPages(): NavPage[] {
	const apps = installedModules(pluginState.statuses).map((module): NavPage => ({
		label: module.navLabel,
		path: module.route as Pathname,
		keys: []
	}));
	return [...NAV_PAGES.slice(0, -1), ...apps, ...NAV_PAGES.slice(-1)];
}

export type CommandGroup = 'Selected task' | 'Create' | 'Go to' | 'Workspace';

export interface Command {
	id: string;
	group: CommandGroup;
	label: string;
	keys?: readonly string[];
	scope?: PaletteScope;
	run: () => unknown;
}

function taskCommands(): Command[] {
	const group = 'Selected task';
	const commands: Command[] = [
		{
			id: 'open:status',
			group,
			label: 'Set status',
			keys: ['S'],
			run: () => openPalette('status')
		},
		{
			id: 'open:priority',
			group,
			label: 'Set priority',
			keys: ['P'],
			run: () => openPalette('priority')
		},
		{
			id: 'do:today',
			group,
			label: 'Do today',
			keys: ['D'],
			run: () => setTargetDoDate(todayYMD())
		},
		{ id: 'do:tomorrow', group, label: 'Do tomorrow', run: () => setTargetDoDate(tomorrowYMD()) },
		{ id: 'do:clear', group, label: 'Clear do date', run: () => setTargetDoDate(null) },
		{
			id: 'open:bucket',
			group,
			label: 'Move to a bucket',
			keys: ['B'],
			run: () => openPalette('bucket')
		}
	];
	if (vaultState.hasObsidian) {
		commands.push({
			id: 'obsidian',
			group,
			label: 'Open in Obsidian',
			keys: ['O'],
			run: openTargetInObsidian
		});
	}
	for (const status of TASK_STATUSES) {
		commands.push({
			id: `status:${status}`,
			group,
			label: `Set status to ${statusLabel(status)}`,
			scope: 'status',
			run: () => setTargetStatus(status)
		});
	}
	for (const priority of TASK_PRIORITIES) {
		commands.push({
			id: `priority:${priority}`,
			group,
			label: `Set priority to ${priority}`,
			scope: 'priority',
			run: () => setTargetPriority(priority)
		});
	}
	for (const bucket of bucketState.buckets) {
		commands.push({
			id: `bucket:${bucket.path}`,
			group,
			label: `Move to ${bucket.name}`,
			scope: 'bucket',
			run: () => setTargetParent({ kind: 'bucket', name: bucket.name })
		});
	}
	commands.push({
		id: 'bucket:none',
		group,
		label: 'Remove from its bucket',
		scope: 'bucket',
		run: () => setTargetParent(null)
	});
	return commands;
}

export function paletteCommands(): Command[] {
	const group = 'Workspace';
	return [
		...(targetPaths().length > 0 ? taskCommands() : []),
		{
			id: 'new-task',
			group: 'Create',
			label: 'New task',
			keys: ['C'],
			run: () => openCreate(uiState.newTaskDoDate)
		},
		...navPages().map((page): Command => ({
			id: `goto:${page.path}`,
			group: 'Go to',
			label: page.label,
			keys: page.keys,
			run: () => goto(resolve(page.path))
		})),
		{ id: 'workspace:health', group, label: 'Note health', run: () => (uiState.healthOpen = true) },
		{
			id: 'workspace:settings',
			group,
			label: 'Settings',
			run: () => (uiState.settingsOpen = true)
		},
		{
			id: 'workspace:switch',
			group,
			label: 'Switch workspace',
			run: () => (uiState.pickerOpen = true)
		},
		{
			id: 'workspace:create',
			group,
			label: 'Create a Lull folder',
			run: () => vaultManager.createWorkspace()
		},
		{ id: 'workspace:reload', group, label: 'Reload workspace', run: refreshVaultData }
	];
}

export function matchCommands(
	commands: Command[],
	query: string,
	scope: PaletteScope | null
): Command[] {
	const words = query.toLowerCase().split(/\s+/).filter(Boolean);
	return commands.filter((command) => {
		if (scope ? command.scope !== scope : command.scope && words.length === 0) return false;
		const text = `${command.group} ${command.label}`.toLowerCase();
		return words.every((word) => text.includes(word));
	});
}

export function keyHint(keys: readonly string[]): string {
	return keys.join(' then ');
}

function newTask(): void {
	const quickAdd = document.querySelector<HTMLInputElement>('input[data-quick-add]');
	if (quickAdd?.offsetParent) quickAdd.focus();
	else openCreate(uiState.newTaskDoDate);
}

export function runKeyAction(action: KeyAction): void {
	switch (action.type) {
		case 'palette':
			if (action.scope && targetPaths().length === 0) return;
			if (uiState.paletteOpen && action.scope === null) uiState.paletteOpen = false;
			else openPalette(action.scope);
			return;
		case 'escape':
			escape();
			return;
		case 'newTask':
			newTask();
			return;
		case 'move':
			moveFocus(action.by);
			return;
		case 'togglePeek':
			togglePeek();
			return;
		case 'toggleSelect':
			if (uiState.focusedPath) toggleSelected(uiState.focusedPath);
			return;
		case 'doToday':
			void setTargetDoDate(todayYMD());
			return;
		case 'openInObsidian':
			openTargetInObsidian();
			return;
		case 'goto':
			void goto(resolve(action.path));
			return;
	}
}
