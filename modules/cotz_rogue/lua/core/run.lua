-----------------------------------
-- CotZ Rogue: run state and job offers
-----------------------------------
local config = require('modules/cotz_rogue/lua/core/config')
local rng    = require('modules/cotz_rogue/lua/core/rng')
-----------------------------------
local run = {}

-- The world seed is a function of the JST day, so every map process agrees on it
-- without storing anything. It changes at JST midnight.
run.worldSeed = function()
    return rng.hash(config.serverSalt, 'world', JstMidnight())
end

run.isActive = function(player)
    return player:getCharVar(config.var.ACTIVE) == 1
end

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

return run
