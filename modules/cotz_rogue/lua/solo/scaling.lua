-----------------------------------
-- CotZ Rogue: solo scaling
--
-- Content built for more players than the party holds is eased for characters that have
-- entered rogue mode: they and their trusts take less damage and deal more.
-----------------------------------
local config = require('modules/cotz_rogue/lua/core/config')
-----------------------------------
local scaling = {}

-- Damage reduction and attack bonus, in percent, for a party of `present` in content built for `expected`.
scaling.factorFor = function(expected, present)
    if present < 1 or expected <= present then
        return 0, 0
    end

    local root = math.sqrt(expected / present)

    return math.min(math.floor((1 - 1 / root) * 100), config.solo.maxDamageCut),
        math.min(math.floor((root - 1) * 100), config.solo.maxAttackBoost)
end

-- The party size the player's current content expects, or 0 when it is not scaled.
scaling.expected = function(player)
    local battlefield = player:getBattlefield()

    if battlefield then
        return battlefield:getMaxParticipants()
    end

    return config.solo.expectedByZone[player:getZoneID()] or 0
end

-- The scaling modifiers for the player right now, as { [xi.mod.*] = amount }.
scaling.mods = function(player)
    if player:getCharVar(config.var.ENTERED) ~= 1 then
        return {}
    end

    local damageCut, attackBoost = scaling.factorFor(scaling.expected(player), #player:getPartyWithTrusts())

    if damageCut == 0 and attackBoost == 0 then
        return {}
    end

    -- xi.mod.DMG is in hundredths of a percent.
    return
    {
        [xi.mod.DMG]   = -damageCut * 100,
        [xi.mod.ATTP]  = attackBoost,
        [xi.mod.RATTP] = attackBoost,
        [xi.mod.MATT]  = attackBoost,
    }
end

return scaling
