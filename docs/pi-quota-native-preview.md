# Pi Quota native preview

## Native replacement preview

The standalone repository is [pi-quota](https://github.com/yovanoc/pi-quota).
The reviewed commit is recorded in `scripts/pi-quota-revision.txt`.
Install with `scripts/install-pi-quota.sh` (also called by dev-tools bootstrap and
`up`), then run `pi-quota-native --json`, `pi-quota-native --widget-json` or
`pi-quota-native --help`. Both names intentionally coexist during migration.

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
