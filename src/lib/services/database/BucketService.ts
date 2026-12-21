import { createNote, joinPath, noteName, type DatabaseAdapter } from '$lib/database/adapter';
import { getString, parseNote, type ParsedNote } from '$lib/database/frontmatter';
import type { DatabaseIndex } from '$lib/database/notes';
import { readLullConfig } from '$lib/database/settings';
import type { Bucket } from '$lib/models/Bucket';

/** The tag a bucket note carries. */
export const BUCKET_TAG = 'buckets';

export class BucketService {
	private constructor(
		private readonly adapter: DatabaseAdapter,
		private readonly folder: string
	) {}

	static async open(adapter: DatabaseAdapter): Promise<BucketService> {
		const config = await readLullConfig(adapter);
		return new BucketService(adapter, config.folders.buckets);
	}

	/**
	 * Every bucket in the database, alphabetical.
	 *
	 * Synchronous: the index already holds each note parsed, so there is nothing left to await.
	 */
	listBuckets(index: DatabaseIndex): Bucket[] {
		return index
			.byTag(BUCKET_TAG)
			.map((note) => toBucket(note.path, note.note, note.title))
			.sort((a, b) => a.name.localeCompare(b.name));
	}

	async readBucket(path: string): Promise<Bucket> {
		return toBucket(path, parseNote(await this.adapter.read(path)));
	}

	/**
	 * Create a bucket note.
	 *
	 * The frontmatter is exactly what `Buckets/Personal.md` carries — the tag, and nothing else.
	 * A summary, a dashboard, anything more: the user adds those in Obsidian.
	 */
	async createBucket(name: string): Promise<Bucket> {
		const trimmed = name.trim();
		if (trimmed === '') throw new Error('A bucket needs a name.');

		const path = joinPath(this.folder, `${trimmed}.md`);
		await createNote(this.adapter, path, `---\ntags:\n  - ${BUCKET_TAG}\n---\n`);
		return this.readBucket(path);
	}
}

function toBucket(path: string, note: ParsedNote, title?: string): Bucket {
	return {
		path,
		name: title ?? noteName(path).replace(/^!/, ''),
		summary: getString(note, 'summary') ?? '',
		created: getString(note, 'created') ?? null
	};
}
