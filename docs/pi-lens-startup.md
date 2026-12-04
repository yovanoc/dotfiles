# pi-lens startup fix (control-plane only)

pi-lens 4.5.3 replays its project change log at every session start and pays a
thrown `ENOENT` per long-deleted path (~4 s in `control-plane`). The patch in
`patches/pi-lens-4.5.3-lazy-sequence-replay.patch` batches that key
normalization (`createBatchMapKeyNormalizer`); it changes only `dist/index.js`,
the Pi extension entry. Startup marker time measured 5.8 s -> 2.1 s.

`home/run_after_pi-lens-startup.sh.tmpl` runs on every `chezmoi apply` and is a
no-op once done. Only when `~/Projects/big-leaf/control-plane/.git` exists:

1. It builds `~/.pi/agent/local-packages/pi-lens-4.5.3-lazyseq1` from
   `npm pack pi-lens@4.5.3`, checked against the pinned tarball integrity,
   then applies the patch and checks the patched file's SHA-256. Nothing is
   vendored; `node_modules` links to `~/.pi/agent/npm/node_modules`, which Pi
   populates for the globally enabled `npm:pi-lens`.
2. It rewrites only the `npm:pi-lens` entry and the patched-package entry in that
   project's `.pi/settings.json`: stock pi-lens extension off (skills kept),
   patched extension on without skills. Other settings are preserved; invalid
   JSON is left untouched.

Any failure (no npm, offline, integrity/patch mismatch) prints a warning, exits 0
and leaves pi-lens stock. Global settings are unchanged.

To retire the fix once upstream ships it, delete the script, the patch,
`~/.pi/agent/local-packages/pi-lens-*-lazyseq1`, and the two project entries
(restore `npm:pi-lens` if the project should keep an explicit entry).
To move to a new pi-lens version, regenerate the patch against its
`dist/index.js` and update the pins at the top of the script.

Check: `scripts/test-pi-lens-startup.sh` (isolated `$HOME`, needs network once).
