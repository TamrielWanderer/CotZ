-----------------------------------
-- func: boon
-- desc: Opens the player's waiting boon draft, or lists the boons of the run.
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

    if not run.isActive(player) then
        player:printToPlayer('Boons belong to a rogue run. Talk to a Run Moogle to start one.', channel)
        return
    end

    for index, boon in ipairs(config.boons) do
        local taken = player:getCharVar(string.format('%s%d', config.var.BOON, index))

        if taken > 0 then
            player:printToPlayer(string.format('%s x%d: %s', boon.name, taken, boon.text), channel)
        end
    end

    boons.showDraft(player, run.refreshMods)
end

xi.module.registerCommand('boon', commandObj)
