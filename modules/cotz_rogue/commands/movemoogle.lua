-----------------------------------
-- func: movemoogle
-- desc: Moves the Run Moogle of the current zone to where the GM stands, and keeps it there.
-----------------------------------
require('modules/module_utils')
local registry = require('modules/cotz_rogue/lua/npc/moogle_registry')
-----------------------------------
---@type TCommand
local commandObj = {}

commandObj.cmdprops =
{
    permission = 1,
    parameters = '',
}

commandObj.onTrigger = function(player)
    local channel = xi.msg.channel.SYSTEM_3
    local zoneId  = player:getZoneID()
    local npc     = registry.npcs[zoneId]

    if not npc then
        player:printToPlayer('There is no Run Moogle in this zone.', channel)
        return
    end

    local x        = player:getXPos()
    local y        = player:getYPos()
    local z        = player:getZPos()
    local rotation = player:getRotPos()

    SetServerVariable(registry.varName(zoneId, 'X'), math.floor(x * 1000 + 0.5))
    SetServerVariable(registry.varName(zoneId, 'Y'), math.floor(y * 1000 + 0.5))
    SetServerVariable(registry.varName(zoneId, 'Z'), math.floor(z * 1000 + 0.5))
    SetServerVariable(registry.varName(zoneId, 'Rot'), rotation)
    SetServerVariable(registry.varName(zoneId, 'Set'), 1)

    npc:setPos(x, y, z, rotation)

    player:printToPlayer(string.format('Run Moogle moved to X %.3f  Y %.3f  Z %.3f  Rot %d. The position is saved.', x, y, z, rotation), channel)
    player:printToPlayer('If it has not moved on your screen, zone out and back in.', channel)
end

xi.module.registerCommand('movemoogle', commandObj)
