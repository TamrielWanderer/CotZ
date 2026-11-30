-----------------------------------
-- CotZ Rogue: run state, job offers, experience bonus and Rogue Shards
-----------------------------------
local config    = require('modules/cotz_rogue/lua/core/config')
local rng       = require('modules/cotz_rogue/lua/core/rng')
local bond      = require('modules/cotz_rogue/lua/trust/bond')
local trustPool = require('modules/cotz_rogue/lua/data/trust_pool')
-----------------------------------
local run = {}

local channel = xi.msg.channel.SYSTEM_3

-- The world seed is a function of the JST day, so every map process agrees on it
-- without storing anything. It changes at JST midnight.
run.worldSeed = function()
    return rng.hash(config.serverSalt, 'world', JstMidnight())
end

run.isActive = function(player)
    return player:getCharVar(config.var.ACTIVE) == 1
end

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
run.todaysOffer = function(player)
    return run.jobOffer(player, rng.hash(run.worldSeed(), player:getID(), 'offer'))
end

-----------------------------------
-- Experience bonus
-----------------------------------

-- Bonus percent for a run job at this level.
-- startLevel: level of the job when the run started. highestLevel: the character's highest job.
run.bonusFor = function(level, startLevel, highestLevel)
    local settings = config.expBonus
    local steps    = math.floor(math.max(level - startLevel, 0) / settings.streakLevels)
    local streak   = math.min(steps * settings.streakPerStep, settings.streakMax)
    local catchUp  = math.floor(settings.catchUpMax * math.max(highestLevel - level, 0) / (config.jobOffer.maxLevel - 1))

    return settings.base + streak + catchUp
end

-- The bonus this player should have right now. Zero unless a run is active on the run job.
run.expBonus = function(player)
    if
        not run.isActive(player) or
        player:getMainJob() ~= player:getCharVar(config.var.JOB)
    then
        return 0
    end

    local highestLevel = 0
    for job = xi.job.WAR, xi.job.RUN do
        highestLevel = math.max(highestLevel, player:getJobLevel(job))
    end

    return run.bonusFor(player:getMainLvl(), player:getCharVar(config.var.START_LEVEL), highestLevel)
end

-- Brings the player's experience and capacity point modifiers in line with run.expBonus.
-- Modifiers do not survive zoning, and neither does the local variable that tracks them.
run.refreshBonus = function(player)
    local applied = player:getLocalVar(config.localVar.BONUS)
    local target  = run.expBonus(player)

    if applied == target then
        return
    end

    player:delMod(xi.mod.EXP_BONUS, applied)
    player:delMod(xi.mod.CAPACITY_BONUS, applied)
    player:addMod(xi.mod.EXP_BONUS, target)
    player:addMod(xi.mod.CAPACITY_BONUS, target)
    player:setLocalVar(config.localVar.BONUS, target)
end

-----------------------------------
-- Experience listener: Rogue Shards and trust bond experience
-----------------------------------

-- Listeners belong to the character object, which is rebuilt on every zone, so this
-- is called on each zone in and when a first run starts.
run.attachListener = function(player)
    player:removeListener('COTZ_ROGUE_EXP')
    player:addListener('EXPERIENCE_POINTS', 'COTZ_ROGUE_EXP', function(playerArg, mob, exp)
        if exp <= 0 then
            return
        end

        if run.expBonus(playerArg) > 0 then
            local shards = math.max(math.floor(exp / config.shards.expPerShard), 1)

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
end

-----------------------------------
-- Starting and ending a run
-----------------------------------

-- Starts a run on one of the offered jobs. The caller checks that a run may start.
run.start = function(player, job)
    local seed      = rng.hash(run.worldSeed(), player:getID(), 'run', GetSystemTime()) % 0x80000000
    local generator = rng.new(rng.hash(seed, 'trusts'))

    if player:getMainJob() ~= job then
        player:changeJob(job)
    end

    player:setCharVar(config.var.ACTIVE, 1)
    player:setCharVar(config.var.ENTERED, 1)
    player:setCharVar(config.var.JOB, job)
    player:setCharVar(config.var.SEED, seed)
    player:setCharVar(config.var.START_LEVEL, player:getMainLvl())
    player:setCharVar(config.var.RUN_SHARDS, 0)

    -- Starter trusts, then random ones drawn from every trust that is not a starter.
    -- A trust the character already has is left alone and is not redrawn.
    local granted = {}
    local pool    = {}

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

    run.attachListener(player)
    run.refreshBonus(player)

    player:printToPlayer(string.format('Your rogue run begins as %s. Experience bonus: +%d%%.', xi.jobName[job][2], run.expBonus(player)), channel)
    player:printToPlayer('The run lasts until you fall. Your main job is locked, your support job is not.', channel)
end

-- Ends the run. Called when the character dies.
run.finish = function(player)
    local lost = player:getCharVar(config.var.RUN_SHARDS)

    player:setCharVar(config.var.ACTIVE, 0)
    player:setCharVar(config.var.RUN_SHARDS, 0)
    player:setCharVar(config.var.LOCKOUT, 1, JstMidnight())
    run.refreshBonus(player)

    player:printToPlayer('Your rogue run has ended. You return to normal play.', channel)
    player:printToPlayer(string.format('Unbanked Rogue Shards lost: %d. A new run can start after the daily reset.', lost), channel)
end

-- Moves the run's shards to the permanent balance.
run.bank = function(player)
    local amount = player:getCharVar(config.var.RUN_SHARDS)

    player:setCharVar(config.var.RUN_SHARDS, 0)
    player:setCharVar(config.var.SHARDS, player:getCharVar(config.var.SHARDS) + amount)
    player:printToPlayer(string.format('Banked %d Rogue Shards. Balance: %d.', amount, player:getCharVar(config.var.SHARDS)), channel)
end

return run
