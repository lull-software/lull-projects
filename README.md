# Lull Projects

Lull Projects is the Lull app for tasks, projects, goals, and buckets. It is one of Lull's apps. Each app works on its own in the Lull database, one folder that holds whatever you and your agents need. Lull Projects keeps its notes in it as markdown. The central Lull app is [`lull-software/lull-app`](https://github.com/lull-software/lull-app).

Lull Projects has no server and no account. Each task, project, goal, and bucket is a markdown note, and each edit changes only the frontmatter line you asked to change.

## The Lull database

Everything Lull keeps sits in one folder, the Lull database. Lull Projects finds it the way every Lull app does: the folder this computer was pointed at, or `~/lull`. When that folder is no database yet, Lull Projects shows a setup step with two choices:

- **Start a new one.** It makes `~/lull` with a `.lull/` marker folder, starter templates, and one bucket.
- **Use a folder I already have**, such as an Obsidian vault. Lull Projects adds `.lull/config.json` to it and nothing else. It reads some Obsidian settings and writes none of them, so both apps can work on the same notes.

A company or an area of your life is a bucket, not a folder of its own.

See the [database spec](https://github.com/lull-software/lull-app/blob/main/docs/database-spec.md) for what a Lull database is and how an app finds it. [`docs/notes-format.md`](docs/notes-format.md) lists every file, folder, and frontmatter field that Lull Projects reads and writes. Daily notes and habits belong to [Lull Habits](https://github.com/lull-software/lull-habits).

## Views

- **Inbox.** Tasks with no do date and no due date.
- **Today.** Tasks planned for today or overdue.
- **Tasks.** All tasks in a list or a board, with filters and inline edits.
- **Projects.** Projects grouped by phase. The project page shows the stage pipeline from the project type's template.
- **Goals.** Goals grouped by status.
- **Buckets.** Sidebar filters that scope every view.
- **Note health.** Notes that Lull Projects cannot read as you meant them, with a fix for each.
- **Settings.** The Lull database, its folders, the project types, and the keyboard shortcuts.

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
npm run dev          # browser dev server with an in-memory sample
npm run tauri:dev    # desktop app on a real folder
npm test             # unit tests
LULL_AUDIT_DATABASE=/home/me/Notes npm test   # unit tests and tests on a real folder
npm run check && npm run lint && npm run build
cargo test --manifest-path src-tauri/Cargo.toml
```

To release, push a tag `vX.Y.Z` that matches `version` in `src-tauri/tauri.conf.json`. The release workflow builds the desktop installers and attaches them to a draft release.
