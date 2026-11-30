-----------------------------------
-- func: run
-- desc: Shows the player's CotZ Rogue status.
-----------------------------------
require('modules/module_utils')
local config = require('modules/cotz_rogue/lua/core/config')
local run    = require('modules/cotz_rogue/lua/core/run')
local boons  = require('modules/cotz_rogue/lua/random/boons')
-----------------------------------
---@type TCommand
local commandObj = {}

commandObj.cmdprops =
{
    permission = 0,
    parameters = '',
}

commandObj.onTrigger = function(player)
    local channel = xi.msg.channel.SYSTEM_3
    local shards  = player:getCharVar(config.var.SHARDS)

    player:printToPlayer(string.format('World seed today: %08X', run.worldSeed()), channel)

    if not run.isActive(player) then
        player:printToPlayer('Rogue status: inactive.', channel)
        player:printToPlayer(string.format('Rogue Shards: %d', shards), channel)

        if player:getCharVar(config.var.LOCKOUT) ~= 0 then
            player:printToPlayer('Your last run ended today. A new run can start after the daily reset.', channel)
        end

        return
    end

    local job        = player:getCharVar(config.var.JOB)
    local startLevel = player:getCharVar(config.var.START_LEVEL)

    player:printToPlayer(string.format('Rogue status: active on %s, run seed %08X.', xi.jobName[job][2], player:getCharVar(config.var.SEED)), channel)
    player:printToPlayer(string.format('Levels gained this run: %d. Experience bonus: +%d%%.', player:getJobLevel(job) - startLevel, run.expBonus(player)), channel)
    player:printToPlayer(string.format('Rogue Shards: %d banked, %d unbanked', shards, player:getCharVar(config.var.RUN_SHARDS)), channel)
    player:printToPlayer(string.format('Boon drafts waiting: %d (!boon). Trust bonds: !bond.', boons.available(player)), channel)
end

xi.module.registerCommand('run', commandObj)
