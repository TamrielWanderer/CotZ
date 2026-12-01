# CotZ Rogue

An opt-in rogue-lite mode for CotZ. A character takes on rogue status at an NPC, levels one job
with experience bonuses and random boons, and keeps the status until death. Trusts gain permanent
bonds so the game can be played solo.

This is custom content. Nothing here reproduces retail behaviour, and no retail captures were used.

## Status

All seven phases of the plan have a first version. Phases 1 to 3 have been played in game.
Phases 4 to 7 were checked with unit tests and a simulated run outside the server only.

| Path | Purpose |
| --- | --- |
| `lua/core/config.lua` | Every tunable value and the character variable names |
| `lua/core/rng.lua` | Seeded hash and generator used for every roll |
| `lua/core/state.lua` | Run state shared by every part of the module |
| `lua/core/run.lua` | Job offer, experience bonus, modifiers, Rogue Shards, starting and ending a run |
| `lua/trust/bond.lua` | Trust bond experience, levels, milestones and ascension tiers |
| `lua/random/boons.lua` | Boon drafts |
| `lua/random/affixes.lua` | Daily zone affixes |
| `lua/random/loot.lua` | Randomized loot with augments |
| `lua/random/champions.lua` | Champion monsters and their rewards |
| `lua/solo/scaling.lua` | Solo scaling in battlefields and alliance zones |
| `lua/data/trust_pool.lua` | Every trust spell, for random trust grants |
| `lua/data/loot_pool.lua` | Equipment by level band, for randomized loot |
| `lua/rogue_hooks.lua` | Hooks into login, death, level up and trust casting |
| `lua/npc/run_moogle.lua` | The Run Moogle in Bastok Mines, Northern San d'Oria and Port Windurst |
| `commands/` | `!run` status, `!boon` drafts, `!bond` trust bonds, `!movemoogle` for GMs |

Tests are in `scripts/tests/modules/cotz_rogue.lua`.

## How it plays

- Talk to a Run Moogle, next to the Explorer Moogle in each starting city, and pick one of three
  offered jobs. Low level jobs are offered more often. The offer is the same until the daily reset.
- The run gives an experience and capacity point bonus on that job and lasts until the character
  dies. The main job is locked and is changed back within a few seconds, the support job is free.
- A run starts with a boon draft. Another draft comes every five levels gained and from every
  champion. `!boon` opens a draft: pick one of three boons for the run.
- Each character can take one free starter kit from a Run Moogle, once.
- Every zone has a daily affix that changes the run there, for better or worse.
- Kills earn Rogue Shards and can drop equipment with random augments, straight to the inventory.
- A monster engaged at full HP can turn into a champion: tougher, and worth shards, a draft,
  a treasure and sometimes a new trust.
- Bank shards at a Run Moogle, unbanked shards are lost on death. Banked shards buy the fourth
  and fifth trust slot.
- Starting a run teaches Excenmille, Naji, Kupipi and three random trusts, if not already known.
- Once a character has started a first run, its trusts earn bond experience from kills and get
  bonuses by bond level when called, in a run or not. Milestones at bond level 10 and 30 add role
  bonuses, and trusts ascend to tier II at 20 and III at 40. `!bond` shows the trusts that are out.
- The same characters can call trusts in every battlefield, and are scaled up when the party is
  smaller than a battlefield or alliance zone expects.

## Not built yet

- Curses and bargains among the boons.
- A trust enhancement tree with points to spend, and trust stances. Milestones are automatic for now.
- Champion renaming, world-wide champions and affixes that change the monsters themselves.
- Encounter workarounds. A first audit found no mission, quest or battlefield script that demands
  a minimum party size, so none were needed yet.
- A Run Moogle in Jeuno.

## Enabling

The module is listed in `modules/init.txt` as `cotz_rogue`. Remove that line to turn it off.
Lua modules load at startup, so no rebuild is needed.
