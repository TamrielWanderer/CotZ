-----------------------------------
-- CotZ Rogue: trust bonds
--
-- Each trust has its own permanent bond experience. The bond level adds modifiers
-- to the trust when it is called, chosen by the trust's role.
-----------------------------------
local config = require('modules/cotz_rogue/lua/core/config')
-----------------------------------
local bond = {}

-- Total bond experience needed to reach a level.
bond.expForLevel = function(level)
    return config.bond.expPerLevel * (level - 1) ^ 2
end

bond.levelFromExp = function(exp)
    local level = math.floor(math.sqrt(exp / config.bond.expPerLevel)) + 1

    return math.min(level, config.bond.maxLevel)
end

bond.getLevel = function(player, trustId)
    return bond.levelFromExp(player:getCharVar(string.format('%s%d', config.var.BOND, trustId)))
end

-- The modifiers a bond level gives a trust of this job, as { [xi.mod.*] = amount }.
bond.modsFor = function(job, level)
    local role = config.bond.roleByJob[job] or 'melee'
    local mods = {}

    for mod, perLevel in pairs(config.bond.modsByRole[role]) do
        mods[mod] = math.floor(perLevel * level)
    end

    return mods
end

-- Adds the bond modifiers to a trust that has just been called. Applied once per trust.
bond.apply = function(player, trust)
    if trust:getLocalVar(config.localVar.BOND) ~= 0 then
        return
    end

    local level = bond.getLevel(player, trust:getTrustID())

    for mod, amount in pairs(bond.modsFor(trust:getMainJob(), level)) do
        trust:addMod(mod, amount)
    end

    trust:setLocalVar(config.localVar.BOND, level)
    trust:updateHealth()
    trust:setHP(trust:getMaxHP())
    trust:setMP(trust:getMaxMP())

    player:printToPlayer(string.format('%s: bond level %d.', trust:getPacketName(), level), xi.msg.channel.SYSTEM_3)
end

-- Gives bond experience to a trust and tells the player when its level goes up.
bond.addExp = function(player, trust, exp)
    local varName  = string.format('%s%d', config.var.BOND, trust:getTrustID())
    local oldExp   = player:getCharVar(varName)
    local newExp   = math.min(oldExp + exp, bond.expForLevel(config.bond.maxLevel))
    local newLevel = bond.levelFromExp(newExp)

    if newExp == oldExp then
        return
    end

    player:setCharVar(varName, newExp)

    if newLevel > bond.levelFromExp(oldExp) then
        player:printToPlayer(string.format('Your bond with %s is now level %d. The bonus applies the next time you call them.', trust:getPacketName(), newLevel), xi.msg.channel.SYSTEM_3)
    end
end

return bond
