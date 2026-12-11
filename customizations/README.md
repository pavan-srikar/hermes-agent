# Customizations

Personal fork of Hermes Desktop: the theme and chat-UI changes that live on
this branch (`feat/chat-ui-diff`), kept here so a fresh clone can be brought
back to the same look with one command.

## What's here

| Path | What it is |
|---|---|
| `tokyo-night/plugin.js` | Tokyo Night theme plugin (light + dark palettes, custom CSS, terminal palettes). Runtime plugin, not a built-in. |
| `install.sh` | Links every `*/plugin.js` here into `$HERMES_HOME/desktop-plugins/<name>/plugin.js`. |

## What is NOT here (already built into the app on this branch)

- **Inverted user bubbles + Tokyo Night tuning** — `apps/desktop/src/styles.css`
  (the bubble flips `#414868` / `#c0caf5` against the page in dark mode).
- **"N files changed" card** — counts `write_file` writes, not just `patch`
  (`apps/desktop/src/components/assistant-ui/thread/changed-files.ts`), and its
  grey wash (`--ui-changed-files-background` in `styles.css`).

Those are source changes, so they arrive with the clone and a build. Only the
theme is a runtime plugin and needs the install step.

## Install on a new machine

```sh
git clone <this fork> && cd hermes-agent
sh customizations/install.sh          # link the theme into ~/.hermes/desktop-plugins
hermes desktop                        # builds the packaged app (chat UI changes included)
```

Then pick the skin in **Settings → Appearance → Theme → Tokyo Night**. Plugins
are also hot-reloaded by the desktop's watcher, so a running app usually picks
the theme up without a restart; restart if it doesn't.

`sh customizations/install.sh --copy` copies the files instead of symlinking,
for a checkout you won't edit in place.

## Editing the theme

Edit `customizations/tokyo-night/plugin.js` — with the default (symlink)
install, that *is* the file the app loads. Reload plugins (or restart) to apply.

## Notes

- `install.sh` puts the symlink on `plugin.js`, never on the folder: the
  desktop's plugin scan ignores symlinked directories but reads a symlinked file.
- The theme is a personal plugin, deliberately not in `apps/desktop/src/plugins/`,
  so it stays out of the bundled app and out of anything that could be PR'd upstream.
