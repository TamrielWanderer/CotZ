-----------------------------------
-- CotZ Rogue: run state shared by every part of the module
-----------------------------------
local config = require('modules/cotz_rogue/lua/core/config')
local rng    = require('modules/cotz_rogue/lua/core/rng')
-----------------------------------
local state = {}

-- The world seed is a function of the JST day, so every map process agrees on it
-- without storing anything. It changes at JST midnight.
state.worldSeed = function()
    return rng.hash(config.serverSalt, 'world', JstMidnight())
end

state.isActive = function(player)
    return player:getCharVar(config.var.ACTIVE) == 1
end

-- True while a run is active and the character is on the run job. Every run benefit needs this.
state.onRunJob = function(player)
    return state.isActive(player) and player:getMainJob() == player:getCharVar(config.var.JOB)
end

-- Levels the run job has gained since the run started.
state.levelsGained = function(player)
    return math.max(player:getMainLvl() - player:getCharVar(config.var.START_LEVEL), 0)
end

-- A generator for one roll of the run. Each system passes its own name and a counter,
-- so the rolls of one system do not shift when another is changed.
state.generator = function(player, system, counter)
    return rng.new(rng.hash(player:getCharVar(config.var.SEED), system, counter))
end

return state
