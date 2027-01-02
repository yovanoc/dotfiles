# Pi Quota native preview

## Native replacement preview

The standalone repository is [pi-quota](https://github.com/yovanoc/pi-quota).
The reviewed commit is recorded in `scripts/pi-quota-revision.txt`.
Install with `scripts/install-pi-quota.sh` (also called by dev-tools bootstrap and
`up`), then run `pi-quota-native --json`, `pi-quota-native --widget-json` or
`pi-quota-native --help`. Both names intentionally coexist during migration. The exact helper is installed
from the preview lockfile, independently of the older Pi usage extension.

To preview the standalone Pi tool, run `scripts/install-pi-quota.sh --extension`
and restart Pi. The `pi_quota` tool uses the same engine as the CLI; this does
not replace `quota_status` or change the coordinator. The link follows the
pinned installer revision and refuses to overwrite user-managed extensions.

`scripts/install-pi-quota-widgets.sh` installs the display-only widget link
without changing existing DMS/SwiftBar settings. On macOS, install SwiftBar
(`brew install --cask swiftbar`) and select the plugin folder printed by the
script. On Arch, enable Pi Quota in DMS and add it to the bar. These are previews,
not replacements for the currently installed CodexBar until verified.

The new engine resolves Pi authentication itself; do not copy auth databases or
commit secrets. Some provider APIs expose historical usage but no wallet balance;
the native view labels such values unknown. The existing `quota_status` routing
policy still handles legacy verified data; do not remove CodexBar before parity
is established. The standalone preview is deliberately not yet a routing input.

## Acceptance on both real machines

1. Apply the preview launcher with chezmoi, run the installer, then run:

   ```sh
   pi-quota-native --json --refresh | jq -r '.providers[] | [.provider,.status,.reason] | @tsv'
   pi-quota-native --widget-json | jq -e '.version == 1 and (.rows | length > 0)'
   chezmoi verify ~/.local/bin/pi-quota-native
   ```

2. Compare native values and reset times locally with the corresponding signed-in
   provider dashboards. Never paste `auth.json`, OAuth URLs, API keys or raw
   credentials into an issue. An unavailable or forbidden report is not a pass
   for that provider, and an unknown wallet is not a zero balance.
3. Enable the optional Pi tool, restart Pi, and confirm that `pi_quota` and
   `quota_status` both exist. Compare observations without running a model or
   changing the selected provider. Existing coordinator tests must remain green.
4. Check the real GUI: the widget shows the correct provider, units and expiry;
   network/credential failure must show unavailable, not old quota as fresh.
5. Keep CodexBar until the existing coordination inputs are covered. In
   particular, native Zen workspace spend does not establish a Zen wallet
   balance, and Claude subscription limits do not establish Console grant balance.

The repository CI covers synthetic credentials and mocked provider responses on
macOS, Ubuntu and Arch Linux userspace; it does not establish live-account
parity, actual T2 hardware behavior, or graphical-session validation.
