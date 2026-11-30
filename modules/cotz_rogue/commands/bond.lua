-----------------------------------
-- func: bond
-- desc: Shows the bond level of each of the player's trusts that is out.
-----------------------------------
require('modules/module_utils')
local config = require('modules/cotz_rogue/lua/core/config')
local bond   = require('modules/cotz_rogue/lua/trust/bond')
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
    local shown   = 0

    if player:getCharVar(config.var.ENTERED) ~= 1 then
        player:printToPlayer('Trust bonds begin with your first rogue run.', channel)
        return
    end

    for _, member in pairs(player:getPartyWithTrusts()) do
        local master = member:getObjType() == xi.objType.TRUST and member:getMaster()

        if master and master:getID() == player:getID() then
            local exp   = player:getCharVar(string.format('%s%d', config.var.BOND, member:getTrustID()))
            local level = bond.levelFromExp(exp)

            shown = shown + 1

            if level >= config.bond.maxLevel then
                player:printToPlayer(string.format('%s: bond level %d (maximum), tier %d.', member:getPacketName(), level, bond.tierFor(level)), channel)
            else
                player:printToPlayer(string.format('%s: bond level %d, tier %d, %d experience to the next level.', member:getPacketName(), level, bond.tierFor(level), bond.expForLevel(level + 1) - exp), channel)
            end
        end
    end

    if shown == 0 then
        player:printToPlayer('Call a trust to see its bond.', channel)
    end
end

xi.module.registerCommand('bond', commandObj)
