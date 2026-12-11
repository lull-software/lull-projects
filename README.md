# Lull

Lull is a desktop workspace for tasks, projects, goals, and habits. It keeps everything as plain markdown notes in a folder on your machine, in a quiet black and silver interface.

There is no database and no account. Each task, project, goal, and bucket is a markdown note, and each edit changes only the frontmatter line you asked to change.

## Workspaces

Lull opens one of two kinds of folder:

- A standalone Lull folder. Lull creates it with a `.lull/` marker folder, starter templates, and one bucket.
- An Obsidian vault. Lull reads some Obsidian settings and writes none of them, so both apps can work on the same notes.

[`docs/vault-spec.md`](docs/vault-spec.md) lists every file, folder, and frontmatter field that Lull reads and writes.

## Views

- **Inbox.** Tasks with no do date and no due date.
- **Today.** Tasks planned for today or overdue, with the habit bar on top when Lull Habits is installed.
- **Tasks.** All tasks in a list or a board, with filters and inline edits.
- **Projects.** Projects grouped by phase. The project page shows the stage pipeline from the project type's template.
- **Goals.** Goals grouped by status.
- **Buckets.** Sidebar filters that scope every view.
- **Apps.** Installs local apps from the registry in `static/plugins.json`. Lull Habits installs today. Lull Focus, Lull Assistant, and Lull Node setup are listed as planned.

## Lull Habits

Lull Habits tracks habits as true or false frontmatter properties in your daily notes. When you install it, Lull downloads the `habits` binary from GitHub Releases, checks it against `SHA256SUMS`, and points it at the open workspace. Lull then calls the `habits` CLI and reads its JSON output. Uninstall removes the binary and leaves your notes unchanged.

[`docs/app-registry-spec.md`](docs/app-registry-spec.md) gives the registry schema and the contract that an installable app's binary must follow.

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
