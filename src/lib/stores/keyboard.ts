export type GotoTarget = '/inbox' | '/today' | '/tasks' | '/projects' | '/goals';

export type PaletteScope = 'status' | 'priority' | 'bucket';

export type KeyAction =
	| { type: 'palette'; scope: PaletteScope | null }
	| { type: 'escape' }
	| { type: 'newTask' }
	| { type: 'move'; by: 1 | -1 }
	| { type: 'togglePeek' }
	| { type: 'toggleSelect' }
	| { type: 'doToday' }
	| { type: 'openInObsidian' }
	| { type: 'goto'; path: GotoTarget };

export interface KeyState {
	pending: { key: 'g'; at: number } | null;
}

export const IDLE: KeyState = { pending: null };

export const SEQUENCE_MS = 1200;

export interface KeyInput {
	key: string;
	meta: boolean;
	ctrl: boolean;
	alt: boolean;
	typing: boolean;
	overlay: boolean;
	now: number;
}

const GOTO: Record<string, GotoTarget> = {
	i: '/inbox',
	t: '/today',
	a: '/tasks',
	p: '/projects',
	g: '/goals'
};

const SINGLE: Record<string, KeyAction> = {
	c: { type: 'newTask' },
	j: { type: 'move', by: 1 },
	arrowdown: { type: 'move', by: 1 },
	k: { type: 'move', by: -1 },
	arrowup: { type: 'move', by: -1 },
	' ': { type: 'togglePeek' },
	enter: { type: 'togglePeek' },
	x: { type: 'toggleSelect' },
	s: { type: 'palette', scope: 'status' },
	p: { type: 'palette', scope: 'priority' },
	b: { type: 'palette', scope: 'bucket' },
	d: { type: 'doToday' },
	o: { type: 'openInObsidian' }
};

export function resolveKey(
	state: KeyState,
	input: KeyInput
): { state: KeyState; action: KeyAction | null } {
	const key = input.key.toLowerCase();

	if ((input.meta || input.ctrl) && key === 'k') {
		return { state: IDLE, action: { type: 'palette', scope: null } };
	}
	if (key === 'escape') return { state: IDLE, action: { type: 'escape' } };
	if (input.typing || input.overlay || input.meta || input.ctrl || input.alt) {
		return { state: IDLE, action: null };
	}

	if (state.pending && input.now - state.pending.at <= SEQUENCE_MS) {
		const path = GOTO[key];
		return { state: IDLE, action: path ? { type: 'goto', path } : null };
	}

	if (key === 'g') return { state: { pending: { key: 'g', at: input.now } }, action: null };
	return { state: IDLE, action: SINGLE[key] ?? null };
}

export function isTypingTarget(target: EventTarget | null): boolean {
	if (!target || typeof (target as HTMLElement).tagName !== 'string') return false;
	const element = target as HTMLElement;
	const tag = element.tagName.toLowerCase();
	return (
		tag === 'input' ||
		tag === 'textarea' ||
		tag === 'select' ||
		element.isContentEditable ||
		element.getAttribute('contenteditable') === 'true'
	);
}
