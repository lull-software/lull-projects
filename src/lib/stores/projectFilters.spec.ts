import { describe, expect, it } from 'vitest';
import type { Bucket } from '$lib/models/Bucket';
import type { Goal } from '$lib/models/Goal';
import type { Project } from '$lib/models/Project';
import { defaultType, type ProjectType } from '$lib/models/ProjectType';
import type { Task } from '$lib/models/Task';
import {
	bucketOptions,
	bucketParent,
	filterGoals,
	filterProjects,
	goalPhase,
	groupGoals,
	projectDetailHref,
	projectProgress,
	projectStatuses,
	stageStrip,
	tasksForProject
} from './projectFilters';

const CONTENT: ProjectType = {
	name: 'Content',
	template: 'Templates/Content Project Template.md',
	statuses: ['Idea', 'Scripting', 'Filming', 'Editing', 'Review', 'Published'],
	terminal: ['Published'],
	folders: ['Projects/Videos']
};
const TYPES = [CONTENT];

function project(name: string, fields: Partial<Project> = {}): Project {
	return {
		path: `Projects/${name}.md`,
		name,
		status: '',
		type: '',
		parent: null,
		parentViolation: null,
		created: null,
		...fields
	};
}

function goal(name: string, fields: Partial<Goal> = {}): Goal {
	return {
		path: `Notes/Goals/${name}.md`,
		name,
		status: '',
		parent: null,
		parentViolation: null,
		created: null,
		...fields
	};
}

function task(name: string, fields: Partial<Task> = {}): Task {
	return {
		path: `Tasks/${name}.md`,
		name,
		status: 'Unstarted',
		priority: 'Medium',
		parent: null,
		parentViolation: null,
		bucket: null,
		projects: [],
		due: null,
		doDate: null,
		created: null,
		done: null,
		steps: [],
		notes: '',
		...fields
	};
}

const inBucket = (name: string) => ({ parent: { kind: 'bucket' as const, name } });
const names = (items: { name: string }[]) => items.map((i) => i.name);

describe('filterProjects', () => {
	const projects = [
		project('Website', { status: 'In Progress', ...inBucket('Student Events') }),
		project('Rebrand', { status: 'Idea', ...inBucket('Fig Sphinx') }),
		project('Archive', { status: 'Done', ...inBucket('Student Events') }),
		project('Unsorted'),
		project('Launch video', { type: 'Content', status: 'Filming', ...inBucket('lull Software') }),
		project('Old video', { type: 'content', status: 'Published', ...inBucket('lull Software') }),
		project('Pitch', { type: 'Content', status: 'Idea' })
	];

	it('groups by phase, moving first and finished last, alphabetical within each', () => {
		const groups = filterProjects(projects, TYPES, null);
		expect(groups.map((g) => [g.phase, names(g.projects)])).toEqual([
			['active', ['Launch video', 'Website']],
			['idea', ['Pitch', 'Rebrand', 'Unsorted']],
			['done', ['Archive', 'Old video']]
		]);
	});

	it("reads each project's phase from its own pipeline", () => {
		const onDefault = project('Typo', { type: 'Nonexistent', status: 'Published' });
		const groups = filterProjects([onDefault, projects[5]], TYPES, null);
		expect(groups.map((g) => [g.phase, names(g.projects)])).toEqual([
			['active', ['Typo']],
			['done', ['Old video']]
		]);
	});

	it('narrows to the active bucket, ignoring case, and leaves out empty groups', () => {
		const groups = filterProjects(projects, TYPES, 'student events');
		expect(groups.map((g) => [g.phase, names(g.projects)])).toEqual([
			['active', ['Website']],
			['done', ['Archive']]
		]);
	});

	it('keeps only the statuses asked for, an unset status matching none', () => {
		const groups = filterProjects(projects, TYPES, null, { statuses: ['idea', 'Done'], types: [] });
		expect(groups.flatMap((g) => names(g.projects))).toEqual(['Pitch', 'Rebrand', 'Archive']);
	});

	it('keeps only the types asked for, an undefined type counting as the default', () => {
		const withTypo = [...projects, project('Typo', { type: 'Nonexistent', status: 'Idea' })];
		const content = filterProjects(withTypo, TYPES, null, { statuses: [], types: ['Content'] });
		expect(content.flatMap((g) => names(g.projects))).toEqual([
			'Launch video',
			'Pitch',
			'Old video'
		]);
		const plain = filterProjects(withTypo, TYPES, null, { statuses: [], types: [''] });
		expect(plain.flatMap((g) => names(g.projects))).toEqual([
			'Website',
			'Rebrand',
			'Typo',
			'Unsorted',
			'Archive'
		]);
	});

	it('returns nothing when nothing matches', () => {
		expect(filterProjects(projects, TYPES, 'Nobody')).toEqual([]);
		expect(filterProjects([], TYPES, null)).toEqual([]);
	});
});

describe('projectStatuses', () => {
	it('lists each pipeline in order, then statuses only the notes hold, once each', () => {
		const projects = [
			project('a', { status: 'Blocked' }),
			project('b', { status: 'in progress' }),
			project('c')
		];
		expect(projectStatuses(projects, TYPES)).toEqual([
			'Idea',
			'In Progress',
			'On Hold',
			'Done',
			'Scripting',
			'Filming',
			'Editing',
			'Review',
			'Published',
			'Blocked'
		]);
	});
});

describe('stageStrip', () => {
	const strip = (status: string, type: ProjectType) =>
		stageStrip(status, type).map(({ stage, state }) => `${stage}:${state}`);

	it('marks the stages behind the current one as passed, ignoring case', () => {
		expect(strip('filming', CONTENT)).toEqual([
			'Idea:passed',
			'Scripting:passed',
			'Filming:current',
			'Editing:upcoming',
			'Review:upcoming',
			'Published:upcoming'
		]);
	});

	it('shows every stage as upcoming while no status is set', () => {
		expect(strip('', defaultType())).toEqual([
			'Idea:upcoming',
			'In Progress:upcoming',
			'On Hold:upcoming',
			'Done:upcoming'
		]);
	});

	it('puts a status the pipeline does not list after it, passing nothing', () => {
		expect(strip('In Progress', CONTENT)).toEqual([
			'Idea:upcoming',
			'Scripting:upcoming',
			'Filming:upcoming',
			'Editing:upcoming',
			'Review:upcoming',
			'Published:upcoming',
			'In Progress:current'
		]);
	});
});

describe('tasksForProject', () => {
	const tasks = [
		task('linked', { projects: ['Marketing Website'] }),
		task('other case', { projects: ['marketing website'] }),
		task('second of two', { projects: ['Rebrand', 'Marketing Website'] }),
		task('parent only', {
			parent: { kind: 'project', name: 'Marketing Website', bucket: null }
		}),
		task('same bucket, no project', { bucket: 'Marketing Website' }),
		task('another project', { projects: ['Rebrand'] })
	];

	it('finds tasks naming the project, or parented to it, ignoring case', () => {
		expect(names(tasksForProject(tasks, 'Marketing Website'))).toEqual([
			'linked',
			'other case',
			'second of two',
			'parent only'
		]);
	});

	it('finds nothing for a project no task names', () => {
		expect(tasksForProject(tasks, 'Podcast')).toEqual([]);
	});
});

describe('projectProgress', () => {
	it('counts the project tasks and how many are done', () => {
		const tasks = [
			task('a', { projects: ['Site'], status: 'Done' }),
			task('b', { projects: ['Site'], status: 'In Progress' }),
			task('c', { projects: ['Site'], status: 'Done' }),
			task('d', { projects: ['Elsewhere'], status: 'Done' })
		];
		expect(projectProgress(tasks, 'Site')).toEqual({ total: 3, done: 2 });
		expect(projectProgress(tasks, 'Nothing')).toEqual({ total: 0, done: 0 });
	});
});

describe('projectDetailHref', () => {
	it('carries the database path in the query string, encoded', () => {
		expect(projectDetailHref('Projects/Podcast/!Podcast.md')).toBe(
			'/projects/detail?path=Projects%2FPodcast%2F!Podcast.md'
		);
		expect(projectDetailHref('Projects/R&D #2.md')).toBe(
			'/projects/detail?path=Projects%2FR%26D%20%232.md'
		);
	});

	it('round-trips through the URL the detail page reads', () => {
		const path = 'Projects/Videos/Q&A? 100% done.md';
		const url = new URL(projectDetailHref(path), 'http://localhost');
		expect(url.pathname).toBe('/projects/detail');
		expect(url.searchParams.get('path')).toBe(path);
	});
});

describe('filterGoals', () => {
	const goals = [
		goal('Ship 1.0', { status: 'In Progress', ...inBucket('lull Software') }),
		goal('Half marathon', { status: 'Idea', ...inBucket('Personal') }),
		goal('Learn Dutch', { status: 'done', ...inBucket('personal') }),
		goal('Loose')
	];

	it('keeps every goal with no bucket or status asked for', () => {
		expect(names(filterGoals(goals, null))).toEqual([
			'Ship 1.0',
			'Half marathon',
			'Learn Dutch',
			'Loose'
		]);
	});

	it('narrows to the active bucket, ignoring case', () => {
		expect(names(filterGoals(goals, 'Personal'))).toEqual(['Half marathon', 'Learn Dutch']);
	});

	it('narrows to the statuses asked for, ignoring case', () => {
		expect(names(filterGoals(goals, null, ['Done', 'Idea']))).toEqual([
			'Half marathon',
			'Learn Dutch'
		]);
		expect(names(filterGoals(goals, 'Personal', ['In Progress']))).toEqual([]);
	});
});

describe('groupGoals', () => {
	it('orders the quick picks, then other statuses, then unset, with Done last', () => {
		const groups = groupGoals([
			goal('z done', { status: 'Done' }),
			goal('unset'),
			goal('waiting', { status: 'Waiting' }),
			goal('blocked', { status: 'Blocked' }),
			goal('held', { status: 'On Hold' }),
			goal('b idea', { status: 'Idea' }),
			goal('a idea', { status: 'idea' }),
			goal('moving', { status: 'In Progress' })
		]);
		expect(groups.map((g) => [g.status, names(g.goals)])).toEqual([
			['In Progress', ['moving']],
			['Idea', ['a idea', 'b idea']],
			['On Hold', ['held']],
			['Blocked', ['blocked']],
			['Waiting', ['waiting']],
			['', ['unset']],
			['Done', ['z done']]
		]);
	});

	it('returns no groups for no goals', () => {
		expect(groupGoals([])).toEqual([]);
	});
});

describe('goalPhase', () => {
	it('reads goals on the default pipeline', () => {
		expect(goalPhase('')).toBe('idea');
		expect(goalPhase('Idea')).toBe('idea');
		expect(goalPhase('In Progress')).toBe('active');
		expect(goalPhase('On Hold')).toBe('active');
		expect(goalPhase('done')).toBe('done');
	});
});

describe('bucketOptions', () => {
	const buckets: Bucket[] = [
		{ path: 'Buckets/Personal.md', name: 'Personal', summary: '', created: null },
		{ path: 'Buckets/lull Software.md', name: 'lull Software', summary: '', created: null }
	];

	it('offers no bucket first, then each bucket, checking the current one', () => {
		const options = bucketOptions(buckets, { kind: 'bucket', name: 'personal' });
		expect(options.map((o) => [o.id, o.label, o.checked])).toEqual([
			['', 'No bucket', false],
			['Personal', 'Personal', true],
			['lull Software', 'lull Software', false]
		]);
	});

	it('checks no bucket when there is none', () => {
		expect(
			bucketOptions(buckets, null)
				.filter((o) => o.checked)
				.map((o) => o.id)
		).toEqual(['']);
	});

	it('maps a picked entry back to a parent', () => {
		expect(bucketParent('')).toBeNull();
		expect(bucketParent('Personal')).toEqual({ kind: 'bucket', name: 'Personal' });
	});
});
