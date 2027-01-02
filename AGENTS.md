# Dotfiles repository

## Layout

- `home/` is the chezmoi source state.
- `.chezmoiroot` makes `home/` the target-state root.
- `Brewfile` is the Homebrew package manifest.
- `scripts/` contains repository-only bootstrap and worktree utilities.

`chezmoi init` writes `sourceDir` into `~/.config/chezmoi/chezmoi.toml`, so
`chezmoi` commands work from any directory without a `--source` flag.

## Commands

- `./scripts/install.sh`: install Homebrew/chezmoi and apply the configuration.
- `./scripts/new-machine-keys.sh`: generate SSH/GPG keys and upload them to
  GitHub. Idempotent; run once per machine after `install.sh`.
- `chezmoi diff`: preview target changes.
- `chezmoi apply`: apply the source state and setup scripts.
- `chezmoi update`: pull and apply repository updates.
- `chezmoi verify`: confirm the target matches the source state.

`new-worktree <branch> [path]` is managed to `~/.local/bin`, not a repo script,
so it works in any repository.

Edit files under `home/`, not through `$HOME` targets. Keep private keys,
credentials, caches, sockets, and runtime databases outside the chezmoi source
state. Keep package lists declarative in `Brewfile` (macOS) and `packages/` (Arch). Keep system configuration opt-in and separate from Chezmoi.

After changing shell or setup scripts, run:

```bash
for script in scripts/*.sh; do bash -n "$script" || exit; done
chezmoi diff
chezmoi verify
```
