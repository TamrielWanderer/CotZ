# CotZ Rogue

An opt-in rogue-lite mode for CotZ. A character takes on rogue status at an NPC, levels one job
with experience bonuses and random boons, and keeps the status until death. Trusts gain permanent
bonds so the game can be played solo.

This is custom content. Nothing here reproduces retail behaviour, and no retail captures were used.

## Status

Phase 1 of 7, foundation only. There is no way to start a run yet.

| Path | Purpose |
| --- | --- |
| `lua/core/config.lua` | Every tunable value and the character variable names |
| `lua/core/rng.lua` | Seeded hash and generator used for every roll |
| `lua/core/run.lua` | World seed, run status and the weighted job offer |
| `commands/run.lua` | `!run`, shows a player's rogue status |

Tests are in `scripts/tests/modules/cotz_rogue.lua`.

## Enabling

The module is listed in `modules/init.txt` as `cotz_rogue`. Remove that line to turn it off.
Lua modules load at startup, so no rebuild is needed.
