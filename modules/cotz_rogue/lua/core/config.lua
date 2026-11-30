-----------------------------------
-- CotZ Rogue: settings
--
-- Custom content. Nothing in this module reproduces retail behaviour.
-- Every tunable value of the module lives here.
-----------------------------------
local config =
{
    -- Mixed into every seed. Change it to give this server its own sequence of days.
    serverSalt = 'cotz',

    -- Character variables. Everything the module stores on a character uses the [RL] prefix.
    var =
    {
        ACTIVE      = '[RL]Active',     -- 1 while the character has rogue status
        JOB         = '[RL]Job',        -- Main job locked in for the run
        SEED        = '[RL]Seed',       -- Run seed, fixed when the run starts. 31 bits, char vars are signed
        START_LEVEL = '[RL]StartLevel', -- Level of the run job when the run started
        RUN_SHARDS  = '[RL]RunShards',  -- Rogue Shards earned this run, lost on death until banked
        SHARDS      = '[RL]Shards',     -- Banked Rogue Shards, permanent
        LOCKOUT     = '[RL]Lockout',    -- Set on death, expires at the next JST midnight
        ENTERED     = '[RL]Entered',    -- 1 once the character has started a first run
        TRUST_SLOTS = '[RL]TrustSlots', -- Extra trust slots bought with Rogue Shards, 0 to 2
        BOND        = '[RL]Bond',       -- Prefix. [RL]Bond<spell id> holds a trust's total bond experience
    },

    -- Local variables. These last until the character or trust leaves the zone.
    localVar =
    {
        BONUS = '[RL]Bonus', -- Experience bonus percent currently applied to the player
        BOND  = '[RL]Bond',  -- Bond level already applied to a trust
    },

    -- Job offer at the start of a run.
    jobOffer =
    {
        count     = 3,   -- Jobs offered
        maxLevel  = 99,
        minWeight = 5,   -- Floor, so capped jobs can still be offered
        exponent  = 2,   -- weight = max(minWeight, 100 - level) ^ exponent
    },

    -- Experience and capacity point bonus while the status is active, in percent. First guesses, to be tuned.
    expBonus =
    {
        base          = 50,
        streakPerStep = 10,  -- Per streakLevels levels gained in the run
        streakLevels  = 5,
        streakMax     = 100,
        catchUpMax    = 50,  -- At the largest gap to the character's highest job
    },

    -- Rogue Shards.
    shards =
    {
        expPerShard = 100,           -- One shard per this much experience from a kill, at least one per kill
        slotPrices  = { 500, 2000 }, -- Fourth and fifth trust slot
    },

    -- Trusts given at the start of a run, if the character does not have them.
    trustGrant =
    {
        starters    = { xi.magic.spell.EXCENMILLE, xi.magic.spell.NAJI, xi.magic.spell.KUPIPI },
        randomCount = 3,
    },

    -- Trust bonds. A bond level is reached at expPerLevel * (level - 1) ^ 2 total bond experience.
    bond =
    {
        maxLevel    = 50,
        expPerLevel = 400,

        -- Role of a trust, from its main job. Jobs not listed are melee.
        roleByJob =
        {
            [xi.job.PLD] = 'tank',
            [xi.job.NIN] = 'tank',
            [xi.job.RUN] = 'tank',
            [xi.job.WHM] = 'healer',
            [xi.job.SCH] = 'healer',
            [xi.job.BLM] = 'caster',
            [xi.job.SMN] = 'caster',
            [xi.job.RNG] = 'ranged',
            [xi.job.BRD] = 'support',
            [xi.job.COR] = 'support',
            [xi.job.GEO] = 'support',
            [xi.job.RDM] = 'support',
        },

        -- Modifier gained per bond level, by role. The total is rounded down.
        modsByRole =
        {
            tank    = { [xi.mod.HPP] = 1.0, [xi.mod.DEFP] = 0.5 },
            healer  = { [xi.mod.MPP] = 1.0, [xi.mod.CURE_POTENCY] = 0.4, [xi.mod.HPP] = 0.4 },
            melee   = { [xi.mod.ATTP] = 0.6, [xi.mod.ACC] = 1.0, [xi.mod.HPP] = 0.4 },
            ranged  = { [xi.mod.RATTP] = 0.6, [xi.mod.RACC] = 1.0, [xi.mod.HPP] = 0.4 },
            caster  = { [xi.mod.MATT] = 0.6, [xi.mod.MACC] = 1.0, [xi.mod.MPP] = 0.6, [xi.mod.HPP] = 0.3 },
            support = { [xi.mod.MPP] = 1.0, [xi.mod.MACC] = 0.6, [xi.mod.HPP] = 0.5 },
        },
    },

    -- Where the Run Moogles stand. Each is two yalms in front of that city's Explorer Moogle.
    -- The positions were worked out from the Explorer Moogle data and have not been checked in game.
    moogles =
    {
        { zone = 'Bastok_Mines',       x = 79.860,  y = 0.000,   z = -65.001, rotation = 109 },
        { zone = 'Northern_San_dOria', x = 115.026, y = -0.199,  z = -7.045,  rotation = 160 },
        { zone = 'Port_Windurst',      x = 184.619, y = -11.999, z = 219.178, rotation = 223 },
    },
}

return config
