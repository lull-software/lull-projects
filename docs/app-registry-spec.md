# Lull app registry, schema version 2

`static/plugins.json` lists every app, plugin, and device setup module on Lull's Apps page. The Rust backend compiles the file into the app at build time, so a registry change ships with a Lull release. This page gives the schema, the rules Lull enforces when it installs or runs an entry, and the contract an installable app's binary must follow.

The source of truth is `src-tauri/src/plugins.rs` and `src-tauri/src/habits.rs`.

## File layout

```json
{
	"schemaVersion": 2,
	"plugins": [
		{
			"id": "lull-focus",
			"name": "Lull Focus",
			"kind": "app",
			"category": "productivity",
			"availability": "coming-soon",
			"author": "lull-software",
			"repo": "lull-software/lull-focus",
			"summary": "Quiet focus sessions tied to your tasks, with local session logs saved in your workspace.",
			"adds": ["Focus timer linked to the current task"],
			"writes": ["Focus session entries in daily notes or task notes"],
			"permissions": {
				"reads": ["Tasks and daily notes in the active workspace"],
				"writes": ["Session log lines in daily notes"],
				"network": ["None after install"],
				"system": ["Local binary only"]
			}
		}
	]
}
```

`schemaVersion` is `2`. `plugins` is the list of entries, in the order the Apps page shows them.

## Entry fields

Every entry has these fields:

| Field          | Type                         | Meaning                                                                                                          |
| -------------- | ---------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `id`           | string                       | Unique, stable id in lower case with hyphens, such as `lull-habits`. Every Tauri command takes it as `pluginId`. |
| `name`         | string                       | The name the user sees. Error messages use it too.                                                               |
| `kind`         | `app` or `device-setup`      | An app for the workspace, or a module that sets up a Lull Node or a PC.                                          |
| `category`     | string                       | The group on the Apps page. The current values are `productivity`, `assistant`, and `devices`.                   |
| `availability` | `available` or `coming-soon` | Lull installs only `available` entries. Any other value counts as not available.                                 |
| `author`       | string                       | The GitHub owner who publishes the entry.                                                                        |
| `repo`         | string                       | The GitHub repository, as `owner/name`.                                                                          |
| `summary`      | string                       | One sentence about what the entry does.                                                                          |
| `adds`         | list of strings              | What the user gets.                                                                                              |
| `writes`       | list of strings              | Every file the entry changes.                                                                                    |
| `permissions`  | object                       | What the entry touches, in four lists of strings: `reads`, `writes`, `network`, and `system`.                    |

An installable entry has `availability` set to `available` and has these fields too:

| Field                | Type            | Required | Meaning                                                                                                                                 |
| -------------------- | --------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `binaryName`         | string          | Yes      | The binary's file name, without `.exe`. Lull adds `.exe` on Windows.                                                                    |
| `assets`             | object          | Yes      | Release archive names by platform. See [Assets](#assets).                                                                               |
| `allowedSubcommands` | list of strings | Yes      | The only first arguments that `plugin_run` passes to the binary.                                                                        |
| `configSubdir`       | string          | No       | The folder in the platform config folder that holds the binary's `config.toml`. Lull reads it for the [vault conflict check](#install). |
| `initArgs`           | list of strings | No       | Arguments for the setup run after install. Lull replaces `{vault}` in each one with the workspace path.                                 |
| `omarchyPluginUrl`   | string          | No       | The git URL of the entry's Omarchy bar plugin.                                                                                          |
| `omarchyPluginId`    | string          | No       | That plugin's id in Omarchy.                                                                                                            |

Lull runs the Omarchy step only when an entry has both `omarchyPluginUrl` and `omarchyPluginId`.

An `available` entry without `binaryName` installs nothing. `plugin_install` returns `<name> has no binary to install.` for it.

### Names

`repo` is two names joined by `/`. Each of those names, `binaryName`, and `configSubdir` must be one non-empty name made of letters, digits, `-`, `_`, and `.`. A name cannot be `.` or `..`. Lull refuses to install an entry whose `repo` or `binaryName` breaks this rule. It ignores a `configSubdir` that breaks it.

### Assets

`assets` maps a platform key to the name of a release archive. A key is `<os>-<arch>`, with the values Rust reports in `std::env::consts::OS` and `std::env::consts::ARCH`:

| Key              | Platform               |
| ---------------- | ---------------------- |
| `linux-x86_64`   | Linux on x86-64        |
| `macos-aarch64`  | macOS on Apple silicon |
| `macos-x86_64`   | macOS on Intel         |
| `windows-x86_64` | Windows on x86-64      |

Each name contains `{version}` and ends in `.tar.gz` or `.zip`. Lull replaces `{version}` with the release tag, minus a leading `v`. For tag `v1.2.3`, `habits-{version}-x86_64-unknown-linux-musl.tar.gz` becomes `habits-1.2.3-x86_64-unknown-linux-musl.tar.gz`.

The archive holds the binary at its top level or one folder down, such as `habits-1.2.3-x86_64-unknown-linux-musl/habits`.

## Tauri commands

| Command            | Arguments                                                  | Returns                           |
| ------------------ | ---------------------------------------------------------- | --------------------------------- |
| `plugin_status`    | `pluginId`                                                 | `PluginStatus`                    |
| `plugin_install`   | `pluginId`, `vaultPath`, `overwriteVault`, `enableOmarchy` | `PluginInstallResult`             |
| `plugin_uninstall` | `pluginId`, `removeOmarchy`                                | `PluginStatus`                    |
| `plugin_run`       | `pluginId`, `args`, `vaultPath` (optional)                 | The JSON value the binary printed |
| `habits_run`       | `args`, `vaultPath` (optional)                             | `plugin_run` for `lull-habits`    |

`PluginStatus` has these fields:

| Field                    | Type                                    | Meaning                                                       |
| ------------------------ | --------------------------------------- | ------------------------------------------------------------- |
| `id`                     | string                                  | The entry's `id`.                                             |
| `installed`              | boolean                                 | Whether Lull found the binary.                                |
| `binaryPath`             | string or null                          | Where Lull found it.                                          |
| `version`                | string or null                          | The second word that `<binary> --version` prints.             |
| `configuredVault`        | string or null                          | The `vault` value in the binary's `config.toml`.              |
| `omarchyAvailable`       | boolean                                 | Whether the `omarchy` command exists on this machine.         |
| `omarchyPluginInstalled` | boolean                                 | Whether `~/.config/omarchy/plugins/<omarchyPluginId>` exists. |
| `platform`               | `linux`, `macos`, `windows`, or `other` | This machine's platform.                                      |

`PluginInstallResult` has `status` (a `PluginStatus`), `needsVaultConfirm` (boolean), and `existingVault` (string or null).

`plugin_run` returns `<name> is not installed` when Lull cannot find the binary.

A `coming-soon` entry returns a `PluginStatus` with `installed: false` and `binaryPath: null`. `plugin_install`, `plugin_uninstall`, and `plugin_run` return `<name> is not available to install yet.` for it. An `id` that is not in the registry returns `Unknown app or plugin: <id>` from every command.

Lull looks for the binary in its install folder first, then in each folder on `PATH`. The install folder is `~/.local/bin` on Linux and `bin` in the app's local data folder on macOS and Windows.

### Install

`plugin_install` runs these steps in order and stops at the first error:

1. When the entry has `configSubdir`, it reads `vault` from `<config folder>/<configSubdir>/config.toml`. When that names a different folder than `vaultPath`, it returns `needsVaultConfirm: true` and `existingVault`, and changes nothing. The caller asks the user and calls again with `overwriteVault: true`.
2. `download` fetches `https://api.github.com/repos/<repo>/releases/latest`, then the release's `SHA256SUMS` file and the asset for this platform.
3. `verify` checks the asset against its line in `SHA256SUMS`.
4. `place` stops the habits watcher when the entry is `lull-habits`, extracts the binary, and writes it to the install folder.
5. `init` runs the binary with `initArgs`. With no `initArgs`, the step is skipped.
6. `omarchy` runs `omarchy plugin add <omarchyPluginUrl> --enable --yes`, or `omarchy plugin enable <omarchyPluginId>` when the plugin folder exists. The step is skipped when the entry names no Omarchy plugin, when the caller did not ask for it, or when `omarchy` is missing.

Each step emits a `plugin-install-progress` event with `pluginId`, `step`, `status`, and `detail`. `step` is `download`, `verify`, `place`, `init`, or `omarchy`. `status` is `running`, `done`, `skipped`, or `error`.

Only one install or uninstall runs at a time. A second call returns `Another install is still running.`

### Uninstall

`plugin_uninstall` deletes the binary from the install folder. With `removeOmarchy`, it also runs `omarchy plugin remove <omarchyPluginId> --yes`. It never deletes a workspace file or the binary's `config.toml`.

## Security model

Lull enforces these rules in `src-tauri/src/plugins.rs` and `src-tauri/src/habits.rs`:

- **The registry is compiled in.** The webview cannot add an entry or change one. A registry change needs a new Lull release.
- **GitHub hosts only.** Every download uses HTTPS to `api.github.com`, `github.com`, `objects.githubusercontent.com`, or `release-assets.githubusercontent.com`. A URL with a user name, a password, or a port other than 443 is refused. Lull checks every redirect against the same list and stops after 10.
- **Size caps.** The release data and `SHA256SUMS` can be at most 1 MiB each. The archive can be at most 64 MiB, and the binary inside it at most 128 MiB.
- **Checksums.** `SHA256SUMS` must have a line with a 64-digit hex SHA-256 and the exact asset name. A missing line or a wrong digest stops the install before Lull writes anything.
- **No escaping archive paths.** An archive entry with an absolute path, a `..` segment, or a drive prefix fails the install. Lull extracts one regular file named `binaryName`. It skips links and every other file.
- **Atomic placement.** Lull writes the binary to a hidden `.<binary>.partial` file in the install folder, syncs it, and renames it over the old one. On Linux and macOS the file mode is `0755`.
- **No shell.** Lull starts every program with an argument list and no standard input. No argument passes through a shell, so `;`, `|`, `$()`, and backticks have no effect.
- **Subcommand allowlist.** `plugin_run` refuses a call when `args[0]` is not in that entry's `allowedSubcommands`. Each entry has its own list. Other arguments pass through as given.
- **Vault conflict check.** When an entry has `configSubdir`, install never points the binary at a different workspace without the user's confirmation.
- **Uninstall keeps notes.** Uninstall deletes the binary only.

One more rule is for reviewers, not code. `writes` and `permissions` must name every file, folder, network host, and system change the entry makes. Check each new entry and each change against them.

## CLI contract

The binary of an installable entry follows these rules:

- `<binary> --version` prints `<name> <version>` and exits with code 0. Lull reads the second word.
- The binary accepts `--vault <path>` before its subcommand and uses that folder as the workspace. `plugin_run` adds `--vault <vaultPath>` unless `args` already holds `--vault` or a `--vault=` argument.
- On success, the subcommand prints one JSON value on standard output and exits with code 0.
- On failure, the binary exits with a code other than 0 and prints an error object on standard output:

  ```json
  { "error": { "code": "habit_not_found", "message": "unknown habit: Nope", "habit": "Nope" } }
  ```

  `code` and `message` are required. Other fields are allowed. Lull returns the `error` object to the webview as a JSON string. With no error object, Lull returns the text on standard error, or `<binary> failed` when that is empty.

- The binary never reads standard input.
- With `configSubdir` set, the setup run writes `vault = "<path>"` to `<config folder>/<configSubdir>/config.toml`. The config folder is `~/.config` on Linux, `~/Library/Application Support` on macOS, and `%APPDATA%` on Windows.
- With `configSubdir` set, the binary reads its config path from the environment variable `<ID>_CONFIG` when it is set. `<ID>` is the entry's `id` in upper case with `-` written as `_`. For `lull-habits` it is `LULL_HABITS_CONFIG`. Lull reads the same variable.
- Every note edit follows the [single-line edit rule](vault-spec.md#the-single-line-edit-rule).

`lull-habits` is the reference implementation. Its `docs/cli.md` lists every command and error code.

## Add an entry

To add a productivity app:

1. Publish releases from the app's GitHub repository. Attach one archive per platform and a `SHA256SUMS` file made by `sha256sum`.
2. Make the binary follow the [CLI contract](#cli-contract).
3. Add an entry to `static/plugins.json` with `availability` set to `coming-soon`. Fill in every field from the first table in [Entry fields](#entry-fields).
4. When the first release exists, add `binaryName`, `assets`, and `allowedSubcommands`. Add `configSubdir`, `initArgs`, and the two Omarchy fields when the app uses them.
5. Change `availability` to `available`.
6. Run `cargo test --manifest-path src-tauri/Cargo.toml`. The test `every_registry_entry_is_well_formed` checks that each `id` is unique, that `kind` and `availability` hold known values, that `repo` and `configSubdir` are safe names, and that every available entry has an archive for each platform.
7. Ship a Lull release. The registry ships inside it.

To add a Lull Node or PC setup module, follow the same steps with `kind` set to `device-setup` and `category` set to `devices`. Lull installs an available `device-setup` entry the same way as an app. The install steps have no device pairing step.
