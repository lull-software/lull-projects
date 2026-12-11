# Lull Projects

Lull Projects is the Lull app for tasks, projects, goals, and buckets. It is one of Lull's apps. Each app works on its own on a folder of markdown notes or an Obsidian vault. The central Lull app is [`lull-software/lull-app`](https://github.com/lull-software/lull-app).

Lull Projects has no database and no account. Each task, project, goal, and bucket is a markdown note, and each edit changes only the frontmatter line you asked to change.

## Workspaces

Lull Projects opens one of two kinds of folder:

- A standalone Lull folder. Lull Projects creates it with a `.lull/` marker folder, starter templates, and one bucket.
- An Obsidian vault. Lull Projects reads some Obsidian settings and writes none of them, so both apps can work on the same notes.

[`docs/vault-spec.md`](docs/vault-spec.md) lists every file, folder, and frontmatter field that Lull Projects reads and writes. Daily notes and habits belong to [Lull Habits](https://github.com/lull-software/lull-habits).

## Views

- **Inbox.** Tasks with no do date and no due date.
- **Today.** Tasks planned for today or overdue.
- **Tasks.** All tasks in a list or a board, with filters and inline edits.
- **Projects.** Projects grouped by phase. The project page shows the stage pipeline from the project type's template.
- **Goals.** Goals grouped by status.
- **Buckets.** Sidebar filters that scope every view.
- **Note health.** Notes that Lull Projects cannot read as you meant them, with a fix for each.
- **Settings.** The workspace, its folders, the project types, and the keyboard shortcuts.

## Shortcuts

- `Ctrl+K` opens the command palette. It acts on the selected tasks.
- `C` creates a task.
- `J` moves the focus down, and `K` moves it up.
- `Space` or `Enter` opens and closes the task panel.
- `X` selects a row.
- `S`, `P`, and `B` set the status, the priority, and the bucket.
- `D` sets the do date to today.
- `O` opens the note in Obsidian.
- `G` followed by `I`, `T`, `A`, `P`, or `G` goes to Inbox, Today, Tasks, Projects, or Goals.

## Development

```sh
npm install
npm run dev          # browser dev server with an in-memory sample workspace
npm run tauri:dev    # desktop app on a real folder
npm test             # unit tests
LULL_VAULT=/path/to/vault npm test   # unit tests and real-vault tests
npm run check && npm run lint && npm run build
cargo test --manifest-path src-tauri/Cargo.toml
```

To release, push a tag `vX.Y.Z` that matches `version` in `src-tauri/tauri.conf.json`. The release workflow builds the desktop installers and attaches them to a draft release.
