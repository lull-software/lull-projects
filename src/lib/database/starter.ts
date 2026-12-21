import { MemoryDatabaseAdapter } from './adapter.memory';
import { DEFAULT_CONFIG, LULL_CONFIG_PATH } from './settings';

const TASK_TEMPLATE = `---
categories:
  - "[[Tasks]]"
status: Inbox
priority: Medium
buckets:
projects:
due:
do:
created: <% tp.date.now("YYYY-MM-DD") %>
done:
---
## Steps
-  [ ]

## Notes
`;

const PROJECT_TEMPLATE = `---
categories:
  - "[[Projects]]"
buckets:
status:
created: <% tp.date.now("YYYY-MM-DD") %>
start:
end:
---

## Tasks
`;

export function createStarterDatabase(name = 'Lull'): MemoryDatabaseAdapter {
	return new MemoryDatabaseAdapter(
		{
			[LULL_CONFIG_PATH]: `${JSON.stringify({ folders: DEFAULT_CONFIG.folders }, null, '\t')}\n`,
			'Templates/Task Template.md': TASK_TEMPLATE,
			'Templates/Project Template.md': PROJECT_TEMPLATE,
			'Buckets/Personal.md': '---\ntags:\n  - buckets\n---\n'
		},
		name
	);
}
