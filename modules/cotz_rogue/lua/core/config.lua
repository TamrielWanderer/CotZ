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
        BOON         = '[RL]Boon',        -- Prefix. [RL]Boon<index> holds how many times a boon was taken this run
        DRAFTS_TAKEN = '[RL]DraftsTaken', -- Boon drafts used this run
        DRAFTS_BONUS = '[RL]DraftsBonus', -- Extra boon drafts earned this run, from champions
        KILLS        = '[RL]Kills',       -- Kills this run. Feeds the loot and champion rolls
        KIT_CLAIMED  = '[RL]KitClaimed',  -- 1 once the character has taken its free starter kit
        OFFER_REROLLS = '[RL]OfferRerolls', -- Job offer rerolls bought today. Expires at JST midnight
        DRAFT_CHOICES = '[RL]DraftChoices', -- 1 once the fourth boon choice is bought. Permanent
        DRAFT_REROLL  = '[RL]DraftReroll',  -- 1 once the draft reroll is bought. Permanent
        DRAFT_REROLLED = '[RL]DraftRerolled', -- Draft number, counted from 1, whose reroll has been used this run
        TRANSCENDED   = '[RL]Transcended',  -- Prefix. [RL]Transcended<index> is 1 for a boon transcended this run
        BARGAIN       = '[RL]Bargain',      -- Prefix. [RL]Bargain<index> is 1 for a bargain accepted this run
        BOUNTY_PROGRESS = '[RL]BountyProgress', -- Progress on today's bounty. Expires at JST midnight
        BOUNTY_CLAIMED  = '[RL]BountyClaimed',  -- 1 once today's bounty is paid. Expires at JST midnight
        TROPHIES      = '[RL]Trophies',     -- Champion trophies held. Permanent
        TIER          = '[RL]Tier',         -- Prefix. [RL]Tier<spell id> counts the ascension rites of a trust
        TREE          = '[RL]Tree',         -- Prefix. [RL]Tree<spell id> is a bit mask of the tree nodes bought
        STANCE        = '[RL]Stance',       -- Prefix. [RL]Stance<spell id> is the trust's stance: its position in bond.stances, from 0
    },

    -- Local variables. These last until the character or trust leaves the zone.
    localVar =
    {
        BOND     = '[RL]Bond',     -- Bond level already applied to a trust
        STANCE   = '[RL]Stance',   -- On a trust: the stance it was called with, as stored
        CHAMPION = '[RL]Champion', -- On a monster: 1 champion, 2 rolled and not a champion
        AFFIX    = '[RL]Affix',    -- Zone affix already announced to the player in this zone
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

        -- Ascension rites, bought at a Run Moogle once the bond level is reached. A rite costs
        -- champion trophies when the character has enough, and Rogue Shards otherwise.
        -- The trust is renamed when called and gains the modifiers of every tier it has reached.
        tiers =
        {
            { level = 20, suffix = 'II',  shards = 300,  trophies = 1, mods = { [xi.mod.REGEN] = 3, [xi.mod.REFRESH] = 1 } },
            { level = 40, suffix = 'III', shards = 1500, trophies = 3, mods = { [xi.mod.DMG] = -1000, [xi.mod.STORETP] = 10 } },
        },

        -- Enhancement tree. A trust earns one bond point every pointLevels bond levels and
        -- spends them on the nodes of its role. Each node can be bought once.
        pointLevels = 5,

        tree =
        {
            tank =
            {
                { name = 'Bulwark',   text = 'Defense +10%',      cost = 1, mods = { [xi.mod.DEFP] = 10 } },
                { name = 'Taunt',     text = 'Enmity +15',        cost = 1, mods = { [xi.mod.ENMITY] = 15 } },
                { name = 'Fortitude', text = 'HP +15%',           cost = 2, mods = { [xi.mod.HPP] = 15 } },
                { name = 'Aegis',     text = 'Damage taken -10%', cost = 3, mods = { [xi.mod.DMG] = -1000 } },
            },

            healer =
            {
                { name = 'Mercy',     text = 'Cure potency +10%', cost = 1, mods = { [xi.mod.CURE_POTENCY] = 10 } },
                { name = 'Reserve',   text = 'MP +20%',           cost = 1, mods = { [xi.mod.MPP] = 20 } },
                { name = 'Serenity',  text = 'Refresh +2',        cost = 2, mods = { [xi.mod.REFRESH] = 2 } },
                { name = 'Sanctuary', text = 'Damage taken -10%', cost = 3, mods = { [xi.mod.DMG] = -1000 } },
            },

            melee =
            {
                { name = 'Ferocity', text = 'Attack +10%',       cost = 1, mods = { [xi.mod.ATTP] = 10 } },
                { name = 'Keen Eye', text = 'Accuracy +20',      cost = 1, mods = { [xi.mod.ACC] = 20 } },
                { name = 'Flurry',   text = 'Double Attack +5%', cost = 2, mods = { [xi.mod.DOUBLE_ATTACK] = 5 } },
                { name = 'Momentum', text = 'Store TP +15',      cost = 3, mods = { [xi.mod.STORETP] = 15 } },
            },

            ranged =
            {
                { name = 'Marksman', text = 'Ranged attack +10%',  cost = 1, mods = { [xi.mod.RATTP] = 10 } },
                { name = 'Steady',   text = 'Ranged accuracy +20', cost = 1, mods = { [xi.mod.RACC] = 20 } },
                { name = 'Deadeye',  text = 'Critical +5%',        cost = 2, mods = { [xi.mod.CRITHITRATE] = 5 } },
                { name = 'Momentum', text = 'Store TP +15',        cost = 3, mods = { [xi.mod.STORETP] = 15 } },
            },

            caster =
            {
                { name = 'Potency',  text = 'Magic attack +10',   cost = 1, mods = { [xi.mod.MATT] = 10 } },
                { name = 'Clarity',  text = 'Magic accuracy +20', cost = 1, mods = { [xi.mod.MACC] = 20 } },
                { name = 'Reserve',  text = 'MP +20%',            cost = 2, mods = { [xi.mod.MPP] = 20 } },
                { name = 'Overload', text = 'Magic attack +20',   cost = 3, mods = { [xi.mod.MATT] = 20 } },
            },

            support =
            {
                { name = 'Reserve',  text = 'MP +20%',            cost = 1, mods = { [xi.mod.MPP] = 20 } },
                { name = 'Clarity',  text = 'Magic accuracy +20', cost = 1, mods = { [xi.mod.MACC] = 20 } },
                { name = 'Serenity', text = 'Refresh +2',         cost = 2, mods = { [xi.mod.REFRESH] = 2 } },
                { name = 'Resolve',  text = 'Damage taken -10%',  cost = 3, mods = { [xi.mod.DMG] = -1000 } },
            },
        },

        -- Stances. A trust keeps the one chosen for it, and the stance decides what the trust
        -- does in battle from the next time it is called. See lua/trust/stance.lua.
        -- The stored value is the position in this list, from 0. Add new stances at the end.
        --   keep: the kinds of the trust's own gambits that stay. Left out, every gambit stays.
        --   mods: modifiers added when the trust is called.
        --   weaponSkillsAsap: weapon skills are used as soon as TP allows, never held back.
        --   holdBack: the trust does not attack and stands back from the enemy.
        stances =
        {
            {
                name = 'Balanced',
                text = 'own tactics',
                mods = {},
            },
            {
                name             = 'Offensive',
                text             = 'all out damage',
                keep             = { support = true, offense = true, combat = true, neutral = true, mixed = true },
                mods             = {},
                weaponSkillsAsap = true,
            },
            {
                name = 'Defensive',
                text = 'holds enmity, tanks',
                keep = { support = true, tank = true, combat = true, neutral = true },
                mods = { [xi.mod.ENMITY] = 25 },
            },
            {
                name     = 'Healing',
                text     = 'cures and buffs only',
                keep     = { support = true, neutral = true },
                mods     = { [xi.mod.ENMITY] = -25 },
                holdBack = true,
            },
        },
    },

    -- Run Moogle prices, in banked Rogue Shards.
    prices =
    {
        offerReroll  = 50,   -- Reroll today's job offer, once per day
        removeBoon   = 100,
        draftChoice  = 1500, -- Fourth boon choice in every draft, permanent
        draftReroll  = 1000, -- One reroll per draft, permanent
        transcend    = 5000, -- Per boon, for the rest of the run
        randomCipher = 300,
        chosenCipher = 1000,
    },

    -- A transcended boon gives this many times its normal effect.
    transcendFactor = 2,

    -- Bargains. Accepted at a Run Moogle during a run, and kept until the run ends.
    -- exp: extra experience bonus percent. shards: multiplier.
    bargains =
    {
        { name = 'Frailty',   text = 'HP -25%, exp +30%',         mods = { [xi.mod.HPP] = -25 }, exp = 30 },
        { name = 'Drought',   text = 'MP -25%, exp +30%',         mods = { [xi.mod.MPP] = -25 }, exp = 30 },
        { name = 'Exposure',  text = 'DEF -20%, shards x1.5',     mods = { [xi.mod.DEFP] = -20 }, shards = 1.5 },
        { name = 'Fragility', text = 'Dmg taken +25%, exp +40%',  mods = { [xi.mod.DMG] = 2500 }, exp = 40 },
        { name = 'Blindness', text = 'Accuracy -20, shards x1.5', mods = { [xi.mod.ACC] = -20, [xi.mod.RACC] = -20, [xi.mod.MACC] = -20 }, shards = 1.5 },
    },

    -- Daily bounty. One is drawn from the world seed each day and is the same for everyone.
    -- The target is drawn between min and max. Progress only counts during a run, on the run job.
    bounties =
    {
        { kind = 'kills',     text = 'Defeat %d monsters',  min = 40, max = 80, reward = 150 },
        { kind = 'champions', text = 'Defeat %d champions', min = 1,  max = 3,  reward = 250 },
        { kind = 'levels',    text = 'Gain %d levels',      min = 2,  max = 4,  reward = 200 },
        { kind = 'treasures', text = 'Find %d treasures',   min = 2,  max = 4,  reward = 200 },
    },

    -- Other currencies sold for banked Rogue Shards.
    -- kind 'currency' uses the name of a char_points column, 'conquest' gives conquest points,
    -- 'seals' uses the seal type of player:addSeals.
    currencies =
    {
        { label = 'Conquest Pts',  kind = 'conquest', key = 0,                   amount = 1000, price = 100 },
        { label = 'Imp. Standing', kind = 'currency', key = 'imperial_standing', amount = 1000, price = 100 },
        { label = 'Allied Notes',  kind = 'currency', key = 'allied_notes',      amount = 1000, price = 100 },
        { label = 'Cruor',         kind = 'currency', key = 'cruor',             amount = 2000, price = 100 },
        { label = 'Bayld',         kind = 'currency', key = 'bayld',             amount = 1000, price = 100 },
        { label = 'Sparks',        kind = 'currency', key = 'spark_of_eminence', amount = 1000, price = 100 },
        { label = 'Accolades',     kind = 'currency', key = 'unity_accolades',   amount = 1000, price = 150 },
        { label = 'Beast Seals',   kind = 'seals',    key = 0,                   amount = 10,   price = 100 },
        { label = 'Kindred Seals', kind = 'seals',    key = 1,                   amount = 5,    price = 100 },
    },

    -- Boons. One of three is picked at each draft and lasts until the run ends.
    -- mods are added per time the boon is taken. exp is extra experience bonus percent.
    drafts =
    {
        choices   = 3,
        levelsPer = 5, -- A draft every this many levels gained in the run, plus one at the start
    },

    boons =
    {
        { name = 'Vigor',      text = 'HP +10%',            mods = { [xi.mod.HPP] = 10 } },
        { name = 'Clarity',    text = 'MP +10%',            mods = { [xi.mod.MPP] = 10 } },
        { name = 'Might',      text = 'Attack +8%',         mods = { [xi.mod.ATTP] = 8, [xi.mod.RATTP] = 8 } },
        { name = 'Focus',      text = 'Accuracy +15',       mods = { [xi.mod.ACC] = 15, [xi.mod.RACC] = 15 } },
        { name = 'Insight',    text = 'Magic +8',           mods = { [xi.mod.MATT] = 8, [xi.mod.MACC] = 8 } },
        { name = 'Guard',      text = 'Defense +10%',       mods = { [xi.mod.DEFP] = 10 } },
        { name = 'Evasion',    text = 'Evasion +15',        mods = { [xi.mod.EVA] = 15 } },
        { name = 'Regrowth',   text = 'Regen +2',           mods = { [xi.mod.REGEN] = 2 } },
        { name = 'Wellspring', text = 'Refresh +1',         mods = { [xi.mod.REFRESH] = 1 } },
        { name = 'Flurry',     text = 'Double Attack +3%',  mods = { [xi.mod.DOUBLE_ATTACK] = 3 } },
        { name = 'Precision',  text = 'Critical +3%',       mods = { [xi.mod.CRITHITRATE] = 3 } },
        { name = 'Momentum',   text = 'Store TP +5',        mods = { [xi.mod.STORETP] = 5 } },
        { name = 'Fortune',    text = 'Treasure Hunter +1', mods = { [xi.mod.TREASURE_HUNTER] = 1 } },
        { name = 'Scholar',    text = 'Experience +10%',    mods = {}, exp = 10 },
    },

    -- Zone affixes. Each zone has one per day, from the world seed. They act on the rogue
    -- character only, so other players in the zone are not affected.
    -- exp: extra experience bonus percent. shards and loot: multipliers.
    affixes =
    {
        { name = 'Calm',       text = 'no effect',                     mods = {} },
        { name = 'Bountiful',  text = 'experience +25%',               mods = {}, exp = 25 },
        { name = 'Glittering', text = 'Rogue Shards x2',               mods = {}, shards = 2 },
        { name = 'Lucky',      text = 'loot chance x2',                mods = {}, loot = 2 },
        { name = 'Vital',      text = 'HP +10%, Regen +2',             mods = { [xi.mod.HPP] = 10, [xi.mod.REGEN] = 2 } },
        { name = 'Arcane',     text = 'magic attack and accuracy +10', mods = { [xi.mod.MATT] = 10, [xi.mod.MACC] = 10 } },
        { name = 'Fierce',     text = 'attack +10%, defense -10%',     mods = { [xi.mod.ATTP] = 10, [xi.mod.RATTP] = 10, [xi.mod.DEFP] = -10 } },
        { name = 'Heavy',      text = 'defense +15%, evasion -15',     mods = { [xi.mod.DEFP] = 15, [xi.mod.EVA] = -15 } },
        { name = 'Thin Air',   text = 'MP -15%, experience +30%',      mods = { [xi.mod.MPP] = -15 }, exp = 30 },
        { name = 'Frail',      text = 'HP -15%, Rogue Shards x3',      mods = { [xi.mod.HPP] = -15 }, shards = 3 },
    },

    -- Randomized loot, given straight to the rogue character on a kill.
    loot =
    {
        chance      = 3,  -- Percent per kill that gives experience
        maxAugments = 3,

        -- Augment ids from sql/augments.sql. An augment value of n shows as +(n + 1).
        -- perLevel sets the largest value at a level: floor(level * perLevel), at most 31.
        augments =
        {
            { id = 1,   perLevel = 0.30 }, -- HP
            { id = 9,   perLevel = 0.30 }, -- MP
            { id = 23,  perLevel = 0.10 }, -- Accuracy
            { id = 25,  perLevel = 0.10 }, -- Attack
            { id = 31,  perLevel = 0.10 }, -- Evasion
            { id = 33,  perLevel = 0.10 }, -- DEF
            { id = 35,  perLevel = 0.10 }, -- Magic Accuracy
            { id = 133, perLevel = 0.06 }, -- Magic Attack Bonus
            { id = 512, perLevel = 0.06 }, -- STR
            { id = 513, perLevel = 0.06 }, -- DEX
            { id = 514, perLevel = 0.06 }, -- VIT
            { id = 515, perLevel = 0.06 }, -- AGI
            { id = 516, perLevel = 0.06 }, -- INT
            { id = 517, perLevel = 0.06 }, -- MND
            { id = 518, perLevel = 0.06 }, -- CHR
        },
    },

    -- Starter kits. Each character can take one from a Run Moogle, once, for free.
    -- Which kit a character gets is random and fixed for that character.
    kits =
    {
        { name = 'Survivor', items = { { xi.item.HI_POTION, 6 }, { xi.item.SCROLL_OF_INSTANT_RERAISE, 1 } } },
        { name = 'Scholar',  items = { { xi.item.ETHER, 6 }, { xi.item.FLASK_OF_ECHO_DROPS, 3 } } },
        { name = 'Wanderer', items = { { xi.item.REMEDY, 3 }, { xi.item.MEAT_MITHKABOB, 3 }, { xi.item.SCROLL_OF_INSTANT_WARP, 1 } } },
    },

    -- Champions. A monster the rogue character engages can turn into one.
    champion =
    {
        chance      = 4,   -- Percent per monster engaged at full HP
        mods        = { [xi.mod.HPP] = 150, [xi.mod.ATTP] = 25, [xi.mod.DEFP] = 25, [xi.mod.MATT] = 25 },
        shards      = 25,
        trustChance  = 20, -- Percent chance to learn a random trust the character does not have
        trophyChance = 25, -- Percent chance of a champion trophy, used for ascension rites
    },

    -- Solo scaling for characters that have entered rogue mode. When the party is smaller than
    -- the content expects, the character and its trusts take less damage and deal more.
    -- With deficit = expected size / party size:
    --   damage taken is divided by sqrt(deficit), attack is multiplied by sqrt(deficit).
    solo =
    {
        maxDamageCut   = 60,  -- Percent, upper limit of the damage reduction
        maxAttackBoost = 150, -- Percent, upper limit of the attack bonus

        -- Expected party size by zone, for content without a battlefield.
        expectedByZone =
        {
            [xi.zone.DYNAMIS_SAN_DORIA]       = 18,
            [xi.zone.DYNAMIS_BASTOK]          = 18,
            [xi.zone.DYNAMIS_WINDURST]        = 18,
            [xi.zone.DYNAMIS_JEUNO]           = 18,
            [xi.zone.DYNAMIS_BEAUCEDINE]      = 18,
            [xi.zone.DYNAMIS_XARCABARD]       = 18,
            [xi.zone.DYNAMIS_VALKURM]         = 18,
            [xi.zone.DYNAMIS_BUBURIMU]        = 18,
            [xi.zone.DYNAMIS_QUFIM]           = 18,
            [xi.zone.DYNAMIS_TAVNAZIA]        = 18,
            [xi.zone.APOLLYON]                = 18,
            [xi.zone.TEMENOS]                 = 18,
            [xi.zone.RUAUN_GARDENS]           = 18,
            [xi.zone.VELUGANNON_PALACE]       = 18,
            [xi.zone.THE_SHRINE_OF_RUAVITAU]  = 18,
            [xi.zone.ALTAIEU]                 = 18,
            [xi.zone.GRAND_PALACE_OF_HUXZOI]  = 18,
            [xi.zone.THE_GARDEN_OF_RUHMET]    = 18,
            [xi.zone.HAZHALM_TESTING_GROUNDS] = 18,
            [xi.zone.ARRAPAGO_REMNANTS]       = 6,
            [xi.zone.BHAFLAU_REMNANTS]        = 6,
            [xi.zone.ZHAYOLM_REMNANTS]        = 6,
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
