import { beforeEach, describe, expect, it } from 'vitest';
import { MemoryDatabaseAdapter } from '$lib/database/adapter.memory';
import { indexDatabase } from '$lib/database/notes';
import { ProjectService } from './ProjectService';

/** Copied verbatim from the real database's Templates/Project Template.md. */
const TEMPLATE = `---
categories:
  - "[[Projects]]"
buckets:
clients:
status:
created: <% tp.date.now("YYYY-MM-DD") %>
date: "[[<% tp.date.now('YYYY-MM-DD') %>]]"
start:
end:
---

## Tasks
![[Tasks.base#Project Tasks]]
`;

/** Copied verbatim from a real project note in the database. */
const REAL_PROJECT = `---
categories:
  - "[[Projects]]"
buckets:
  - "[[Student Events]]"
clients:
status: In Progress
created: 2026-08-01
date: "[[2026-08-01]]"
start: 2026-08-01
end:
---

## Tasks
![[Tasks.base#Project Tasks]]
`;

function database() {
	return new MemoryDatabaseAdapter(
		{
			'Templates/Project Template.md': TEMPLATE,
			'Projects/Marketing Website.md': REAL_PROJECT,
			'.obsidian/app.json': '{}'
		},
		'TrueFerret-Vault'
	);
}

let adapter: MemoryDatabaseAdapter;
let service: ProjectService;

beforeEach(async () => {
	adapter = database();
	service = await ProjectService.open(adapter);
});

/** What the manager does: build the index, then read projects out of it. */
async function projects() {
	return service.listProjects(await indexDatabase(adapter));
}

describe('reading', () => {
	it('parses frontmatter off a real project note', async () => {
		const project = await service.readProject('Projects/Marketing Website.md');

		expect(project.name).toBe('Marketing Website');
		expect(project.status).toBe('In Progress');
	});

	it('lists projects by category, not by folder', async () => {
		expect((await projects()).map((p) => p.name)).toEqual(['Marketing Website']);
	});

	it('finds a project that lives outside Projects/ entirely', async () => {
		// The real database has exactly this: Companies/lull-Software/lull.app/!lull.app.md. A folder
		// scan of Projects/ would never see it.
		await adapter.write(
			'Companies/lull-Software/lull.app/!lull.app.md',
			'---\ncategories:\n  - "[[Projects]]"\nstatus: In Progress\n---\n'
		);
		// The bang is Obsidian's file-list sorting device, not part of the title.
		expect((await projects()).map((p) => p.name)).toContain('lull.app');
	});

	it('ignores a note in Projects/ that claims no category', async () => {
		await adapter.write('Projects/Stray thought.md', '# Just writing\n');
		expect((await projects()).map((p) => p.name)).not.toContain('Stray thought');
	});

	it('excludes templates, the rule every .base already applies', async () => {
		expect((await projects()).map((p) => p.name)).not.toContain('Project Template');
	});

	it('defaults to an empty status for a note missing it', async () => {
		await adapter.write('Projects/Bare.md', '---\ncreated: 2026-01-01\n---\n');
		const project = await service.readProject('Projects/Bare.md');
		expect(project.status).toBe('');
	});
});

describe('creating', () => {
	it('creates a project from the real template, with the given title', async () => {
		const today = new Date('2026-09-08T12:00:00');
		const project = await service.createProject('lull.app', { today });

		expect(project.path).toBe('Projects/lull.app.md');
		expect(project.status).toBe('');
		expect(project.created).toBe('2026-09-08');
	});

	it('applies the given status on creation', async () => {
		const project = await service.createProject('New project', {
			status: 'Idea',
			today: new Date('2026-09-08T12:00:00')
		});

		expect(project.status).toBe('Idea');
	});

	it('refuses to overwrite an existing project', async () => {
		await service.createProject('Duplicate', { today: new Date('2026-01-01') });
		await expect(
			service.createProject('Duplicate', { today: new Date('2026-01-01') })
		).rejects.toThrow();
	});
});

describe('editing', () => {
	const path = 'Projects/Marketing Website.md';

	it('changes status', async () => {
		const project = await service.setStatus(path, 'On Hold');
		expect(project.status).toBe('On Hold');
	});

	it('only rewrites the bytes that changed', async () => {
		const before = await adapter.read(path);
		await service.setStatus(path, 'In Progress'); // already In Progress — should be a no-op
		expect(await adapter.read(path)).toBe(before);
	});
});

describe('ProjectService parents', () => {
	it('reads buckets: as the bucket a project sits in', async () => {
		const service = await ProjectService.open(database());
		const project = await service.readProject('Projects/Marketing Website.md');

		expect(project.parent).toEqual({ kind: 'bucket', name: 'Student Events' });
		expect(project.parentViolation).toBeNull();
	});

	it('reads a status the database wrote as a list', async () => {
		const adapter = database();
		await adapter.write(
			'Projects/Short - Lighting is everything.md',
			'---\ncategories:\n  - "[[Projects]]"\nbuckets:\n  - "[[Ferret Media]]"\nstatus:\n  - Idea\n---\n'
		);
		const service = await ProjectService.open(adapter);

		expect((await service.readProject('Projects/Short - Lighting is everything.md')).status).toBe(
			'Idea'
		);
	});

	it('moves a project to another bucket', async () => {
		const adapter = database();
		const service = await ProjectService.open(adapter);
		const project = await service.setParent('Projects/Marketing Website.md', {
			kind: 'bucket',
			name: 'Personal'
		});

		expect(project.parent).toEqual({ kind: 'bucket', name: 'Personal' });

		const raw = await adapter.read('Projects/Marketing Website.md');
		expect(raw).toContain('buckets:\n  - "[[Personal]]"');
		expect(raw).not.toContain('Student Events');
	});

	it('changes only the bucket line, in place, byte for byte', async () => {
		const adapter = database();
		const service = await ProjectService.open(adapter);
		await service.setParent('Projects/Marketing Website.md', { kind: 'bucket', name: 'Personal' });

		// Spelled out rather than diffed, because "only these bytes moved" is the whole claim.
		expect(await adapter.read('Projects/Marketing Website.md')).toBe(
			`---
categories:
  - "[[Projects]]"
buckets:
  - "[[Personal]]"
clients:
status: In Progress
created: 2026-08-01
date: "[[2026-08-01]]"
start: 2026-08-01
end:
---

## Tasks
![[Tasks.base#Project Tasks]]
`
		);
	});

	it('creates a project already in a bucket', async () => {
		const service = await ProjectService.open(database());
		const project = await service.createProject('Website Ferret Media', {
			parent: { kind: 'bucket', name: 'Ferret Media' }
		});

		expect(project.parent).toEqual({ kind: 'bucket', name: 'Ferret Media' });
	});

	it('refuses to connect a project to another project', async () => {
		const service = await ProjectService.open(database());
		await expect(
			service.setParent('Projects/Marketing Website.md', {
				kind: 'project',
				name: 'Other',
				bucket: null
			})
		).rejects.toThrow(/cannot be connected to a project/);
	});

	it('disconnects a project without disturbing its other properties', async () => {
		const adapter = database();
		const service = await ProjectService.open(adapter);
		const project = await service.setParent('Projects/Marketing Website.md', null);

		expect(project.parent).toBeNull();
		expect(project.status).toBe('In Progress');
		expect(await adapter.read('Projects/Marketing Website.md')).toContain('start: 2026-08-01');
	});
});

describe('project types', () => {
	const CONTENT_TEMPLATE = `---
categories:
  - "[[Projects]]"
type: Content
statuses: [Idea, Scripting, Filming, Editing, Review, Published]
status: Idea
content channel:
---

## Script
`;

	function typedDatabase() {
		return new MemoryDatabaseAdapter({
			'.obsidian/plugins/templater-obsidian/data.json': JSON.stringify({
				templates_folder: 'Templates',
				enable_folder_templates: true,
				folder_templates: [
					{ folder: 'Projects', template: 'Templates/Project Template.md' },
					{ folder: 'Projects/Videos', template: 'Templates/Content Project Template.md' }
				]
			}),
			'Templates/Project Template.md': TEMPLATE,
			'Templates/Content Project Template.md': CONTENT_TEMPLATE
		});
	}

	it('builds a new project from the template Templater maps its folder to', async () => {
		const adapter = typedDatabase();
		const service = await ProjectService.open(adapter);
		const project = await service.createProject('Why you wont lose your job to AI', {
			folder: 'Projects/Videos',
			today: new Date('2026-09-19T12:00:00')
		});

		expect(project.type).toBe('Content');
		expect(project.status).toBe('Idea');
		expect(await adapter.read(project.path)).toContain('## Script');
	});

	it('strips statuses from the created note, keeping only its type', async () => {
		const adapter = typedDatabase();
		const service = await ProjectService.open(adapter);
		const project = await service.createProject('Short - Lighting', { folder: 'Projects/Videos' });
		const raw = await adapter.read(project.path);

		// The pipeline belongs to the template. Copying it into every note would let the copies drift.
		expect(raw).not.toContain('statuses:');
		expect(raw).toContain('type: Content');
	});

	it('uses the plain project template for a folder mapped to it', async () => {
		const adapter = typedDatabase();
		const service = await ProjectService.open(adapter);
		const project = await service.createProject('Website', { folder: 'Projects' });

		expect(project.type).toBe('');
		expect(await adapter.read(project.path)).toContain('## Tasks');
	});

	it('takes an explicit template over the folder mapping', async () => {
		const adapter = typedDatabase();
		const service = await ProjectService.open(adapter);
		const project = await service.createProject('Explicit', {
			template: 'Templates/Content Project Template.md'
		});

		expect(project.type).toBe('Content');
	});

	it('reads the type off an existing note', async () => {
		const adapter = typedDatabase();
		await adapter.write(
			'Projects/Existing.md',
			'---\ncategories:\n  - "[[Projects]]"\ntype: Content\nstatus: Filming\n---\n'
		);
		const project = await (await ProjectService.open(adapter)).readProject('Projects/Existing.md');

		expect(project.type).toBe('Content');
		expect(project.status).toBe('Filming');
	});
});
