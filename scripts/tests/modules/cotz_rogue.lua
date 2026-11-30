-----------------------------------
-- Verifies the pure parts of the cotz_rogue module: the seeded generator and
-- the weighted job offer.
--
-- See: modules/cotz_rogue/
-----------------------------------
local rng     = require('modules/cotz_rogue/lua/core/rng')
local run     = require('modules/cotz_rogue/lua/core/run')
local bond    = require('modules/cotz_rogue/lua/trust/bond')
local boons   = require('modules/cotz_rogue/lua/random/boons')
local affixes = require('modules/cotz_rogue/lua/random/affixes')
local loot    = require('modules/cotz_rogue/lua/random/loot')
local scaling = require('modules/cotz_rogue/lua/solo/scaling')

describe('Module: cotz_rogue', function()
    describe('rng.hash', function()
        it('matches the FNV-1a reference values', function()
            assert(rng.hash('') == 0x811C9DC5, 'empty string')
            assert(rng.hash('a') == 0xE40C292C, 'single character')
            assert(rng.hash('foobar') == 0xBF9CF968, 'longer string')
        end)

        it('joins its arguments', function()
            assert(rng.hash('foo', 'bar') == rng.hash('foo:bar'), 'arguments are joined with a colon')
            assert(rng.hash('cotz', 1) ~= rng.hash('cotz', 2), 'different arguments give different hashes')
        end)
    end)

    describe('rng.new', function()
        it('repeats the same sequence for the same seed', function()
            local first  = rng.new(12345)
            local second = rng.new(12345)

            for _ = 1, 100 do
                assert(first:next() == second:next(), 'sequences diverged')
            end
        end)

        it('matches the xorshift32 reference value', function()
            assert(rng.new(1):next() == 270369, 'first output for seed 1')
        end)

        it('accepts a zero seed', function()
            assert(rng.new(0):next() ~= 0, 'zero seed must not lock the generator at zero')
        end)

        it('keeps integers inside the requested range', function()
            local generator = rng.new(99)

            for _ = 1, 1000 do
                local value = generator:int(3, 7)
                assert(value >= 3 and value <= 7, string.format('%d is outside 3 to 7', value))
            end
        end)

        it('never picks a zero weight', function()
            local generator = rng.new(7)

            for _ = 1, 1000 do
                assert(generator:weightedIndex({ 0, 5, 0 }) == 2, 'picked a zero weight')
            end

            assert(generator:weightedIndex({ 0, 0 }) == nil, 'all zero weights must return nil')
        end)
    end)

    describe('job offer', function()
        local levels =
        {
            { job = xi.job.WAR, level = 99 },
            { job = xi.job.MNK, level = 1 },
            { job = xi.job.WHM, level = 50 },
            { job = xi.job.BLM, level = 75 },
            { job = xi.job.RDM, level = 10 },
        }

        it('weights low levels above high levels', function()
            assert(run.jobWeight(1) == 9801, 'level 1')
            assert(run.jobWeight(50) == 2500, 'level 50')
            assert(run.jobWeight(99) == 25, 'level 99 uses the floor')
        end)

        it('offers three different jobs', function()
            local picked = run.pickJobs(levels, 1)

            assert(#picked == 3, string.format('expected 3 jobs, got %d', #picked))
            assert(picked[1] ~= picked[2] and picked[1] ~= picked[3] and picked[2] ~= picked[3], 'jobs repeat')
        end)

        it('offers every job when fewer than three are unlocked', function()
            local picked = run.pickJobs({ levels[1], levels[2] }, 1)

            assert(#picked == 2, string.format('expected 2 jobs, got %d', #picked))
        end)

        it('gives the same offer for the same seed', function()
            local first  = run.pickJobs(levels, 424242)
            local second = run.pickJobs(levels, 424242)

            for index = 1, #first do
                assert(first[index] == second[index], 'offers differ for the same seed')
            end
        end)

        it('offers the level 1 job far more often than the level 99 job', function()
            local counts = { [xi.job.WAR] = 0, [xi.job.MNK] = 0 }

            for seed = 1, 2000 do
                local first = run.pickJobs(levels, seed)[1]
                if counts[first] then
                    counts[first] = counts[first] + 1
                end
            end

            assert(counts[xi.job.MNK] > counts[xi.job.WAR] * 20,
                string.format('level 1 job picked first %d times, level 99 job %d times', counts[xi.job.MNK], counts[xi.job.WAR]))
        end)
    end)

    describe('experience bonus', function()
        it('starts at the base bonus', function()
            assert(run.bonusFor(10, 10, 10) == 50, 'no levels gained, no gap')
        end)

        it('adds a streak step every five levels and stops at the cap', function()
            assert(run.bonusFor(14, 10, 14) == 50, 'four levels gained')
            assert(run.bonusFor(15, 10, 15) == 60, 'five levels gained')
            assert(run.bonusFor(99, 1, 99) == 150, 'streak is capped at 100')
        end)

        it('adds catch-up for a job below the highest job', function()
            assert(run.bonusFor(1, 1, 99) == 100, 'largest gap gives the full catch-up')
            assert(run.bonusFor(50, 50, 99) == 75, 'half the gap gives half')
        end)

        it('never goes below the base when the level dropped', function()
            assert(run.bonusFor(8, 10, 8) == 50, 'level below the start level')
        end)
    end)

    describe('trust bonds', function()
        it('turns bond experience into a level', function()
            assert(bond.levelFromExp(0) == 1, 'no experience')
            assert(bond.levelFromExp(399) == 1, 'just below level 2')
            assert(bond.levelFromExp(400) == 2, 'level 2')
            assert(bond.levelFromExp(bond.expForLevel(50)) == 50, 'level 50')
            assert(bond.levelFromExp(100000000) == 50, 'capped at the maximum level')
        end)

        it('gives modifiers by role', function()
            local tank  = bond.modsFor(xi.job.PLD, 50)
            local melee = bond.modsFor(xi.job.WAR, 10)

            assert(tank[xi.mod.HPP] == 50 and tank[xi.mod.DEFP] == 25, 'tank at level 50')
            assert(melee[xi.mod.ATTP] == 6 and melee[xi.mod.ACC] == 10 and melee[xi.mod.HPP] == 4, 'unlisted job is melee')
        end)

        it('reaches ascension tiers at the tier levels', function()
            assert(bond.tierFor(19) == 1, 'below tier II')
            assert(bond.tierFor(20) == 2, 'tier II')
            assert(bond.tierFor(40) == 3, 'tier III')
        end)

        it('adds milestone and tier modifiers on top of the role bonus', function()
            local tank = bond.modsFor(xi.job.PLD, 40)

            assert(tank[xi.mod.ENMITY] == 10, 'level 10 milestone')
            assert(tank[xi.mod.DMG] == -2000, 'level 30 milestone and tier III both cut damage')
            assert(tank[xi.mod.REGEN] == 3, 'tier II')
        end)
    end)

    describe('boon drafts', function()
        it('gives one draft at the start and one every five levels', function()
            assert(boons.draftsForLevels(0) == 1, 'start')
            assert(boons.draftsForLevels(4) == 1, 'four levels')
            assert(boons.draftsForLevels(10) == 3, 'ten levels')
        end)

        it('offers three different boons and repeats for the same seed', function()
            local first  = boons.pick(rng.new(77))
            local second = boons.pick(rng.new(77))

            assert(#first == 3, 'three choices')
            assert(first[1] ~= first[2] and first[1] ~= first[3] and first[2] ~= first[3], 'choices repeat')
            assert(first[1] == second[1] and first[2] == second[2] and first[3] == second[3], 'same seed, same draft')
        end)
    end)

    describe('zone affixes', function()
        it('gives a zone the same affix all day and varies across zones', function()
            local names = {}

            for zoneId = 1, 60 do
                assert(affixes.pick(1234, zoneId) == affixes.pick(1234, zoneId), 'affix is not stable')
                names[affixes.pick(1234, zoneId).name] = true
            end

            local count = 0
            for _ in pairs(names) do
                count = count + 1
            end

            assert(count >= 5, string.format('only %d different affixes across 60 zones', count))
        end)
    end)

    describe('loot', function()
        it('maps levels to bands', function()
            assert(loot.bandFor(1) == 1 and loot.bandFor(10) == 1, 'band 1')
            assert(loot.bandFor(11) == 2, 'band 2')
            assert(loot.bandFor(99) == 10 and loot.bandFor(150) == 10, 'band 10')
        end)

        it('rolls one to three different augments inside the value range', function()
            for seed = 1, 200 do
                local augments = loot.rollAugments(75, rng.new(seed))
                local seen     = {}

                assert(#augments >= 1 and #augments <= 3, 'augment count')

                for _, augment in ipairs(augments) do
                    assert(not seen[augment.id], 'augment repeats')
                    assert(augment.value >= 0 and augment.value <= 31, 'augment value')
                    seen[augment.id] = true
                end
            end
        end)
    end)

    describe('solo scaling', function()
        it('does nothing for a full party', function()
            local damageCut, attackBoost = scaling.factorFor(6, 6)

            assert(damageCut == 0 and attackBoost == 0, 'full party')
        end)

        it('scales with the square root of the deficit and stops at the caps', function()
            local damageCut, attackBoost = scaling.factorFor(18, 6)

            assert(damageCut == 42 and attackBoost == 73, 'six in content for eighteen')

            damageCut, attackBoost = scaling.factorFor(18, 1)

            assert(damageCut == 60 and attackBoost == 150, 'capped')
        end)
    end)
end)
