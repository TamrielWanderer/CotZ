-----------------------------------
-- CotZ Rogue: bargains
--
-- A bargain is a penalty the player accepts for the rest of the run, in exchange for more
-- experience or more Rogue Shards.
-----------------------------------
local config = require('modules/cotz_rogue/lua/core/config')
-----------------------------------
local bargains = {}

bargains.has = function(player, index)
    return player:getCharVar(string.format('%s%d', config.var.BARGAIN, index)) == 1
end

-- What the player's bargains add up to: modifiers as { [xi.mod.*] = amount }, extra
-- experience percent and the Rogue Shard multiplier.
bargains.totals = function(player)
    local mods   = {}
    local exp    = 0
    local shards = 1

    for index, bargain in ipairs(config.bargains) do
        if bargains.has(player, index) then
            exp    = exp + (bargain.exp or 0)
            shards = shards * (bargain.shards or 1)

            for mod, amount in pairs(bargain.mods) do
                mods[mod] = (mods[mod] or 0) + amount
            end
        end
    end

    return mods, exp, shards
end

-- Removes every bargain. Called when a run starts and when it ends.
bargains.clear = function(player)
    for index = 1, #config.bargains do
        player:setCharVar(string.format('%s%d', config.var.BARGAIN, index), 0)
    end
end

return bargains
