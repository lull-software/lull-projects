# Lull vault format, version 0

A Lull workspace is a folder of Markdown notes. This page lists the files, folders, and frontmatter fields that Lull reads and writes. Any app that follows it can share a workspace with Lull.

Version 0 can still change before version 1. The source of truth is `src/lib/vault/` and `src/lib/models/` in this repository, and `crates/lull-habits-core/` in [lull-habits](https://github.com/lull-software/lull-habits) for daily notes and habits.

## Workspace root

A workspace is any folder. Two dot-folders at its root carry settings.

| Path                | Required | Owner     | Purpose                                                                                                                        |
| ------------------- | -------- | --------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `.lull/config.json` | No       | Lull apps | Which folders hold which kind of note.                                                                                         |
| `.obsidian/`        | No       | Obsidian  | Obsidian's settings. The Lull app reads some of them and writes none; Lull Habits updates `.obsidian/types.json` when present. |

### `.lull/config.json`

```json
{
	"version": 1,
	"folders": {
		"tasks": "Tasks",
		"projects": "Projects",
		"goals": "Notes/Goals",
		"buckets": "Buckets",
		"inbox": "_Inbox Notes"
	}
}
```

| Key                 | Type    | Default        | Meaning                                                                |
| ------------------- | ------- | -------------- | ---------------------------------------------------------------------- |
| `version`           | integer | `1`            | Format version. Readers ignore it in version 0.                        |
| `folders.tasks`     | string  | `Tasks`        | Where new tasks go.                                                    |
| `folders.projects`  | string  | `Projects`     | Where new projects go.                                                 |
| `folders.goals`     | string  | `Notes/Goals`  | Where new goals go.                                                    |
| `folders.buckets`   | string  | `Buckets`      | Where new buckets go.                                                  |
| `folders.inbox`     | string  | `_Inbox Notes` | Where Obsidian puts new notes. Not a typed folder.                     |
| `folders.companies` | string  | `Companies`    | Read for notes with no category. `create_workspace` does not write it. |

A missing key takes its default. A missing or malformed file means every default. A writer keeps every key it does not own, so two Lull apps can share the file.

Folders decide only where a new note goes. A note's type comes from its frontmatter. See [Categories and buckets](#categories-and-buckets).

### `.obsidian/`

Lull reads these files when they exist and never writes inside `.obsidian/`, `.git/`, or `.trash/`.

| File                                             | Keys read                                                                                                 | Used for                                     |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| `.obsidian/app.json`                             | `newFileFolderPath`                                                                                       | The inbox folder.                            |
| `.obsidian/plugins/templater-obsidian/data.json` | `templates_folder`, `enable_folder_templates`, `folder_templates[].folder`, `folder_templates[].template` | Which template a new project gets.           |
| `.obsidian/daily-notes.json`                     | `folder`, `format`, `template`                                                                            | Where daily notes live. Read by Lull Habits. |

Lull Habits also writes `.obsidian/types.json` when `.obsidian/` exists. See [Daily notes and habits](#daily-notes-and-habits).

### A new workspace

`create_workspace` makes these folders when they are missing:

- `Tasks`
- `Projects`
- `Notes/Goals`
- `Buckets`
- `Daily Notes`
- `Templates`
- `.lull`

It then writes each of these files only when no file exists at that path:

- `.lull/config.json`, as shown above.
- `Templates/Task Template.md`, as shown in [Task](#task).
- `Templates/Project Template.md`, as shown in [Project](#project).
- `Buckets/Personal.md`, as shown in [Bucket](#bucket).

A second call writes nothing that already exists. It never changes an existing note.

### Paths

Every path inside a workspace is relative to the workspace root and uses `/` between folders. A path never starts with `/` or a drive letter, and no segment is `..`.

A note whose file name contains `template`, in any case, is a template. Lull does not list templates as tasks, projects, goals, or buckets.

## Notes and frontmatter

A note is a `.md` file. Its frontmatter starts when the first line of the file is `---`. It ends at the next line that is `---`, with optional trailing spaces. A note without that first line has no frontmatter.

These value formats appear in every note type:

- A date is a `YYYY-MM-DD` string, such as `2026-12-06`.
- A link is an Obsidian wikilink in double quotes, such as `"[[Personal]]"`.
- A link field holds a block list of links, even when it holds one link.
- An empty field is the key with no value, such as `due:`.

Lull reads three link shapes and resolves each by its last path segment, ignoring case:

| Shape          | Example                                 | Resolves to      |
| -------------- | --------------------------------------- | ---------------- |
| Name           | `"[[Personal]]"`                        | `Personal`       |
| Path and alias | `"[[Categories/Companies\|Companies]]"` | `Companies`      |
| Main note      | `"[[!Dark Vibrance]]"`                  | `!Dark Vibrance` |

A bare name without brackets also reads as a link. Lull always writes the name shape.

A file name that starts with `!` marks the main note of its folder, such as `Projects/Dark Vibrance/!Dark Vibrance.md`. The note's title drops the `!`.

### The single-line edit rule

An edit to one frontmatter key changes only the lines that key owns. Every other byte of the file stays the same: other keys, comments, blank lines, the body, and the line ending of each line.

- A key owns its own line and every indented line after it, up to the next top-level key.
- A new key goes after the last non-blank line of the frontmatter.
- Setting a key to a value it already holds writes nothing. Quoting style does not count as a change.
- A key keeps its shape. A scalar stays a scalar, and a list stays a list. `status: Done` and `status:` followed by `  - Done` both stay as they are.
- A note without frontmatter gets a new block at the top. The body stays below it.

A writer refuses to edit a note in two cases:

- The frontmatter is not valid YAML.
- A line scan and the YAML parser find different top-level keys. Anchors, multi-line scalars, and nested maps cause this.

A writer reads the note again right before it writes. If the text changed while the edit ran, the writer starts over with the new text. After three tries it fails and writes nothing.

### YAML safety

A writer puts a string value in double quotes when any of these is true:

- The value is empty.
- The value starts or ends with whitespace.
- The value starts with one of `` - ? : , [ ] { } # & * ! | > ' " % @ ` ``.
- The value contains `: `, contains ` #`, or ends with `:`.
- The value is `true`, `false`, `null`, `yes`, `no`, `on`, `off`, or `~`, in any case.

Inside double quotes, `\` becomes `\\` and `"` becomes `\"`. A list is a block list with two spaces before each `- `. A boolean is `true` or `false`.

## Categories and buckets

The `categories` field names a note's type. Lull compares each entry by its resolved name, ignoring case.

| Type    | `categories` contains |
| ------- | --------------------- |
| Task    | `"[[Tasks]]"`         |
| Project | `"[[Projects]]"`      |
| Goal    | `"[[Goals]]"`         |

A note can claim more than one category. A note with no `categories` field has no type. Lull lists it as uncategorised and does not guess a type from its folder.

A bucket is an area that projects, goals, and tasks sit in. A note is a bucket when its `tags` field contains `buckets`, ignoring case and a leading `#`. A single value, `tags: buckets`, also counts. A bucket's `categories` field does not matter.

### Parent links

| Note    | `buckets`  | `projects`            |
| ------- | ---------- | --------------------- |
| Task    | One bucket | One project, or empty |
| Project | One bucket | Not used              |
| Goal    | One bucket | Not used              |

A task in a project also names that project's bucket in `buckets`. Lull writes at most one link in each field. A note with two or more links in one of these fields breaks the rule, and Lull reports it as `too-many`. Lull neither reads nor writes `org`.

## Task

<!-- prettier-ignore -->
```markdown
---
categories:
  - "[[Tasks]]"
status: Inbox
priority: Medium
buckets:
projects:
due:
do:
created: <% tp.date.now("YYYY-MM-DD") %>
date: "[[<% tp.date.now('YYYY-MM-DD') %>]]"
done:
---
## Steps
-  [ ]

## Notes
```

| Field        | Values                                                  | Meaning                                                                                                         |
| ------------ | ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `categories` | Contains `"[[Tasks]]"`                                  | Marks the note as a task.                                                                                       |
| `status`     | `Inbox`, `Whenever`, `Unstarted`, `In Progress`, `Done` | Any other value reads as `Inbox`.                                                                               |
| `priority`   | `Urgent`, `High`, `Medium`, `Low`                       | Any other value reads as `Medium`.                                                                              |
| `buckets`    | One link                                                | The task's bucket.                                                                                              |
| `projects`   | One link, or empty                                      | The task's project.                                                                                             |
| `due`        | Date                                                    | The deadline.                                                                                                   |
| `do`         | Date                                                    | The day the task is planned for.                                                                                |
| `created`    | Date                                                    | The day the note was made.                                                                                      |
| `date`       | Link to a daily note                                    | Written by the template. Lull does not read it.                                                                 |
| `done`       | Date                                                    | Set to today when `status` becomes `Done`, unless a date is already there. Cleared when `status` leaves `Done`. |

Triaging an `Inbox` task gives it a `due` or `do` date and moves it to `Whenever` or `Unstarted`. The body has two sections. `## Steps` holds checkboxes in the form `- [ ] text` and `- [x] text`. `## Notes` holds free text.

Lull makes a new task from `Templates/Task Template.md` when that file exists. Otherwise it writes the same fields with today's date filled in.

## Project

<!-- prettier-ignore -->
```markdown
---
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
```

| Field                             | Values                                     | Meaning                                                    |
| --------------------------------- | ------------------------------------------ | ---------------------------------------------------------- |
| `categories`                      | Contains `"[[Projects]]"`                  | Marks the note as a project.                               |
| `status`                          | Any string, as a scalar or a one-item list | The project's place in its pipeline.                       |
| `type`                            | Any string                                 | The project type. Empty or missing means the default type. |
| `buckets`                         | One link                                   | The project's bucket.                                      |
| `created`                         | Date                                       | The day the note was made.                                 |
| `clients`, `date`, `start`, `end` | Any                                        | Written by the template. Lull does not read them.          |

The default type's statuses are `Idea`, `In Progress`, `On Hold`, and `Done`. Lull offers them as choices and accepts any other string.

### Project type template

A project type is a template note in the templates folder whose `categories` contains `"[[Projects]]"`. The templates folder is Templater's `templates_folder`, or `Templates` when Templater is not set up.

<!-- prettier-ignore -->
```markdown
---
categories:
  - "[[Projects]]"
type: Content
statuses: [Idea, Scripting, Filming, Editing, Review, Published]
terminal: [Published]
status: Idea
---
```

| Field      | Values          | Meaning                                                                                                                |
| ---------- | --------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `type`     | Any string      | The type's name. Copied into every project made from the template. A template with no `type` defines the default type. |
| `statuses` | List of strings | The pipeline, in order. Defaults to `Idea`, `In Progress`, `On Hold`, `Done`.                                          |
| `terminal` | List of strings | The statuses that mean finished. Defaults to the last entry of `statuses`.                                             |

A new project copies its template and then removes `statuses` and `terminal`. The project keeps `type`, and Lull reads the pipeline from the template.

Lull picks the template for a new project this way:

1. With Templater folder templates turned on, the entry whose folder is the longest match for the project's folder wins. A folder of `/` matches every folder.
2. Otherwise Lull uses `Templates/Project Template.md`.
3. When that file is missing, Lull writes the fields above with today's date filled in.

Each status has a phase. An empty status and the first status in `statuses` are `idea`. A status in `terminal` is `done`. Every other status is `active`.

## Goal

<!-- prettier-ignore -->
```markdown
---
categories:
  - "[[Goals]]"
status: Idea
buckets:
  - "[[Personal]]"
created: 2026-12-06
---
```

| Field        | Values                                     | Meaning                                                   |
| ------------ | ------------------------------------------ | --------------------------------------------------------- |
| `categories` | Contains `"[[Goals]]"`                     | Marks the note as a goal.                                 |
| `status`     | Any string, as a scalar or a one-item list | Lull offers `Idea`, `In Progress`, `On Hold`, and `Done`. |
| `buckets`    | One link                                   | The goal's bucket.                                        |
| `created`    | Date                                       | The day the note was made.                                |

## Bucket

```markdown
---
tags:
  - buckets
---
```

| Field     | Values             | Meaning                              |
| --------- | ------------------ | ------------------------------------ |
| `tags`    | Contains `buckets` | Marks the note as a bucket.          |
| `summary` | String             | A one-line description. Optional.    |
| `created` | Date               | The day the note was made. Optional. |

The bucket's name is its file name without `.md` and without a leading `!`. Other notes link to that name in `buckets`. A new bucket holds only the `tags` field.

## Templater tags

Templater runs only inside Obsidian, so Lull expands these tags itself when it makes a note from a template:

| Tag                              | Result                           |
| -------------------------------- | -------------------------------- |
| `<% tp.date.now("FORMAT") %>`    | Today in `FORMAT`.               |
| `<% tp.date.now("FORMAT", N) %>` | Today plus `N` days in `FORMAT`. |
| `<% tp.file.title %>`            | The new note's title.            |

`FORMAT` takes the tokens `YYYY`, `YY`, `MMMM`, `MMM`, `MM`, `M`, `DDDD`, `dddd`, `ddd`, `DD`, `D`, `HH`, `H`, `mm`, `m`, `ss`, and `s`. Lull leaves any other tag as written.

## Daily notes and habits

Lull Habits reads daily notes. Their location comes from `.obsidian/daily-notes.json`:

| Key        | Default       | Meaning                                                     |
| ---------- | ------------- | ----------------------------------------------------------- |
| `folder`   | `Daily Notes` | The folder that holds daily notes.                          |
| `format`   | `YYYY-MM-DD`  | The file name, in moment.js tokens. A `/` makes subfolders. |
| `template` | None          | The daily note template, relative to the root.              |

A daily note's date comes from its file name.

A habit is a top-level frontmatter key in the daily note template whose value is `true` or `false`. Ticking a habit writes one line in that day's note, such as `Stretch: true`. When there is no template, the habits listed in `Habits.md` are the habits.

`Habits.md` sits in the workspace root. It holds one fenced `yaml` block, and Lull Habits rewrites only that block.

```yaml
goal: 4
goal_auto_raise: true
goal_history:
  - from: 2026-12-06
    goal: 4
order:
  - Stretch
habits:
  Stretch:
    kind: daily
    created: 2026-12-06
```

| Key                      | Values                     | Meaning                                                                                         |
| ------------------------ | -------------------------- | ----------------------------------------------------------------------------------------------- |
| `goal`                   | Integer, 1 or more         | The number of habits that fills the day bar.                                                    |
| `goal_auto_raise`        | `true` or `false`          | Whether the goal may go up after the bar was full on 5 of the last 7 days.                      |
| `goal_history`           | List of `from` and `goal`  | The goal in force from each date.                                                               |
| `order`                  | List of habit names        | The display order.                                                                              |
| `habits.<name>.kind`     | `daily`, `weekly`, `usual` | `daily` and `weekly` count toward the bar. `usual` counts as done unless the note says `false`. |
| `habits.<name>.times`    | Integer, 1 to 7            | For `weekly`, the target number of days per ISO week.                                           |
| `habits.<name>.icon`     | String                     | Optional.                                                                                       |
| `habits.<name>.archived` | `true` or `false`          | A stopped habit.                                                                                |
| `habits.<name>.created`  | Date                       | The day the habit was added.                                                                    |

When `.obsidian/` exists, Lull Habits sets each habit to `checkbox` in `.obsidian/types.json`.

In version 0, `habits init` refuses a folder without `.obsidian/`. A workspace that `create_workspace` made has no `.obsidian/` until Obsidian opens it.
