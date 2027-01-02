# dotfiles

Public personal configuration managed with [chezmoi](https://www.chezmoi.io/).

`home/` is the source of truth. Only files deliberately added there are
managed; chezmoi does not copy the rest of `$HOME` automatically.

Managed configuration currently includes:

- `Brewfile`
- zsh, tmux, and Git configuration
- Neovim at `home/dot_config/nvim`
- the reviewed agent configuration at `home/dot_agents`
- selected Pi files: settings, subagents, roles, coordinator policy, fallback,
  RTK/quota extensions, public instructions and theme
- safe SSH defaults; private hosts stay in `~/.ssh/config.local`
- selected `.config` files and small setup scripts

- `new-worktree` at `home/dot_local/bin`, on `PATH` via `~/.local/bin`

OpenCode is intentionally not managed here. Its live configuration remains
local and outside the source state.

## Bootstrap

```bash
git clone https://github.com/yovanoc/dotfiles.git ~/dotfiles
cd ~/dotfiles
./scripts/install.sh
```

The first run prompts for name, email, and GPG signing key (empty disables
commit signing) and writes the answers to `~/.config/chezmoi/chezmoi.toml`.
That file is per-machine and never committed, so a work machine can use a
different identity from the same repository. It also sets `sourceDir`, so
`chezmoi` commands work from any directory without a `--source` flag.

On a brand-new machine there is no GPG key yet, so answer the signing-key
prompt with an empty value, then create the keys:

```bash
./scripts/new-machine-keys.sh   # SSH + GPG keys, uploaded to GitHub via gh
chezmoi init --prompt           # record the new signing key
chezmoi apply
```

That script is idempotent and never overwrites an existing key, so importing
keys from a backup instead works too: import first, then skip the script.

The installer is interactive. On an existing machine, preview first:

```bash
chezmoi diff
chezmoi apply --interactive
```

Do not use `--force` until you have reviewed every change.

### What still needs manual setup

- Fresh macOS: install Xcode Command Line Tools if Git is missing. The bootstrap
  installs Homebrew and Chezmoi as needed and applies the managed Brewfile.
- Fresh Arch: install the base OS, network and bootloader first; see
  [T2 installation](docs/arch-t2-installation.md) for the Intel Mac model.
  Install Git and base-devel, configure the T2 repository only on applicable
  hardware, then use the package installer below. Review its AUR instructions.
- On both systems: authenticate GitHub, Pi providers and Tailscale separately;
  provision SSH keys locally. Credentials are not restored from the public repo.
- Home Assistant MCP is optional: keep its URL in the private local file
  `~/.pi/agent/secrets/home-assistant-mcp-url` (mode 0600), not Git.
  Rotate any previously exposed webhook token before enabling it.

## Daily workflow

```bash
chezmoi diff                         # preview target changes
chezmoi apply --interactive          # accept changes one by one
chezmoi re-add ~/.zshrc              # copy an edited target back into home/
chezmoi verify                       # fail if target and source differ
chezmoi managed                      # list managed targets
chezmoi unmanaged                    # find candidates that are not managed
```

### Update global agent skills

```bash
./scripts/update-skills.sh
```

Runs `npx skills update --global`, imports `~/.agents/skills` and its lockfile,
rebuilding the chezmoi skills subtree so deleted files disappear from the repo too.
Home is authoritative for this import; review uncommitted source-only edits first.
Review `git diff` and `git status` before committing; it does not apply or commit.

### Adopt configuration manually

The cleaned `~/.agents` tree has been copied to `home/dot_agents` and excludes
macOS metadata files. Review that candidate before committing it publicly.
For future additions, add only the file or subtree you have reviewed.
`--secrets error` makes chezmoi refuse obvious secrets instead of merely
warning:

```bash
chezmoi add --prompt --secrets error ~/.agents/skills/<skill>/SKILL.md
chezmoi add --prompt --secrets error ~/.config/<tool>/config.toml
chezmoi add --prompt --secrets error ~/.ssh/config
```

Do not add future `.agents`, `.pi`, or `.config` content blindly. Pi
credentials (`auth.json`), trust state, caches, sessions, npm dependencies,
repositories, logs, and machine-specific state stay unmanaged. After adding
something, review the generated file under `home/` before committing it.

## How the public/private split works

Chezmoi translates source names into home-directory targets:

- `home/dot_zshrc` → `~/.zshrc`
- `home/private_dot_ssh/private_config` → `~/.ssh/config`
- `home/private_dot_pi/private_agent/settings.json` →
  `~/.pi/agent/settings.json`

The public SSH config includes `~/.ssh/config.local`. That ignored local file
holds private hosts and machine-specific options. `~/.zshrc` sources
`~/.config/zsh/local.zsh` when it exists, as a hook for machine-specific
shell settings. Neither local file is in the repo.

The `.pi` source is an allowlist, not a copy of the directory: only settings,
subagents, roles, coordinator policy, fallback, RTK/quota extensions, public
instructions and the theme are managed.
Auth tokens, sessions, caches, repositories, npm packages, and logs remain
local. See [Pi model fallback](docs/model-fallback.md) for the managed routing
and update procedure.

Pi records the changelog version it last showed per package in
`extensionChangelogVersions` in `settings.json`, so extension updates make
`chezmoi diff` show drift. After updating extensions, copy the new markers
from `~/.pi/agent/settings.json` into the source file (check with
`chezmoi diff ~/.pi/agent/settings.json`). Do not ignore the file.

Machines that ran the retired pi-lens 4.5.3 startup patch keep stale pi-lens
entries in the control-plane project's `.pi/settings.json`. Remove only those
entries (the `npm:pi-lens` filter that disables its extension and the
`pi-lens-4.5.3-lazyseq1` local package) once, so the global `npm:pi-lens`
package loads again.

## Testing Pi extensions

Pi provides its SDK at runtime; this repository has no dependency installation
or development-link setup. Run the quota fixtures, or test through the installed
Pi loader with fake credentials and mocked HTTP:

```bash
node scripts/test-pi-quota-status.mjs
node scripts/test-pi-quota-status.mjs --runtime \
  "$(brew --prefix pi-coding-agent)/libexec/lib/node_modules/@earendil-works/pi-coding-agent"
```

These checks do not apply configuration or contact quota/inference endpoints.
Editor typing: the root `tsconfig.json` maps the SDK, `typebox`, Node types and
`@narumitw/pi-usage` types straight to the installed Homebrew Pi and `~/.pi`
packages (assumes Homebrew's `/opt/homebrew` prefix and a `~/dotfiles` checkout;
edit the paths otherwise). No repository `node_modules`, dependency manifest,
lockfile, copies or fake declarations are used. Open the repository root in
VS Code; if diagnostics are stale, run **TypeScript: Restart TS Server**.
**TypeScript: Go to Project Configuration** should open this root `tsconfig.json`.
Check it with `node /opt/homebrew/lib/node_modules/typescript/bin/tsc -p . --noEmit`.

## Secrets and private machine state

- `private_` in a chezmoi source name only sets restrictive file permissions;
  it does **not** encrypt the file.
- For a file that genuinely belongs in the repository, configure chezmoi's
  age encryption and add it with `chezmoi add --encrypt`:

  ```bash
  mkdir -p ~/.config/chezmoi
  chezmoi age-keygen -o ~/.config/chezmoi/key.txt
  chezmoi age-keygen -y ~/.config/chezmoi/key.txt
  chezmoi edit-config
  ```

  Set `encryption = "age"` and the generated identity/recipient in the
  config. Keep the age identity outside this repository and commit only the
  resulting `encrypted_...age` source file.
- Never commit SSH or GPG private keys. Generate/import them per machine
  using the system keychain or a password manager. Manage only safe SSH
  configuration and public keys here.
- Keep per-machine values in ignored local files such as
  `~/.ssh/config.local` and `~/.config/zsh/local.zsh`, or use a separate
  private repository.

The public/private boundary is intentional: source entries in `home/` are
shared state; everything else remains unmanaged until explicitly adopted.

## Arch Linux / Niri

On an already installed Arch machine, review the package manifests under
`packages/` and run the explicit package installer with the profiles you need:

```bash
./scripts/install-arch-packages.sh --desktop
./scripts/install.sh
```

For the existing MacBookPro15,1 only, add `--apple-t2` after the T2 repository
is configured. The installer does not format disks, modify the boot loader,
or enable services. Review Chezmoi changes before accepting them. Answer
yes to Manage Niri desktop on a graphical Linux machine.

The reference T2 and Arch system files are in `system/`; compare them with
the installed machine before applying manually. DMS settings and generated
themes remain local for now. Never copy firmware, network profiles, host
keys, private keys or partition UUIDs into the public repository.

## JavaScript and remote development

Use [Vite+](https://viteplus.dev/guide/env) as the Node.js version manager on
both macOS and Linux. `scripts/install.sh` invokes `bash scripts/install-dev-tools.sh`
before applying Chezmoi. You can also run that helper on an existing machine.
It uses the official installer only when Vite+ is missing, enables its runtime
management on new installs, and initializes a Node 26 default. Existing
Vite+ installations and runtime preferences are preserved. The managed shell
configuration sources its environment when available.
Existing machines can uninstall fnm after verifying that Vite+ supplies
Node and npm in a fresh shell. Preserve old runtime data until the migration
has been checked.

### Tailscale and Herdr

The Arch package manifest includes Tailscale; activate it explicitly:

```bash
sudo systemctl enable --now tailscaled
sudo tailscale up
tailscale status
```

On macOS, Brewfile manages the command-line Tailscale formula used on the
reference Mac. For a fresh installation, start the daemon explicitly with
`sudo brew services start tailscale`, then `sudo tailscale up`. Do not install
another Tailscale variant alongside an existing GUI client. Enroll each machine interactively
in the same tailnet and enable MagicDNS. Do not copy the daemon state or
authentication credentials between machines. Use ordinary OpenSSH over
Tailscale, with key authentication and tailnet access restricted to trusted
devices; no public port forwarding is needed.

For bidirectional access, configure the SSH server on each machine,
including Remote Login for the intended macOS user, and authorize a distinct
public SSH key for each client. Keep private keys, known hosts and
machine-specific SSH aliases in local files. The managed SSH configuration
includes `~/.ssh/config.local`; place actual host aliases there.

Install [Herdr TUI](https://herdr.dev/tui/docs/install/) on each machine.
Homebrew manages it on macOS; the developer tools helper installs the Linux
TUI with the official installer if it is missing.
Verify SSH access to the peer first, then register that peer interactively:

```bash
ssh peer
herdr machine add peer
herdr machine list
```

Here `peer` is the local SSH alias for the other machine. Add each peer on
the opposite machine, not itself. Herdr stores the machine catalog locally,
and each server owns its workspaces and running agents. Do not manage that
catalog or session state through Chezmoi. Keep the existing shared Herdr
configuration separate from host registration. The second machine needs its
own Pi installation and credentials; do not copy auth tokens.

See [Connecting machines](https://herdr.dev/tui/docs/connecting-machines/)
for named sessions and version-specific CLI support. Remote sessions survive
a client disconnect, not a server shutdown or machine reboot.

### CodexBar on Arch/Niri

CodexBar CLI is installed by the developer-tools helper. Install and authenticate
provider CLIs separately (e.g. `codex login`); Pi credentials stay separate.
Test usage with `codexbar usage --provider codex --source oauth --status --json`.
See [Pi quota usage](docs/pi-quota-usage.md) for provider-specific sources.

The DMS widget is optional and is a third-party integration. Install runtime
packages using the desktop manifest, then run as the graphical-session user:

```bash
bash scripts/install-codexbar-desktop.sh
````

This downloads the desktop release matching the installed CLI, validates its
checksum, and runs the community DMS plugin's installer. Review its upstream
source at https://github.com/quantmind-br/codexbar-dms. Enable it from DMS Settings
> Plugins and add it to the bar. Configure providers in CodexBar Settings.
To upgrade, quit CodexBar, run `up` and rerun the desktop script. Its generated
settings and account state remain local. The helper is deliberately opt-in.
