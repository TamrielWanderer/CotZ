# CotZ Rogue

An opt-in rogue-lite mode for CotZ. A character takes on rogue status at an NPC, levels one job
with experience bonuses and random boons, and keeps the status until death. Trusts gain permanent
bonds so the game can be played solo.

This is custom content. Nothing here reproduces retail behaviour, and no retail captures were used.

## Status

Phases 1 to 3 of 7: foundation, trust bonds and the run loop. Boon drafts, the trust
enhancement tree, zone affixes, champions and solo scaling are not built yet.

Everything below was checked with unit tests and a simulated run outside the server.
None of it has been played in game yet.

| Path | Purpose |
| --- | --- |
| `lua/core/config.lua` | Every tunable value and the character variable names |
| `lua/core/rng.lua` | Seeded hash and generator used for every roll |
| `lua/core/run.lua` | Job offer, experience bonus, Rogue Shards, starting and ending a run |
| `lua/trust/bond.lua` | Trust bond experience, levels and the bonuses they give |
| `lua/data/trust_pool.lua` | Every trust spell, for the random trusts given at run start |
| `lua/rogue_hooks.lua` | Hooks into login, death, level up and trust casting |
| `lua/npc/run_moogle.lua` | The Run Moogle in Bastok Mines, Northern San d'Oria and Port Windurst |
| `commands/run.lua` | `!run`, shows a player's rogue status |

Tests are in `scripts/tests/modules/cotz_rogue.lua`.

## How it plays

- Talk to a Run Moogle, next to the Explorer Moogle in each starting city, and pick one of three
  offered jobs. Low level jobs are offered more often. The offer is the same until the daily reset.
- The run gives an experience and capacity point bonus on that job and lasts until the character
  dies. The main job is locked, the support job is not.
- Kills earn Rogue Shards. Bank them at a Run Moogle, unbanked shards are lost on death.
- Banked shards buy the fourth and fifth trust slot at a Run Moogle.
- Starting a run teaches Excenmille, Naji, Kupipi and three random trusts, if not already known.
- Once a character has started a first run, its trusts earn bond experience from kills and get
  bonuses by bond level when called, in a run or not. They can also be called in every battlefield.

## Enabling

The module is listed in `modules/init.txt` as `cotz_rogue`. Remove that line to turn it off.
Lua modules load at startup, so no rebuild is needed.
