import {
	createNote,
	editNote,
	joinPath,
	noteName,
	type DatabaseAdapter
} from '$lib/database/adapter';
import {
	getScalar,
	getString,
	parseNote,
	setScalarValue,
	type ParsedNote
} from '$lib/database/frontmatter';
import type { DatabaseIndex } from '$lib/database/notes';
import { readLullConfig } from '$lib/database/settings';
import { formatDate } from '$lib/database/templater';
import { formatWikilink } from '$lib/database/wikilink';
import { parentViolation, readParent, setParent, type Parent } from '$lib/models/Parent';
import type { Goal } from '$lib/models/Goal';

/** The category a goal note claims. */
export const GOAL_CATEGORY = 'Goals';

export interface CreateGoalOptions {
	status?: string;
	/** The bucket the goal sits in. */
	parent?: Parent | null;
	today?: Date;
}

export class GoalService {
	private constructor(
		private readonly adapter: DatabaseAdapter,
		private readonly folder: string
	) {}

	static async open(adapter: DatabaseAdapter): Promise<GoalService> {
		const config = await readLullConfig(adapter);
		return new GoalService(adapter, config.folders.goals);
	}

	/** Every goal in the database, alphabetical. */
	listGoals(index: DatabaseIndex): Goal[] {
		return index
			.byCategory(GOAL_CATEGORY)
			.map((note) => toGoal(note.path, note.note, note.title))
			.sort((a, b) => a.name.localeCompare(b.name));
	}

	async readGoal(path: string): Promise<Goal> {
		return toGoal(path, parseNote(await this.adapter.read(path)));
	}

	async createGoal(name: string, options: CreateGoalOptions = {}): Promise<Goal> {
		const trimmed = name.trim();
		if (trimmed === '') throw new Error('A goal needs a name.');

		const path = joinPath(this.folder, `${trimmed}.md`);
		const created = formatDate(options.today ?? new Date(), { format: 'YYYY-MM-DD', offset: 0 });

		let content =
			'---\n' +
			'categories:\n' +
			`  - "${formatWikilink(GOAL_CATEGORY)}"\n` +
			`status: ${options.status ?? ''}\n` +
			`created: ${created}\n` +
			'---\n';

		if (options.parent !== undefined) content = setParent(content, 'goal', options.parent);

		await createNote(this.adapter, path, content);
		return this.readGoal(path);
	}

	async setStatus(path: string, status: string): Promise<Goal> {
		await editNote(this.adapter, path, (raw) => setScalarValue(raw, 'status', status || null));
		return this.readGoal(path);
	}

	/** Put the goal in a bucket, or in none. See `models/Parent.ts`. */
	async setParent(path: string, parent: Parent | null): Promise<Goal> {
		await editNote(this.adapter, path, (raw) => setParent(raw, 'goal', parent));
		return this.readGoal(path);
	}
}

/* -------------------------------------------------------------------------- */

function toGoal(path: string, note: ParsedNote, title?: string): Goal {
	return {
		path,
		name: title ?? noteName(path).replace(/^!/, ''),
		status: getScalar(note, 'status') ?? '',
		parent: readParent(note, 'goal'),
		parentViolation: parentViolation(note, 'goal'),
		created: getString(note, 'created') ?? null
	};
}
