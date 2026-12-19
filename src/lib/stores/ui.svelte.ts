import { SvelteSet } from 'svelte/reactivity';
import type { Parent } from '$lib/models/Parent';
import type { TaskStatus } from '$lib/models/Task';
import type { PaletteScope } from './keyboard';

export type ViewMode = 'list' | 'board';

export const MOD_KEY =
	typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl';

const VIEW_MODE_KEY = 'lull-projects.view-mode';

function storedViewMode(): ViewMode {
	try {
		return localStorage.getItem(VIEW_MODE_KEY) === 'board' ? 'board' : 'list';
	} catch {
		return 'list';
	}
}

export function statusLabel(status: TaskStatus): string {
	return status === 'In Progress' ? 'In progress' : status;
}

export const uiState = $state({
	sidebarOpen: false,
	activeBucket: null as string | null,
	viewMode: storedViewMode(),
	focusedPath: null as string | null,
	peekTaskPath: null as string | null,
	selected: new SvelteSet<string>(),
	rowOrder: [] as string[],
	newTaskDoDate: null as string | null,
	paletteOpen: false,
	paletteScope: null as PaletteScope | null,
	createOpen: false,
	createDoDate: null as string | null,
	createParent: null as Parent | null,
	activeProjectParent: null as Parent | null,
	healthOpen: false,
	settingsOpen: false,
	pickerOpen: false,
	naming: false
});

/** Opens the workspace picker, with `naming` at the name of a new workspace. */
export function openPicker(naming = false): void {
	uiState.naming = naming;
	uiState.pickerOpen = true;
}

export function setViewMode(mode: ViewMode): void {
	uiState.viewMode = mode;
	try {
		localStorage.setItem(VIEW_MODE_KEY, mode);
	} catch {
		// Private windows refuse storage; the choice still holds for this session.
	}
}

export function toggleBucket(name: string): void {
	uiState.activeBucket = uiState.activeBucket === name ? null : name;
}

export function targetPaths(): string[] {
	if (uiState.selected.size > 0) return [...uiState.selected];
	const one = uiState.peekTaskPath ?? uiState.focusedPath;
	return one ? [one] : [];
}

export function openPeek(path: string): void {
	uiState.focusedPath = path;
	uiState.peekTaskPath = path;
}

export function togglePeek(): void {
	if (uiState.peekTaskPath) uiState.peekTaskPath = null;
	else if (uiState.focusedPath) uiState.peekTaskPath = uiState.focusedPath;
}

export function moveFocus(by: 1 | -1): void {
	const order = uiState.rowOrder;
	if (order.length === 0) return;
	const at = uiState.focusedPath ? order.indexOf(uiState.focusedPath) : -1;
	const next = at === -1 ? (by === 1 ? 0 : order.length - 1) : at + by;
	const path = order[Math.max(0, Math.min(order.length - 1, next))];
	uiState.focusedPath = path;
	if (uiState.peekTaskPath) uiState.peekTaskPath = path;
}

export function toggleSelected(path: string): void {
	if (uiState.selected.has(path)) uiState.selected.delete(path);
	else uiState.selected.add(path);
}

export function openPalette(scope: PaletteScope | null = null): void {
	uiState.paletteScope = scope;
	uiState.paletteOpen = true;
}

export function openCreate(doDate: string | null = null, parent: Parent | null = null): void {
	uiState.createDoDate = doDate;
	uiState.createParent = parent ?? uiState.activeProjectParent;
	uiState.createOpen = true;
}

export function overlayOpen(): boolean {
	if (uiState.paletteOpen || uiState.createOpen || uiState.healthOpen || uiState.settingsOpen) {
		return true;
	}
	return (
		typeof document !== 'undefined' &&
		document.querySelector('[role="dialog"], [role="menu"]') !== null
	);
}

export function escape(): void {
	if (uiState.paletteOpen) uiState.paletteOpen = false;
	else if (uiState.createOpen) uiState.createOpen = false;
	else if (uiState.settingsOpen) uiState.settingsOpen = false;
	else if (uiState.healthOpen) uiState.healthOpen = false;
	else if (uiState.sidebarOpen) uiState.sidebarOpen = false;
	else if (uiState.peekTaskPath) uiState.peekTaskPath = null;
	else if (uiState.selected.size > 0) uiState.selected.clear();
	else uiState.focusedPath = null;
}

export function resetView(): void {
	uiState.activeBucket = null;
	uiState.activeProjectParent = null;
	uiState.createParent = null;
	uiState.focusedPath = null;
	uiState.peekTaskPath = null;
	uiState.selected.clear();
	uiState.rowOrder = [];
}
