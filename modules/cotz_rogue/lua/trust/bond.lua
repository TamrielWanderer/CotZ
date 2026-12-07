-----------------------------------
-- CotZ Rogue: trust bonds
--
-- Each trust has its own permanent bond experience. The bond level adds modifiers to the
-- trust when it is called, chosen by the trust's role. Bond levels also earn points for the
-- enhancement tree and open the ascension rites, both bought at a Run Moogle.
-----------------------------------
local config = require('modules/cotz_rogue/lua/core/config')
-----------------------------------
local bond = {}

local channel = xi.msg.channel.SYSTEM_3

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

bond.roleFor = function(job)
    return config.bond.roleByJob[job] or 'melee'
end

-- Ascension tier of a trust: 1, plus one for each rite performed.
bond.getTier = function(player, trustId)
    return 1 + player:getCharVar(string.format('%s%d', config.var.TIER, trustId))
end

-- The next rite a trust can receive at this bond level and tier, or nil.
bond.nextRite = function(level, tier)
    local rite = config.bond.tiers[tier]

    if rite and level >= rite.level then
        return rite
    end

    return nil
end

-- Bond points earned at a bond level.
bond.pointsFor = function(level)
    return math.floor(level / config.bond.pointLevels)
end

-- Bond points spent, from the bit mask of the nodes bought.
bond.pointsSpent = function(role, mask)
    local spent = 0

    for index, node in ipairs(config.bond.tree[role]) do
        if bit.band(mask, bit.lshift(1, index - 1)) ~= 0 then
            spent = spent + node.cost
        end
    end

    return spent
end

-- Every modifier a called trust gets, as { [xi.mod.*] = amount }.
-- tier: ascension tier. mask: tree nodes bought. stance: index into config.bond.stances, from 1.
bond.modsFor = function(job, level, tier, mask, stance)
    local role = bond.roleFor(job)
    local mods = {}

    for mod, perLevel in pairs(config.bond.modsByRole[role]) do
        mods[mod] = math.floor(perLevel * level)
    end

    local extras = { config.bond.stances[stance].mods }

    for index = 1, tier - 1 do
        table.insert(extras, config.bond.tiers[index].mods)
    end

    for index, node in ipairs(config.bond.tree[role]) do
        if bit.band(mask, bit.lshift(1, index - 1)) ~= 0 then
            table.insert(extras, node.mods)
        end
    end

    for _, extra in ipairs(extras) do
        for mod, amount in pairs(extra) do
            mods[mod] = (mods[mod] or 0) + amount
        end
    end

    return mods
end

-- Adds the bond modifiers to a trust that has just been called. Applied once per trust.
-- extraMods: more modifiers to add at the same time, used for solo scaling.
bond.apply = function(player, trust, extraMods)
    if trust:getLocalVar(config.localVar.BOND) ~= 0 then
        return
    end

    local trustId = trust:getTrustID()
    local level   = bond.getLevel(player, trustId)
    local tier    = bond.getTier(player, trustId)
    local mask    = player:getCharVar(string.format('%s%d', config.var.TREE, trustId))
    local stance  = player:getCharVar(string.format('%s%d', config.var.STANCE, trustId)) + 1

    for mod, amount in pairs(bond.modsFor(trust:getMainJob(), level, tier, mask, stance)) do
        trust:addMod(mod, amount)
    end

    for mod, amount in pairs(extraMods) do
        trust:addMod(mod, amount)
    end

    if tier > 1 then
        trust:renameEntity(string.format('%s %s', trust:getPacketName(), config.bond.tiers[tier - 1].suffix))
    end

    trust:setLocalVar(config.localVar.BOND, level)
    trust:updateHealth()
    trust:setHP(trust:getMaxHP())
    trust:setMP(trust:getMaxMP())

    player:printToPlayer(string.format('%s: bond level %d, %s stance.', trust:getPacketName(), level, config.bond.stances[stance].name), channel)
end

-- Gives bond experience to a trust and tells the player when its level goes up.
bond.addExp = function(player, trust, exp)
    local trustId  = trust:getTrustID()
    local varName  = string.format('%s%d', config.var.BOND, trustId)
    local oldExp   = player:getCharVar(varName)
    local newExp   = math.min(oldExp + exp, bond.expForLevel(config.bond.maxLevel))
    local oldLevel = bond.levelFromExp(oldExp)
    local newLevel = bond.levelFromExp(newExp)

    if newExp == oldExp then
        return
    end

    player:setCharVar(varName, newExp)

    if newLevel == oldLevel then
        return
    end

    player:printToPlayer(string.format('Your bond with %s is now level %d. The bonus applies the next time you call them.', trust:getPacketName(), newLevel), channel)

    if bond.pointsFor(newLevel) > bond.pointsFor(oldLevel) then
        player:printToPlayer('They earned a bond point. Spend it at a Run Moogle.', channel)
    end

    local tier = bond.getTier(player, trustId)

    if bond.nextRite(newLevel, tier) and not bond.nextRite(oldLevel, tier) then
        player:printToPlayer('They are ready for an ascension rite at a Run Moogle.', channel)
    end
end

return bond
