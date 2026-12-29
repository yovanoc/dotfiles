# Codex reset signals for Pi routing

Pi can use public reset announcements as a short-lived, **equal-fit weekly pace
tie-break**. It does not predict account quota, prove that a reset occurred,
upgrade a model, or switch a running route.

## Gate

`quota_status({compact: true, resetSignals: true})` includes an optional
`codexReset` observation. The compact `Codex reset:` line shows the sources,
UTC deadline when known, and `pace tie-break: eligible` or `pace tie-break: off`.
For example, if OpenAI is 15 points ahead of weekly pace and Anthropic is
2 points ahead, the 13-point difference normally favors subscription Claude.
Only `eligible: true` can waive that comparison and keep equally suitable work
on native OpenAI.

The gate requires both trackers to be fresh and
agree on a dated **global** announcement, an unexpired deadline within 24 hours
and before the natural weekly reset, fresh native OpenAI ChatGPT-plan weekly
usage below 80%, all applicable windows Normal, and no already-observed
reset. For the same post, the last millisecond of the day and the following
midnight count as the same deadline; Pi uses the earlier bound. Other deadline
mismatches are still conflicts. At dispatch, require `valid until` to still be in the future. This is the
earlier of the event deadline and cache expiry (up to 10 minutes from the
oldest publication). Any missing, stale, unavailable,
conflicting or non-global signal means the usual policy applies.

This never overrides user choices, task fit, provider eligibility, caps, holds,
catch-up, prepaid priority, credit rollover or spending restrictions. It adds
no work, makes no model/effort changes, and does not perform live switching.
The coordinator opts in; other calls without `resetSignals: true` or without
OpenAI selected make no tracker requests.

The extension stores local `codex-reset-observation` entries containing only
checked time, status, public post ID, deadline and fresh plan weekly reset time.
It stores no quota values, personal identifiers or remote text. Entries support
later comparison across saved sessions. Compare the weekly reset timestamp
before and after each distinct post, not the number of repeated snapshots.
A change before the old weekly deadline is evidence of a window change, not
proof of its cause. Missing follow-up observations are not misses. The live
gate checks for a changed weekly deadline for that post in the current session.

## Sources and limitations

- [codex-resets.com API docs](https://codex-resets.com/api/docs) and
  [OpenAPI schema](https://codex-resets.com/api/openapi.json) document a
  read-only status endpoint and scheduled reset announcement. A forecast is not
  execution evidence; a passed time is not proof of completion.
- [codex-reset.com developers](https://codex-reset.com/developers) and
  [forecast endpoint](https://codex-reset.com/api/forecast) expose official
  signal and global outlook fields, but some nested fields are not identified
  as stable API contract on the developers page.
- Its [forecast method](https://codex-reset.com/forecast-method) describes
  displayed confidence as an uncalibrated band. Global resets and banked grants
  are different; a banked grant is not a weekly reset.

These trackers are third-party sources, not OpenAI account telemetry or
commitments. Both may use the same post, so agreement is not independent corroboration. Respect freshness,
cache headers and Retry-After; do not treat display confidence as a calibrated
probability. See [quota usage](pi-quota-usage.md) and the
[coordinator routing policy](../home/private_dot_pi/private_agent/private_docs/coordinator-routing.md#reset-aware-preference)
for the operational contract.
