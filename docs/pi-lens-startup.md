# pi-lens startup fix (control-plane only)

pi-lens 4.5.3 replays its project change log at every session start and pays a
thrown `ENOENT` per long-deleted path (~4 s in `control-plane`). The patch in
`patches/pi-lens-4.5.3-lazy-sequence-replay.patch` batches that key
normalization (`createBatchMapKeyNormalizer`); it changes only `dist/index.js`,
the Pi extension entry. Startup marker time measured 5.8 s -> 2.1 s.

`home/run_onchange_after_pi-lens-startup.sh.tmpl` runs on `chezmoi apply` when the patch or the
installed stock `pi-lens/dist/index.js` changes (so `chezmoi verify` stays
clean) and is a no-op once done. Only when `~/Projects/big-leaf/control-plane/.git` exists:

1. It builds `~/.pi/agent/local-packages/pi-lens-4.5.3-lazyseq1` from
   `npm pack pi-lens@4.5.3`, checked against the pinned tarball integrity,
   then applies the patch and checks the patched file's SHA-256. Nothing is
   vendored. Its `node_modules` is a real directory of symlinks: first stock
   `npm:pi-lens`'s own nested dependencies (its pinned `web-tree-sitter`), then
   the shared `~/.pi/agent/npm/node_modules` entries, so resolution matches
   stock. Linking the whole shared root is wrong (it has a different
   `web-tree-sitter`). The stock install must exist and be byte-identical to the
   tarball's `dist/index.js`; otherwise the apply is skipped until Pi has
   installed it. A layout that does not resolve nested dependencies like stock
   (for example the old whole-root link) is rebuilt; a working one is kept.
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
