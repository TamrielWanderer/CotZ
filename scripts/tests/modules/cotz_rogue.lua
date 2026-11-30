-----------------------------------
-- Verifies the pure parts of the cotz_rogue module: the seeded generator and
-- the weighted job offer.
--
-- See: modules/cotz_rogue/
-----------------------------------
local rng  = require('modules/cotz_rogue/lua/core/rng')
local run  = require('modules/cotz_rogue/lua/core/run')
local bond = require('modules/cotz_rogue/lua/trust/bond')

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
    end)
end)
