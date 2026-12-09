-----------------------------------
-- Verifies the pure parts of the cotz_rogue module: the seeded generator and
-- the weighted job offer.
--
-- See: modules/cotz_rogue/
-----------------------------------
local rng     = require('modules/cotz_rogue/lua/core/rng')
local run     = require('modules/cotz_rogue/lua/core/run')
local bond    = require('modules/cotz_rogue/lua/trust/bond')
local stance  = require('modules/cotz_rogue/lua/trust/stance')
local boons   = require('modules/cotz_rogue/lua/random/boons')
local affixes = require('modules/cotz_rogue/lua/random/affixes')
local loot    = require('modules/cotz_rogue/lua/random/loot')
local scaling = require('modules/cotz_rogue/lua/solo/scaling')
local bounty  = require('modules/cotz_rogue/lua/random/bounty')
local menu    = require('modules/cotz_rogue/lua/npc/menu')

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

    -- The generator's methods are called with a dot and the generator as the first argument:
    -- the binding usage check reads every colon call in scripts/ as an entity binding.
    describe('rng.new', function()
        it('repeats the same sequence for the same seed', function()
            local first  = rng.new(12345)
            local second = rng.new(12345)

            for _ = 1, 100 do
                assert(first.next(first) == second.next(second), 'sequences diverged')
            end
        end)

        it('matches the xorshift32 reference value', function()
            local generator = rng.new(1)

            assert(generator.next(generator) == 270369, 'first output for seed 1')
        end)

        it('accepts a zero seed', function()
            local generator = rng.new(0)

            assert(generator.next(generator) ~= 0, 'zero seed must not lock the generator at zero')
        end)

        it('keeps integers inside the requested range', function()
            local generator = rng.new(99)

            for _ = 1, 1000 do
                local value = generator.int(generator, 3, 7)
                assert(value >= 3 and value <= 7, string.format('%d is outside 3 to 7', value))
            end
        end)

        it('never picks a zero weight', function()
            local generator = rng.new(7)

            for _ = 1, 1000 do
                assert(generator.weightedIndex(generator, { 0, 5, 0 }) == 2, 'picked a zero weight')
            end

            assert(generator.weightedIndex(generator, { 0, 0 }) == nil, 'all zero weights must return nil')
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
            local tank  = bond.modsFor(xi.job.PLD, 50, 1, 0, 1)
            local melee = bond.modsFor(xi.job.WAR, 10, 1, 0, 1)

            assert(tank[xi.mod.HPP] == 50 and tank[xi.mod.DEFP] == 25, 'tank at level 50')
            assert(melee[xi.mod.ATTP] == 6 and melee[xi.mod.ACC] == 10 and melee[xi.mod.HPP] == 4, 'unlisted job is melee')
        end)

        it('adds tree nodes, ascension tiers and the stance', function()
            -- Tank with nodes 1 and 4, tier III, defensive stance.
            local tank = bond.modsFor(xi.job.PLD, 40, 3, 9, 3)

            assert(tank[xi.mod.DEFP] == 20 + 10, 'role bonus and Bulwark')
            assert(tank[xi.mod.DMG] == -1000 - 1000, 'Aegis and tier III')
            assert(tank[xi.mod.REGEN] == 3, 'tier II')
            assert(tank[xi.mod.ENMITY] == 25, 'the defensive stance, node 2 was not bought')
        end)
    end)

    describe('trust stances', function()
        -- Stored stance values: 0 balanced, 1 offensive, 2 defensive, 3 healing.
        local cure    = { ai.r.MA, ai.s.HIGHEST, xi.magic.spellFamily.CURE }
        local nuke    = { ai.r.MA, ai.s.HIGHEST, xi.magic.spellFamily.NONE }
        local slow    = { ai.r.MA, ai.s.HIGHEST, xi.magic.spellFamily.SLOW }
        local flash   = { ai.r.MA, ai.s.SPECIFIC, xi.magic.spell.FLASH }
        local provoke = { ai.r.JA, ai.s.SPECIFIC, xi.ja.PROVOKE }
        local berserk = { ai.r.JA, ai.s.SPECIFIC, xi.ja.BERSERK }

        it('sorts gambits into kinds', function()
            assert(stance.kindOf(ai.t.PARTY, cure) == 'support', 'a cure on the party')
            assert(stance.kindOf(ai.t.TARGET, nuke) == 'offense', 'the strongest damage spell')
            assert(stance.kindOf(ai.t.TARGET, slow) == 'combat', 'an enfeeble')
            assert(stance.kindOf(ai.t.TARGET, flash) == 'tank', 'Flash')
            assert(stance.kindOf(ai.t.SELF, provoke) == 'tank', 'Provoke, whatever the target of the gambit')
            assert(stance.kindOf(ai.t.SELF, berserk) == 'offense', 'Berserk')
            assert(stance.kindOf(ai.t.SELF, { ai.r.JA, ai.s.SPECIFIC, xi.ja.MEDITATE }) == 'combat', 'an unlisted ability on the trust itself')
            assert(stance.kindOf(ai.t.TARGET, { ai.r.RATTACK, 0, 0 }) == 'offense', 'a ranged attack')
            assert(stance.kindOf(ai.t.SELF, { ai.r.ANIM_STRING, ai.s.RANDOM_ANIMATION, 4 }) == 'neutral', 'an idle animation')
            assert(stance.kindOf(ai.t.TARGET, { nuke, flash }) == 'mixed', 'two reactions of different kinds')
        end)

        it('keeps every gambit in the balanced stance', function()
            assert(stance.keeps(0, ai.t.TARGET, nuke) and stance.keeps(0, ai.t.SELF, provoke) and stance.keeps(0, ai.t.PARTY, cure), 'balanced')
        end)

        it('keeps only cures and buffs in the healing stance', function()
            assert(stance.keeps(3, ai.t.PARTY, cure), 'cure')
            assert(not stance.keeps(3, ai.t.TARGET, nuke), 'damage spell')
            assert(not stance.keeps(3, ai.t.TARGET, slow), 'enfeeble')
            assert(not stance.keeps(3, ai.t.TARGET, flash), 'Flash')
            assert(not stance.keeps(3, ai.t.SELF, provoke), 'Provoke')
            assert(not stance.keeps(3, ai.t.SELF, berserk), 'Berserk')
        end)

        it('drops enmity tools in the offensive stance and damage in the defensive one', function()
            assert(stance.keeps(1, ai.t.TARGET, nuke) and not stance.keeps(1, ai.t.SELF, provoke), 'offensive')
            assert(stance.keeps(2, ai.t.SELF, provoke) and not stance.keeps(2, ai.t.TARGET, nuke), 'defensive')
            assert(stance.keeps(1, ai.t.SELF, berserk) and not stance.keeps(2, ai.t.SELF, berserk), 'Berserk')
            assert(stance.keeps(1, ai.t.PARTY, cure) and stance.keeps(2, ai.t.PARTY, cure), 'both keep cures')
        end)

        it('adds abilities only to trusts of the right job and level', function()
            local lowWarrior  = stance.kitFor('Defensive', 'first', xi.job.WAR, 10)
            local highWarrior = stance.kitFor('Defensive', 'first', xi.job.WAR, 30)
            local whiteMage   = stance.kitFor('Defensive', 'first', xi.job.WHM, 99)
            local count       = { low = 0, high = 0, mage = 0 }

            for _, entry in ipairs(lowWarrior) do
                count.low = count.low + (entry.act[1] == ai.r.JA and 1 or 0)
            end

            for _, entry in ipairs(highWarrior) do
                count.high = count.high + (entry.act[1] == ai.r.JA and 1 or 0)
            end

            for _, entry in ipairs(whiteMage) do
                count.mage = count.mage + (entry.act[1] == ai.r.JA and 1 or 0)
            end

            assert(count.low == 1, 'Provoke at level 10')
            assert(count.high == 2, 'Provoke and Defender at level 30')
            assert(count.mage == 0, 'no warrior abilities for a white mage')
            assert(#stance.kitFor('Balanced', 'first', xi.job.WAR, 99) == 0, 'the balanced stance adds nothing')
        end)

        it('has a main job for every trust in the pool', function()
            local trustPool = require('modules/cotz_rogue/lua/data/trust_pool')
            local trustJobs = require('modules/cotz_rogue/lua/data/trust_jobs')

            for _, trustId in ipairs(trustPool) do
                assert(trustJobs[trustId], string.format('trust %d has no job', trustId))
            end
        end)

        it('earns a bond point every five levels and counts what is spent', function()
            assert(bond.pointsFor(4) == 0 and bond.pointsFor(5) == 1 and bond.pointsFor(50) == 10, 'points earned')
            assert(bond.pointsSpent('tank', 0) == 0, 'nothing bought')
            assert(bond.pointsSpent('tank', 9) == 4, 'nodes 1 and 4 cost 1 and 3')
        end)

        it('offers an ascension rite only at the bond level of the next tier', function()
            assert(bond.nextRite(19, 1) == nil, 'below the tier II level')
            assert(bond.nextRite(20, 1).suffix == 'II', 'tier II')
            assert(bond.nextRite(39, 2) == nil, 'below the tier III level')
            assert(bond.nextRite(40, 2).suffix == 'III', 'tier III')
            assert(bond.nextRite(50, 3) == nil, 'no tier after III')
        end)
    end)

    describe('boon drafts', function()
        it('gives one draft at the start and one every five levels', function()
            assert(boons.draftsForLevels(0) == 1, 'start')
            assert(boons.draftsForLevels(4) == 1, 'four levels')
            assert(boons.draftsForLevels(10) == 3, 'ten levels')
        end)

        it('offers three different boons and repeats for the same seed', function()
            local first  = boons.pick(rng.new(77), 3)
            local second = boons.pick(rng.new(77), 3)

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

    describe('daily bounty', function()
        it('is the same all day and stays inside its range', function()
            for seed = 1, 100 do
                local first  = bounty.pick(seed)
                local second = bounty.pick(seed)

                assert(first.text == second.text and first.target == second.target, 'bounty is not stable')
                assert(first.target >= 1 and first.reward > 0, 'bounty target or reward')
            end
        end)
    end)

    describe('paged menus', function()
        it('keeps every page inside the packet and loses no option', function()
            local entries = {}
            for index = 1, 40 do
                table.insert(entries, { string.format('Option number %d with a fairly long text', index) })
            end

            local title = 'A menu title'
            local pages = menu.paginate(title, entries)
            local total = 0

            for _, page in ipairs(pages) do
                local bytes = #title + 2 + #'More' + 2 + #'Close' + 2

                for _, entry in ipairs(page) do
                    bytes = bytes + #entry[1] + 2
                    total = total + 1
                end

                assert(bytes <= 150, string.format('a page takes %d bytes', bytes))
            end

            assert(total == 40, string.format('%d of 40 options kept', total))
        end)
    end)
end)
