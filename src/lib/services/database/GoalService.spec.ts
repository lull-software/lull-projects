import { beforeEach, describe, expect, it } from 'vitest';
import { MemoryDatabaseAdapter } from '$lib/database/adapter.memory';
import { indexDatabase } from '$lib/database/notes';
import { GoalService } from './GoalService';

const GOAL = `---
categories:
  - "[[Goals]]"
status: In Progress
buckets:
  - "[[Ferret Media]]"
created: 2026-09-01
---
`;

let adapter: MemoryDatabaseAdapter;
let service: GoalService;

beforeEach(async () => {
	adapter = new MemoryDatabaseAdapter({
		'.obsidian/app.json': '{}',
		'Notes/Goals/Ship lull-projects.md': GOAL,
		'Projects/Marketing Website.md': '---\ncategories:\n  - "[[Projects]]"\n---\n'
	});
	service = await GoalService.open(adapter);
});

async function goals() {
	return service.listGoals(await indexDatabase(adapter));
}

describe('reading', () => {
	it('lists goals by category', async () => {
		expect((await goals()).map((g) => g.name)).toEqual(['Ship lull-projects']);
	});

	it('reads buckets: as the bucket a goal sits in', async () => {
		const goal = await service.readGoal('Notes/Goals/Ship lull-projects.md');
		expect(goal.parent).toEqual({ kind: 'bucket', name: 'Ferret Media' });
		expect(goal.status).toBe('In Progress');
	});

	it('does not confuse a project for a goal', async () => {
		expect((await goals()).map((g) => g.name)).not.toContain('Marketing Website');
	});

	it('reads a status the database wrote as a list', async () => {
		await adapter.write(
			'Goals/Listed.md',
			'---\ncategories:\n  - "[[Goals]]"\nstatus:\n  - Idea\n---\n'
		);
		expect((await service.readGoal('Goals/Listed.md')).status).toBe('Idea');
	});
});

describe('creating', () => {
	it('creates a goal connected to a bucket', async () => {
		const goal = await service.createGoal('Learn Rust', {
			status: 'Idea',
			parent: { kind: 'bucket', name: 'Personal' },
			today: new Date('2026-09-19T12:00:00')
		});

		expect(goal.path).toBe('Notes/Goals/Learn Rust.md');
		expect(goal.parent).toEqual({ kind: 'bucket', name: 'Personal' });
		expect(await adapter.read(goal.path)).toBe(
			'---\ncategories:\n  - "[[Goals]]"\nstatus: Idea\ncreated: 2026-09-19\nbuckets:\n  - "[[Personal]]"\n---\n'
		);
	});

	it('creates a goal with no connection at all', async () => {
		const goal = await service.createGoal('Someday', { today: new Date('2026-09-19T12:00:00') });
		expect(goal.parent).toBeNull();
		expect(await adapter.read(goal.path)).not.toContain('buckets:');
	});

	it('refuses to connect a goal to a project', async () => {
		await expect(
			service.createGoal('Wrong', {
				parent: { kind: 'project', name: 'Marketing Website', bucket: null }
			})
		).rejects.toThrow(/goal cannot be connected to a project/);
	});

	it('refuses an empty name', async () => {
		await expect(service.createGoal('  ')).rejects.toThrow(/needs a name/);
	});
});

describe('editing', () => {
	const path = 'Notes/Goals/Ship lull-projects.md';

	it('changes status', async () => {
		expect((await service.setStatus(path, 'Done')).status).toBe('Done');
	});

	it('only rewrites the bytes that changed', async () => {
		const before = await adapter.read(path);
		await service.setStatus(path, 'In Progress');
		expect(await adapter.read(path)).toBe(before);
	});

	it('moves a goal to another bucket', async () => {
		const goal = await service.setParent(path, { kind: 'bucket', name: 'Personal' });

		expect(goal.parent).toEqual({ kind: 'bucket', name: 'Personal' });
		expect(goal.parentViolation).toBeNull();
		expect(await adapter.read(path)).not.toContain('Ferret Media');
	});
});
