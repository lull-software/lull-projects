import { beforeEach, describe, expect, it, vi } from 'vitest';
import { auditManager, auditState } from '$lib/managers/AuditManager.svelte';
import { vaultManager, vaultState } from '$lib/managers/VaultManager.svelte';
import { BucketService } from '$lib/services/vault/BucketService';
import { GoalService } from '$lib/services/vault/GoalService';
import { ProjectService } from '$lib/services/vault/ProjectService';
import { TaskService } from '$lib/services/vault/TaskService';
import { auditVault } from './audit';
import { indexVault } from './notes';
import { readLullConfig } from './settings';
import { createStarterWorkspace } from './workspace';

const tauri = vi.hoisted(() => ({
	on: false,
	disk: new Set<string>(),
	calls: [] as { command: string; args: unknown }[],
	tasksIn: null as string | null
}));

vi.mock('$lib/vault/adapter.tauri', async (importOriginal) => ({
	...(await importOriginal<typeof import('$lib/vault/adapter.tauri')>()),
	isTauri: () => tauri.on
}));

vi.mock('@tauri-apps/plugin-fs', () => ({
	exists: async (path: string) => tauri.disk.has(path)
}));

vi.mock('@tauri-apps/api/core', () => ({
	invoke: async (command: string, args?: { path?: string }) => {
		tauri.calls.push({ command, args });
		if (command === 'tasks_home') {
			const vault = tauri.tasksIn;
			return { path: vault ?? args!.path, vault: vault && 'Notes' };
		}
		if (command === 'default_workspace_dir') return '/home/me/Lull';
		if (command === 'create_workspace') {
			tauri.disk.add(`${args!.path}/.lull`);
			return { path: args!.path, hasObsidian: false };
		}
	}
}));

const done = () => tauri.calls.filter((call) => call.command !== 'tasks_home');

const TODAY = new Date(2026, 11, 6);
const PERSONAL = { kind: 'bucket', name: 'Personal' } as const;

const filesUnder = async (adapter: ReturnType<typeof createStarterWorkspace>, folder: string) =>
	(await adapter.list(folder, { recursive: true, extensions: [''] })).map((f) => f.path);

describe('createStarterWorkspace', () => {
	it('holds the .lull marker, two templates and the Personal bucket, and no .obsidian', async () => {
		const workspace = createStarterWorkspace();

		expect(workspace.name).toBe('Lull');
		expect(await filesUnder(workspace, '.lull')).toEqual(['.lull/config.json']);
		expect(await filesUnder(workspace, '.obsidian')).toEqual([]);
		expect((await workspace.list('', { recursive: true })).map((f) => f.path)).toEqual([
			'Buckets/Personal.md',
			'Templates/Project Template.md',
			'Templates/Task Template.md'
		]);
	});

	it('takes a name', () => {
		expect(createStarterWorkspace('Home').name).toBe('Home');
	});

	it('writes a config Lull reads back', async () => {
		const config = await readLullConfig(createStarterWorkspace());
		expect(config.folders).toMatchObject({
			tasks: 'Tasks',
			projects: 'Projects',
			goals: 'Notes/Goals',
			buckets: 'Buckets'
		});
		const raw = JSON.parse(await createStarterWorkspace().read('.lull/config.json'));
		expect(raw.folders).toEqual(config.folders);
	});
});

describe('a standalone workspace, without Obsidian', () => {
	let workspace: ReturnType<typeof createStarterWorkspace>;
	beforeEach(() => {
		workspace = createStarterWorkspace();
	});

	it('creates and lists tasks from the starter template', async () => {
		const tasks = await TaskService.open(workspace);
		const task = await tasks.createTask('Write the README', { parent: PERSONAL, today: TODAY });

		expect(task).toMatchObject({
			path: 'Tasks/Write the README.md',
			status: 'Inbox',
			priority: 'Medium',
			bucket: 'Personal',
			created: '2026-12-06'
		});
		expect(await workspace.read(task.path)).not.toContain('<%');
		expect(tasks.listTasks(await indexVault(workspace)).map((t) => t.name)).toEqual([
			'Write the README'
		]);

		const done = await tasks.setStatus(task.path, 'Done', TODAY);
		expect(done).toMatchObject({ status: 'Done', done: '2026-12-06' });
	});

	it('creates and lists projects from the starter template', async () => {
		const projects = await ProjectService.open(workspace);
		const project = await projects.createProject('Launch', { parent: PERSONAL, today: TODAY });

		expect(project).toMatchObject({
			path: 'Projects/Launch.md',
			parent: PERSONAL,
			created: '2026-12-06'
		});
		expect(await workspace.read(project.path)).not.toContain('<%');
		expect(projects.listProjects(await indexVault(workspace)).map((p) => p.name)).toEqual([
			'Launch'
		]);
	});

	it('creates and lists goals', async () => {
		const goals = await GoalService.open(workspace);
		const goal = await goals.createGoal('Run a 10k', { parent: PERSONAL, today: TODAY });

		expect(goal).toMatchObject({ path: 'Notes/Goals/Run a 10k.md', parent: PERSONAL });
		expect(goals.listGoals(await indexVault(workspace)).map((g) => g.name)).toEqual(['Run a 10k']);
	});

	it('lists the Personal bucket and creates more', async () => {
		const buckets = await BucketService.open(workspace);
		expect(buckets.listBuckets(await indexVault(workspace)).map((b) => b.name)).toEqual([
			'Personal'
		]);

		await buckets.createBucket('Work');
		expect(buckets.listBuckets(await indexVault(workspace)).map((b) => b.path)).toEqual([
			'Buckets/Personal.md',
			'Buckets/Work.md'
		]);
	});

	it('audits clean once it holds work', async () => {
		await (await TaskService.open(workspace)).createTask('A', { parent: PERSONAL, today: TODAY });
		await (await ProjectService.open(workspace)).createProject('B', { parent: PERSONAL });
		await (await GoalService.open(workspace)).createGoal('C', { parent: PERSONAL });

		const findings = auditVault(await indexVault(workspace), {
			typedFolders: ['Tasks', 'Projects', 'Companies', 'Notes/Goals', 'Buckets'],
			bucketsFolder: 'Buckets'
		});
		expect(findings).toEqual([]);
	});

	it('still reports problems, so a clean audit means something', async () => {
		await workspace.write(
			'Tasks/Lost.md',
			'---\ncategories:\n  - "[[Tasks]]"\nbuckets:\n  - "[[Nope]]"\n---\n'
		);
		const findings = auditVault(await indexVault(workspace), {
			typedFolders: ['Tasks'],
			bucketsFolder: 'Buckets'
		});
		expect(findings.map((f) => f.kind)).toEqual(['unknown-bucket']);
	});
});

describe('vaultManager workspaces', () => {
	beforeEach(() => {
		tauri.on = false;
		tauri.disk.clear();
		tauri.tasksIn = null;
		tauri.calls = [];
		vaultManager.close();
	});

	it('creates an in-memory workspace in a plain browser and the audit runs on it', async () => {
		await vaultManager.createWorkspace();

		expect(vaultState).toMatchObject({
			status: 'ready',
			isSample: false,
			hasObsidian: false,
			error: null
		});
		expect(vaultState.adapter?.name).toBe('Lull');
		expect(await vaultState.adapter?.exists('.lull/config.json')).toBe(true);

		await auditManager.run();
		expect(auditState).toMatchObject({ error: null, findings: [], notesChecked: 1 });
		expect(tauri.calls).toEqual([]);
	});

	it('has no default folder in a plain browser', async () => {
		expect(await vaultManager.defaultWorkspaceDir()).toBeNull();
	});

	it('marks the sample workspace as an Obsidian vault', () => {
		vaultManager.openSample();
		expect(vaultState).toMatchObject({ status: 'ready', isSample: true, hasObsidian: true });
	});

	it('opens a folder that has only .lull', async () => {
		tauri.disk.add('/home/me/Notes/.lull');
		await vaultManager.openPath('/home/me/Notes');

		expect(vaultState).toMatchObject({ status: 'ready', hasObsidian: false, error: null });
		expect(vaultState.adapter?.root).toBe('/home/me/Notes');
		expect(tauri.calls).toContainEqual({
			command: 'allow_vault',
			args: { path: '/home/me/Notes' }
		});
	});

	it('opens an Obsidian vault and says it has Obsidian', async () => {
		tauri.disk.add('/home/me/Vault/.obsidian');
		await vaultManager.openPath('/home/me/Vault');
		expect(vaultState).toMatchObject({ status: 'ready', hasObsidian: true });
	});

	it('refuses a folder with neither, in plain words', async () => {
		await vaultManager.openPath('/home/me/Downloads');

		expect(vaultState.status).toBe('error');
		expect(vaultState.adapter).toBeNull();
		expect(vaultState.error).toBe(
			'This folder is not a Lull workspace or an Obsidian vault yet. Create a workspace or choose an Obsidian vault.'
		);
	});

	it('creates the workspace in the default place on desktop, then opens it', async () => {
		tauri.on = true;
		await vaultManager.createWorkspace();

		expect(done().map((c) => c.command)).toEqual([
			'default_workspace_dir',
			'create_workspace',
			'allow_vault'
		]);
		expect(done()[1].args).toEqual({ path: '/home/me/Lull' });
		expect(vaultState).toMatchObject({ status: 'ready', isSample: false, hasObsidian: false });
		expect(vaultState.adapter?.root).toBe('/home/me/Lull');
	});

	it('creates the workspace where asked on desktop', async () => {
		tauri.on = true;
		await vaultManager.createWorkspace('/data/Work');

		expect(done()[0]).toEqual({ command: 'create_workspace', args: { path: '/data/Work' } });
		expect(vaultState.adapter?.root).toBe('/data/Work');
	});

	it('opens the Obsidian vault that the workspace keeps tasks in, and follows a change', async () => {
		tauri.on = true;
		tauri.disk.add('/home/me/Lull/.lull').add('/home/me/Notes/.obsidian');
		tauri.tasksIn = '/home/me/Notes';
		await vaultManager.openPath('/home/me/Lull');

		expect(vaultState).toMatchObject({ status: 'ready', workspace: '/home/me/Lull' });
		expect(vaultState.adapter?.root).toBe('/home/me/Notes');
		expect(vaultState.hasObsidian).toBe(true);

		const before = vaultState.adapter;
		await vaultManager.followTasks();
		expect(vaultState.adapter).toBe(before);

		tauri.tasksIn = null;
		await vaultManager.followTasks();
		expect(vaultState.adapter?.root).toBe('/home/me/Lull');
	});

	it('adds no starter notes to a workspace that keeps tasks in Obsidian', async () => {
		tauri.on = true;
		tauri.disk.add('/home/me/Notes/.obsidian');
		tauri.tasksIn = '/home/me/Notes';
		await vaultManager.createWorkspace();

		expect(tauri.calls.map((call) => call.command)).not.toContain('create_workspace');
		expect(vaultState.adapter?.root).toBe('/home/me/Notes');
	});

	it('opens the workspace folder in the file manager on desktop', async () => {
		tauri.on = true;
		tauri.disk.add('/home/me/Notes/.lull');
		await vaultManager.openPath('/home/me/Notes');
		await vaultManager.openFolder();

		expect(tauri.calls.at(-1)).toEqual({
			command: 'open_workspace_folder',
			args: { path: '/home/me/Notes' }
		});
	});
});
