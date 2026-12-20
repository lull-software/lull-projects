import {
	bucketsOn,
	parentViolation,
	projectsOn,
	readBucket,
	type ParentedType
} from '$lib/models/Parent';
import { getBoolean } from './frontmatter';
import { sameTarget } from './wikilink';
import type { IndexedNote, DatabaseIndex } from './notes';

export type FindingKind =
	| 'unparseable-frontmatter'
	| 'too-many-parents'
	| 'bucket-mismatch'
	| 'unknown-bucket'
	| 'uncategorised'
	| 'legacy-bucket-flag';

/**
 * How much a finding matters.
 *
 * - `blocking` — lull-projects will refuse to write this note at all until it is fixed.
 * - `notice` — lull-projects works fine, but the note is probably not saying what the user meant.
 */
export type Severity = 'blocking' | 'notice';

export interface Finding {
	kind: FindingKind;
	severity: Severity;
	/** Database-relative path of the note. Clickable through to Obsidian. */
	path: string;
	/** The note's title, `!` stripped. */
	title: string;
	/** What lull-projects sees, in the user's terms. */
	detail: string;
	/** What they might do about it — phrased as a suggestion, because it is theirs to decide. */
	suggestion: string;
}

export interface AuditOptions {
	/**
	 * The folders lull-projects reads its note *types* from — `Projects`, `Tasks`, `Companies`,
	 * `Notes/Goals`, `Buckets`.
	 */
	typedFolders: string[];
	/** Where bucket notes live, so a note there without the `#buckets` tag can be pointed out. */
	bucketsFolder?: string;
}

/** The tag that makes a note a bucket. */
const BUCKET_TAG = 'buckets';

const TYPED_CATEGORIES: { category: string; type: ParentedType }[] = [
	{ category: 'Projects', type: 'project' },
	{ category: 'Tasks', type: 'task' },
	{ category: 'Goals', type: 'goal' }
];

export function auditDatabase(index: DatabaseIndex, options: AuditOptions): Finding[] {
	const findings: Finding[] = [];

	const buckets = index.byTag(BUCKET_TAG).map((note) => note.title);
	const projectBuckets = new Map(
		index.byCategory('Projects').map((note) => [note.title.toLowerCase(), readBucket(note.note)])
	);

	for (const note of index.all) {
		if (note.note.hasFrontmatter && note.note.errors.length > 0) {
			findings.push({
				kind: 'unparseable-frontmatter',
				severity: 'blocking',
				path: note.path,
				title: note.title,
				detail: `Its frontmatter does not parse: ${note.note.errors[0]}`,
				suggestion:
					'Lull Projects will show this note but refuse to change it. Fix the YAML in Obsidian.'
			});
			continue;
		}

		for (const { category, type } of TYPED_CATEGORIES) {
			if (!claims(note, category)) continue;

			if (parentViolation(note.note, type) === 'too-many') {
				findings.push({
					kind: 'too-many-parents',
					severity: 'notice',
					path: note.path,
					title: note.title,
					detail: connectionSummary(note, type),
					suggestion: `A ${type} sits in one bucket${type === 'task' ? ' and at most one project' : ''}. Lull Projects shows the first and leaves the note alone.`
				});
			}

			for (const bucket of bucketsOn(note.note)) {
				if (buckets.some((known) => sameTarget(known, bucket))) continue;
				findings.push({
					kind: 'unknown-bucket',
					severity: 'notice',
					path: note.path,
					title: note.title,
					detail: `It is in bucket “${bucket}”, but no note called that is tagged #${BUCKET_TAG}.`,
					suggestion: `Tag “${bucket}” with #${BUCKET_TAG} if it is a bucket, or pick an existing bucket for this ${type}.`
				});
			}

			if (type === 'task') {
				const mismatch = bucketMismatch(note, projectBuckets);
				if (mismatch) findings.push(mismatch);
			}
		}

		// The retired flag from when a bucket was a property of a project rather than a note.
		if (claims(note, 'Projects') && getBoolean(note.note, 'bucket') !== undefined) {
			findings.push({
				kind: 'legacy-bucket-flag',
				severity: 'notice',
				path: note.path,
				title: note.title,
				detail: 'It carries `bucket: true`, from when a bucket was a flag on a project.',
				suggestion:
					'Buckets are notes tagged #buckets in Buckets/ now. This flag does nothing; remove it when convenient.'
			});
		}

		const inBucketsFolder =
			options.bucketsFolder !== undefined && note.folder === options.bucketsFolder;
		if (inBucketsFolder && !note.tags.includes(BUCKET_TAG)) {
			findings.push({
				kind: 'uncategorised',
				severity: 'notice',
				path: note.path,
				title: note.title,
				detail: `It sits in ${options.bucketsFolder}/ but is not tagged #${BUCKET_TAG}.`,
				suggestion: `Lull Projects finds buckets by the #${BUCKET_TAG} tag. Add it in Obsidian if this is a bucket.`
			});
		} else if (note.categories.length === 0 && !note.tags.includes(BUCKET_TAG)) {
			const reason = whyItLooksLikeOurs(note, index, options.typedFolders);
			if (reason) {
				findings.push({
					kind: 'uncategorised',
					severity: 'notice',
					path: note.path,
					title: note.title,
					detail: reason,
					suggestion:
						'Lull Projects finds notes by `categories:`, so it cannot see this one. Add the category in Obsidian if it should show up.'
				});
			}
		}
	}

	return findings.sort(bySeverityThenPath);
}

/** A count per kind, for the overview's summary line. */
export function countByKind(findings: Finding[]): Record<FindingKind, number> {
	const counts = {
		'unparseable-frontmatter': 0,
		'too-many-parents': 0,
		'bucket-mismatch': 0,
		'unknown-bucket': 0,
		uncategorised: 0,
		'legacy-bucket-flag': 0
	} satisfies Record<FindingKind, number>;

	for (const finding of findings) counts[finding.kind]++;
	return counts;
}

/* -------------------------------------------------------------------------- */

function claims(note: IndexedNote, category: string): boolean {
	const wanted = category.toLowerCase();
	return note.categories.some((name) => name.toLowerCase() === wanted);
}

function whyItLooksLikeOurs(
	note: IndexedNote,
	index: DatabaseIndex,
	typedFolders: string[]
): string | null {
	const root = typedFolders.find(
		(folder) => folder !== '' && (note.folder === folder || note.folder.startsWith(`${folder}/`))
	);
	if (!root) return null;

	if (note.folder === root) return `It sits directly in ${root}/ but claims no category.`;
	if (isFolderMainNote(note, index)) {
		return `It is the main note of ${note.folder}/ but claims no category.`;
	}
	return null;
}

/**
 * Whether the note is what its folder is named after.
 *
 * Deliberately stricter than `notes.ts`'s `mainNoteScore`: the "only note in the folder" signal is
 * left out here, because a lone uncategorised note in some subfolder is not evidence of anything.
 * Only the two deliberate markers count — the bang, and a name matching the folder.
 */
function isFolderMainNote(note: IndexedNote, index: DatabaseIndex): boolean {
	if (note.name.startsWith('!')) return true;

	const folderName = note.folder.slice(note.folder.lastIndexOf('/') + 1).toLowerCase();
	const title = note.title.toLowerCase();
	if (folderName !== title && !folderName.startsWith(`${title} `)) return false;

	// A name match only means "main note" if the folder holds more than this one note.
	return index.all.some((other) => other.folder === note.folder && other.path !== note.path);
}

/** The connections the note actually carries, named, so the user can see what to choose between. */
function connectionSummary(note: IndexedNote, type: ParentedType): string {
	const links = [
		...bucketsOn(note.note).map((name) => `bucket “${name}”`),
		...(type === 'task' ? projectsOn(note.note).map((name) => `project “${name}”`) : [])
	];
	return `It is connected to ${links.join(' and ')}.`;
}

function bucketMismatch(
	note: IndexedNote,
	projectBuckets: Map<string, string | null>
): Finding | null {
	const project = projectsOn(note.note)[0];
	if (!project) return null;

	const expected = projectBuckets.get(project.toLowerCase());
	if (!expected) return null;

	const actual = readBucket(note.note);
	if (actual && sameTarget(actual, expected)) return null;

	return {
		kind: 'bucket-mismatch',
		severity: 'notice',
		path: note.path,
		title: note.title,
		detail: actual
			? `Its project “${project}” is in bucket “${expected}”, but the task says “${actual}”.`
			: `Its project “${project}” is in bucket “${expected}”, but the task names no bucket — so Tasks.base lists it under Personal.`,
		suggestion: `Pick the project again in Lull Projects, or set buckets: [[${expected}]] in Obsidian.`
	};
}

const SEVERITY_ORDER: Record<Severity, number> = { blocking: 0, notice: 1 };

function bySeverityThenPath(a: Finding, b: Finding): number {
	const bySeverity = SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity];
	return bySeverity !== 0 ? bySeverity : a.path.localeCompare(b.path);
}
