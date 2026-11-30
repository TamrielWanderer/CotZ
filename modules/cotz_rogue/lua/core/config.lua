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
    },

    -- Job offer at the start of a run.
    jobOffer =
    {
        count     = 3,   -- Jobs offered
        maxLevel  = 99,
        minWeight = 5,   -- Floor, so capped jobs can still be offered
        exponent  = 2,   -- weight = max(minWeight, 100 - level) ^ exponent
    },

    -- Experience bonus while the status is active, in percent. First guesses, to be tuned.
    expBonus =
    {
        base           = 50,
        streakPerStep  = 10,  -- Per streakLevels levels gained in the run
        streakLevels   = 5,
        streakMax      = 100,
        catchUpMax     = 50,  -- At the largest gap to the character's highest job
    },
}

return config
