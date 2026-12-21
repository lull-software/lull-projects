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
	database: '/home/me/lull',
	picked: null as string | null,
	calls: [] as { command: string; args: unknown }[]
}));

vi.mock('$app/environment', () => ({ browser: true }));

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
		if (command === 'database_use') {
			if (args!.path === '/') throw 'Choose a folder inside your home folder';
			tauri.database = args!.path!;
			tauri.disk.add(`${tauri.database}/.lull`);
		}
		if (command === 'database_start') {
			tauri.database = '/home/me/lull';
			tauri.disk.add('/home/me/lull/.lull');
		}
		if (command.startsWith('database')) {
			return {
				path: tauri.database,
				open: tauri.disk.has(`${tauri.database}/.lull`),
				fresh: '/home/me/lull'
			};
		}
	}
}));

vi.mock('@tauri-apps/plugin-dialog', () => ({ open: async () => tauri.picked }));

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

describe('vaultManager', () => {
	beforeEach(() => {
		tauri.on = false;
		tauri.disk.clear();
		tauri.database = '/home/me/lull';
		tauri.picked = null;
		tauri.calls = [];
		vaultManager.close();
	});

	it('starts a database in memory in a plain browser and the audit runs on it', async () => {
		await vaultManager.start();

		expect(vaultState).toMatchObject({
			status: 'ready',
			isSample: false,
			hasObsidian: false,
			error: null
		});
		expect(await vaultState.adapter?.exists('.lull/config.json')).toBe(true);

		await auditManager.run();
		expect(auditState).toMatchObject({ error: null, findings: [], notesChecked: 1 });
		expect(tauri.calls).toEqual([]);
	});

	it('marks the sample as an Obsidian vault', () => {
		vaultManager.openSample();
		expect(vaultState).toMatchObject({ status: 'ready', isSample: true, hasObsidian: true });
	});

	it('opens the database this computer points at', async () => {
		tauri.on = true;
		tauri.database = '/home/me/Notes';
		tauri.disk.add('/home/me/Notes/.lull');
		await vaultManager.restore();

		expect(vaultState).toMatchObject({ status: 'ready', hasObsidian: false, error: null });
		expect(vaultState.adapter?.root).toBe('/home/me/Notes');
		expect(tauri.calls).toEqual([
			{ command: 'database', args: undefined },
			{ command: 'allow_vault', args: { path: '/home/me/Notes' } }
		]);
	});

	it('says an Obsidian vault has Obsidian', async () => {
		tauri.on = true;
		tauri.database = '/home/me/Vault';
		tauri.disk.add('/home/me/Vault/.lull').add('/home/me/Vault/.obsidian');
		await vaultManager.restore();
		expect(vaultState).toMatchObject({ status: 'ready', hasObsidian: true });
	});

	it('shows the setup step and opens nothing when the folder is no database yet', async () => {
		tauri.on = true;
		tauri.database = '/home/me/Notes';
		await vaultManager.restore();

		expect(vaultState).toMatchObject({ status: 'idle', adapter: null, error: null });
		expect(vaultState.found).toEqual({
			path: '/home/me/Notes',
			open: false,
			fresh: '/home/me/lull'
		});
		expect(tauri.calls).toEqual([{ command: 'database', args: undefined }]);
	});

	it('starts a new database on desktop, then opens it', async () => {
		tauri.on = true;
		await vaultManager.start();

		expect(tauri.calls).toEqual([
			{ command: 'database_start', args: undefined },
			{ command: 'allow_vault', args: { path: '/home/me/lull' } }
		]);
		expect(vaultState).toMatchObject({ status: 'ready', isSample: false, hasObsidian: false });
		expect(vaultState.adapter?.root).toBe('/home/me/lull');
	});

	it('makes a chosen folder the database, then opens it', async () => {
		tauri.on = true;
		tauri.picked = '/home/me/Vault';
		tauri.disk.add('/home/me/Vault/.obsidian');
		await vaultManager.useFolder();

		expect(tauri.calls).toEqual([
			{ command: 'database_use', args: { path: '/home/me/Vault' } },
			{ command: 'allow_vault', args: { path: '/home/me/Vault' } }
		]);
		expect(vaultState).toMatchObject({ status: 'ready', hasObsidian: true });
		expect(vaultState.adapter?.root).toBe('/home/me/Vault');
	});

	it('changes nothing when no folder is chosen', async () => {
		tauri.on = true;
		await vaultManager.start();
		tauri.calls = [];
		await vaultManager.useFolder();

		expect(tauri.calls).toEqual([]);
		expect(vaultState.adapter?.root).toBe('/home/me/lull');
	});

	it('says why a folder cannot be used', async () => {
		tauri.on = true;
		tauri.picked = '/';
		await vaultManager.useFolder();

		expect(vaultState).toMatchObject({
			status: 'error',
			adapter: null,
			error: 'Choose a folder inside your home folder'
		});
	});

	it('opens the database folder in the file manager on desktop', async () => {
		tauri.on = true;
		await vaultManager.start();
		await vaultManager.openFolder();

		expect(tauri.calls.at(-1)).toEqual({
			command: 'open_workspace_folder',
			args: { path: '/home/me/lull' }
		});
	});
});
