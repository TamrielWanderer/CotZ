-----------------------------------
-- CotZ Rogue: the run itself
--
-- Job offers, the experience bonus, the modifiers a run gives, Rogue Shards, and
-- starting and ending a run.
-----------------------------------
local config    = require('modules/cotz_rogue/lua/core/config')
local rng       = require('modules/cotz_rogue/lua/core/rng')
local state     = require('modules/cotz_rogue/lua/core/state')
local bond      = require('modules/cotz_rogue/lua/trust/bond')
local boons     = require('modules/cotz_rogue/lua/random/boons')
local affixes   = require('modules/cotz_rogue/lua/random/affixes')
local loot      = require('modules/cotz_rogue/lua/random/loot')
local champions = require('modules/cotz_rogue/lua/random/champions')
local bargains  = require('modules/cotz_rogue/lua/random/bargains')
local bounty    = require('modules/cotz_rogue/lua/random/bounty')
local scaling   = require('modules/cotz_rogue/lua/solo/scaling')
local trustPool = require('modules/cotz_rogue/lua/data/trust_pool')
-----------------------------------
local run = {}

local channel = xi.msg.channel.SYSTEM_3

-- Modifiers this module has added to each character, by character id, as { [xi.mod.*] = amount }.
-- A character's modifiers are lost when it changes zone, so the entry is dropped on zone in.
local appliedMods = {}

run.worldSeed = state.worldSeed
run.isActive  = state.isActive

-----------------------------------
-- Job offer
-----------------------------------

run.jobWeight = function(level)
    local offer = config.jobOffer

    return math.max(offer.minWeight, offer.maxLevel + 1 - level) ^ offer.exponent
end

-- Draws up to config.jobOffer.count different jobs, lower levels more often.
-- levels: list of { job = xi.job.*, level = number }, in a fixed order.
-- Returns a list of job ids.
run.pickJobs = function(levels, seed)
    local generator = rng.new(rng.hash(seed, 'jobOffer'))
    local jobs      = {}
    local weights   = {}

    for index, entry in ipairs(levels) do
        jobs[index]    = entry.job
        weights[index] = run.jobWeight(entry.level)
    end

    local picked = {}
    while #picked < config.jobOffer.count and #jobs > 0 do
        local index = generator:weightedIndex(weights)

        table.insert(picked, jobs[index])
        table.remove(jobs, index)
        table.remove(weights, index)
    end

    return picked
end

-- The job offer for this player and seed, from the jobs the player has unlocked.
run.jobOffer = function(player, seed)
    local levels = {}
    for job = xi.job.WAR, xi.job.RUN do
        if player:hasJob(job) then
            table.insert(levels, { job = job, level = player:getJobLevel(job) })
        end
    end

    return run.pickJobs(levels, seed)
end

-- Today's offer for this player. The same until the daily reset, so talking to the
-- Run Moogle again does not reroll it.
-- A reroll bought at the Run Moogle changes the seed for the rest of the day.
run.todaysOffer = function(player)
    return run.jobOffer(player, rng.hash(state.worldSeed(), player:getID(), 'offer', player:getCharVar(config.var.OFFER_REROLLS)))
end

-----------------------------------
-- Experience bonus and modifiers
-----------------------------------

-- Bonus percent for a run job at this level, before boons and zone affixes.
-- startLevel: level of the job when the run started. highestLevel: the character's highest job.
run.bonusFor = function(level, startLevel, highestLevel)
    local settings = config.expBonus
    local steps    = math.floor(math.max(level - startLevel, 0) / settings.streakLevels)
    local streak   = math.min(steps * settings.streakPerStep, settings.streakMax)
    local catchUp  = math.floor(settings.catchUpMax * math.max(highestLevel - level, 0) / (config.jobOffer.maxLevel - 1))

    return settings.base + streak + catchUp
end

-- The experience bonus this player has right now. Zero unless a run is active on the run job.
run.expBonus = function(player)
    if not state.onRunJob(player) then
        return 0
    end

    local highestLevel = 0
    for job = xi.job.WAR, xi.job.RUN do
        highestLevel = math.max(highestLevel, player:getJobLevel(job))
    end

    local _, boonExp    = boons.totals(player)
    local _, bargainExp = bargains.totals(player)

    return run.bonusFor(player:getMainLvl(), player:getCharVar(config.var.START_LEVEL), highestLevel) +
        boonExp +
        bargainExp +
        (affixes.current(player).exp or 0)
end

-- Every modifier the module wants on the player right now.
run.targetMods = function(player)
    local target = {}

    if state.onRunJob(player) then
        local bonus = run.expBonus(player)

        target[xi.mod.EXP_BONUS]      = bonus
        target[xi.mod.CAPACITY_BONUS] = bonus

        local boonMods    = boons.totals(player)
        local bargainMods = bargains.totals(player)

        for _, mods in ipairs({ boonMods, bargainMods, affixes.current(player).mods }) do
            for mod, amount in pairs(mods) do
                target[mod] = (target[mod] or 0) + amount
            end
        end
    end

    for mod, amount in pairs(scaling.mods(player)) do
        target[mod] = (target[mod] or 0) + amount
    end

    return target
end

-- Brings the player's modifiers in line with run.targetMods, changing only what differs.
run.refreshMods = function(player)
    local playerId = player:getID()
    local applied  = appliedMods[playerId] or {}
    local target   = run.targetMods(player)

    for mod, amount in pairs(applied) do
        if target[mod] ~= amount then
            player:delMod(mod, amount)
        end
    end

    for mod, amount in pairs(target) do
        if applied[mod] ~= amount then
            player:addMod(mod, amount)
        end
    end

    appliedMods[playerId] = target
end

-- Forgets what was applied. Called on zone in, when the character object is new.
run.resetMods = function(player)
    appliedMods[player:getID()] = nil
end

-----------------------------------
-- Listeners
-----------------------------------

-- Listeners belong to the character object, which is rebuilt on every zone, so this
-- is called on each zone in and when a first run starts.
run.attachListeners = function(player)
    player:removeListener('COTZ_ROGUE_EXP')
    player:addListener('EXPERIENCE_POINTS', 'COTZ_ROGUE_EXP', function(playerArg, mob, exp)
        if exp <= 0 then
            return
        end

        if state.onRunJob(playerArg) then
            local _, _, bargainShards = bargains.totals(playerArg)
            local shards              = math.floor(math.max(math.floor(exp / config.shards.expPerShard), 1) * (affixes.current(playerArg).shards or 1) * bargainShards)

            playerArg:setCharVar(config.var.RUN_SHARDS, playerArg:getCharVar(config.var.RUN_SHARDS) + shards)
        end

        -- Only the player's own trusts. A mixed party can hold another player's.
        for _, member in pairs(playerArg:getPartyWithTrusts()) do
            if member:getObjType() == xi.objType.TRUST then
                local master = member:getMaster()

                if master and master:getID() == playerArg:getID() then
                    bond.addExp(playerArg, member, exp)
                end
            end
        end
    end)

    -- Fires on the claiming character once for each party member, with that member.
    player:removeListener('COTZ_ROGUE_KILL')
    player:addListener('DEFEATED_MOB', 'COTZ_ROGUE_KILL', function(mob, member, optParams)
        if not state.onRunJob(member) then
            return
        end

        local kills = member:getCharVar(config.var.KILLS) + 1

        member:setCharVar(config.var.KILLS, kills)
        bounty.progress(member, 'kills', 1)

        if mob:getLocalVar(config.localVar.CHAMPION) == 1 then
            champions.reward(member, mob)
            bounty.progress(member, 'champions', 1)
            bounty.progress(member, 'treasures', 1)
            return
        end

        local generator = state.generator(member, 'loot', kills)
        local chance    = config.loot.chance * (affixes.current(member).loot or 1)

        if generator:int(1, 100) <= chance then
            loot.grant(member, mob:getMainLvl(), generator)
            bounty.progress(member, 'treasures', 1)
        end
    end)

    player:removeListener('COTZ_ROGUE_ENGAGE')
    player:addListener('ENGAGE', 'COTZ_ROGUE_ENGAGE', function(playerArg, target)
        if state.onRunJob(playerArg) then
            champions.onEngage(playerArg, target)
        end
    end)

    -- Every few seconds: keep the main job locked and the modifiers current. This is what
    -- notices a job change in the Mog House, entering a battlefield or a change of party size.
    player:removeListener('COTZ_ROGUE_TICK')
    player:addListener('EFFECTS_TICK', 'COTZ_ROGUE_TICK', function(playerArg)
        local job = playerArg:getCharVar(config.var.JOB)

        if state.isActive(playerArg) and playerArg:getMainJob() ~= job then
            playerArg:changeJob(job)
            playerArg:printToPlayer(string.format('Your rogue run is locked to %s. Your main job has been changed back.', xi.jobName[job][2]), channel)
        end

        run.refreshMods(playerArg)
    end)
end

-- Tells the player the affix of the zone, once per zone in.
run.announceAffix = function(player)
    if
        not state.onRunJob(player) or
        player:getLocalVar(config.localVar.AFFIX) ~= 0
    then
        return
    end

    local affix = affixes.current(player)

    player:setLocalVar(config.localVar.AFFIX, 1)
    player:printToPlayer(string.format('Zone affix today: %s (%s).', affix.name, affix.text), channel)
end

-----------------------------------
-- Starting and ending a run
-----------------------------------

-- Starts a run on one of the offered jobs. The caller checks that a run may start.
run.start = function(player, job)
    local seed = rng.hash(state.worldSeed(), player:getID(), 'run', GetSystemTime()) % 0x80000000

    if player:getMainJob() ~= job then
        player:changeJob(job)
    end

    boons.clear(player)
    bargains.clear(player)
    player:setCharVar(config.var.ACTIVE, 1)
    player:setCharVar(config.var.ENTERED, 1)
    player:setCharVar(config.var.JOB, job)
    player:setCharVar(config.var.SEED, seed)
    player:setCharVar(config.var.START_LEVEL, player:getMainLvl())
    player:setCharVar(config.var.RUN_SHARDS, 0)
    player:setCharVar(config.var.KILLS, 0)

    -- Starter trusts, then random ones drawn from every trust that is not a starter.
    -- A trust the character already has is left alone and is not redrawn.
    local generator = state.generator(player, 'trusts', 0)
    local granted   = {}
    local pool      = {}

    for _, spellId in ipairs(config.trustGrant.starters) do
        table.insert(granted, spellId)
    end

    for _, spellId in ipairs(trustPool) do
        if not utils.contains(spellId, config.trustGrant.starters) then
            table.insert(pool, spellId)
        end
    end

    for _ = 1, config.trustGrant.randomCount do
        table.insert(granted, table.remove(pool, generator:int(1, #pool)))
    end

    for _, spellId in ipairs(granted) do
        if not player:hasSpell(spellId) then
            player:addSpell(spellId)
        end
    end

    run.attachListeners(player)
    run.refreshMods(player)

    player:printToPlayer(string.format('Your rogue run begins as %s. Experience bonus: +%d%%.', xi.jobName[job][2], run.expBonus(player)), channel)
    player:printToPlayer('You have a boon draft waiting: use !boon.', channel)
    player:printToPlayer('The run lasts until you fall. Your main job is locked, your support job is not.', channel)
    run.announceAffix(player)
end

-- Ends the run. Called when the character dies.
run.finish = function(player)
    local lost = player:getCharVar(config.var.RUN_SHARDS)

    player:setCharVar(config.var.ACTIVE, 0)
    player:setCharVar(config.var.RUN_SHARDS, 0)
    player:setCharVar(config.var.KILLS, 0)
    player:setCharVar(config.var.LOCKOUT, 1, JstMidnight())
    boons.clear(player)
    bargains.clear(player)
    run.refreshMods(player)

    player:printToPlayer('Your rogue run has ended. You return to normal play.', channel)
    player:printToPlayer(string.format('Unbanked Rogue Shards lost: %d. A new run can start after the daily reset.', lost), channel)
end

-- Takes a price from the banked Rogue Shards. Returns false, with a message, when the
-- character cannot pay.
run.spend = function(player, price)
    local balance = player:getCharVar(config.var.SHARDS)

    if balance < price then
        player:printToPlayer(string.format('That costs %d banked Rogue Shards. You have %d.', price, balance), channel)
        return false
    end

    player:setCharVar(config.var.SHARDS, balance - price)

    return true
end

-- Gives the character its free starter kit. Once per character.
run.claimKit = function(player)
    if player:getCharVar(config.var.KIT_CLAIMED) ~= 0 then
        return
    end

    local kit = config.kits[rng.new(rng.hash(config.serverSalt, 'kit', player:getID())):int(1, #config.kits)]

    if player:getFreeSlotsCount() < #kit.items then
        player:printToPlayer(string.format('The starter kit needs %d free inventory slots.', #kit.items), channel)
        return
    end

    for _, item in ipairs(kit.items) do
        player:addItem(item[1], item[2])
    end

    player:setCharVar(config.var.KIT_CLAIMED, 1)
    player:printToPlayer(string.format('You receive the %s starter kit.', kit.name), channel)
end

-- Moves the run's shards to the permanent balance.
run.bank = function(player)
    local amount = player:getCharVar(config.var.RUN_SHARDS)

    player:setCharVar(config.var.RUN_SHARDS, 0)
    player:setCharVar(config.var.SHARDS, player:getCharVar(config.var.SHARDS) + amount)
    player:printToPlayer(string.format('Banked %d Rogue Shards. Balance: %d.', amount, player:getCharVar(config.var.SHARDS)), channel)
end

return run
