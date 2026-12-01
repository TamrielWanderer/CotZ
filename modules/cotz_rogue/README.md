# CotZ Rogue

An opt-in rogue-lite mode for CotZ. A character takes on rogue status at an NPC, levels one job
with experience bonuses and random boons, and keeps the status until death. Trusts gain permanent
bonds so the game can be played solo.

This is custom content. Nothing here reproduces retail behaviour, and no retail captures were used.

## Status

All seven phases of the plan have a first version, and the Run Moogle has a shop, a trust
trainer and a daily bounty. The run loop, boons, champions, zone affixes, trust bonds and the
starter kit have been played in game. The rest was checked with unit tests and a simulated run
outside the server only.

| Path | Purpose |
| --- | --- |
| `lua/core/config.lua` | Every tunable value and the character variable names |
| `lua/core/rng.lua` | Seeded hash and generator used for every roll |
| `lua/core/state.lua` | Run state shared by every part of the module |
| `lua/core/run.lua` | Job offer, experience bonus, modifiers, Rogue Shards, starting and ending a run |
| `lua/trust/bond.lua` | Trust bond experience, levels, enhancement tree, stances and ascension |
| `lua/random/boons.lua` | Boon drafts |
| `lua/random/affixes.lua` | Daily zone affixes |
| `lua/random/loot.lua` | Randomized loot with augments |
| `lua/random/champions.lua` | Champion monsters and their rewards |
| `lua/random/bargains.lua` | Bargains: a penalty for the run in exchange for a reward |
| `lua/random/bounty.lua` | The daily bounty |
| `lua/solo/scaling.lua` | Solo scaling in battlefields and alliance zones |
| `lua/data/trust_pool.lua` | Every trust spell, for random trust grants |
| `lua/data/loot_pool.lua` | Equipment by level band, for randomized loot |
| `lua/data/trust_names.lua` | Display names of the trusts, for menus |
| `lua/npc/menu.lua` | Paged menus that fit the chat packet |
| `lua/npc/moogle_registry.lua` | The Run Moogle of each zone and its saved position |
| `lua/rogue_hooks.lua` | Hooks into login, death, level up and trust casting |
| `lua/npc/run_moogle.lua` | The Run Moogle: run services, shop, trust trainer and bounty |
| `commands/` | `!run` status, `!boon` drafts, `!bond` trust bonds, `!movemoogle` for GMs |

Tests are in `scripts/tests/modules/cotz_rogue.lua`.

## How it plays

- Talk to a Run Moogle, next to the Explorer Moogle in each starting city. Its menu has four
  parts: Run, Shop, Trusts and Bounty. A GM can place a moogle with `!movemoogle`.
- **Run.** Pick one of three offered jobs. Low level jobs are offered more often, and the offer
  is the same until the daily reset unless you pay to reroll it, once per day. The run gives an
  experience and capacity point bonus on that job and lasts until the character dies. The main
  job is locked and is changed back within a few seconds, the support job is free.
- A run starts with a boon draft. Another draft comes every five levels gained and from every
  champion. `!boon` opens a draft: pick one boon for the run.
- During a run the moogle banks Rogue Shards, removes a boon for a fee, and offers bargains:
  a penalty for the rest of the run in exchange for more experience or shards.
- Each character can take one free starter kit, once.
- Every zone has a daily affix that changes the run there, for better or worse.
- Kills earn Rogue Shards and can drop equipment with random augments, straight to the inventory.
  Unbanked shards are lost on death.
- A monster engaged at full HP can turn into a champion: tougher, and worth shards, a draft,
  a treasure and sometimes a new trust or a champion trophy.
- **Shop.** Banked shards buy trust slots four and five, a random trust or a chosen one, a fourth
  boon choice in every draft, one reroll per draft, other currencies, and transcendence: a
  permanent doubling of one boon the character holds in its current run.
- **Trusts.** Once a character has started a first run, its trusts earn bond experience from
  kills and get bonuses by bond level when called, in a run or not. Call the trusts to train,
  then use the Trusts menu: spend bond points, one per five bond levels, on the enhancement tree
  of the trust's role, set its stance, and perform ascension rites at bond level 20 and 40,
  paid with champion trophies or shards. `!bond` shows the trusts that are out.
- **Bounty.** One daily target, the same for everyone, pays shards when claimed.
- Characters that have started a run can call trusts in every battlefield, and are scaled up
  when the party is smaller than a battlefield or alliance zone expects.

## Not built yet

- A bargain that removes the support job, and bounties tied to a zone.
- Stances that change how a trust behaves. They change its modifiers for now.
- Champion renaming, world-wide champions and affixes that change the monsters themselves.
- Encounter workarounds. A first audit found no mission, quest or battlefield script that demands
  a minimum party size, so none were needed yet.
- A Run Moogle in Jeuno.

## Enabling

The module is listed in `modules/init.txt` as `cotz_rogue`. Remove that line to turn it off.
Lua modules load at startup, so no rebuild is needed.
