-----------------------------------
-- CotZ Rogue: zone affixes
--
-- Every zone has one affix per day, from the world seed. It changes at JST midnight.
-----------------------------------
local config = require('modules/cotz_rogue/lua/core/config')
local rng    = require('modules/cotz_rogue/lua/core/rng')
local state  = require('modules/cotz_rogue/lua/core/state')
-----------------------------------
local affixes = {}

-- The affix of a zone for a world seed.
affixes.pick = function(worldSeed, zoneId)
    return config.affixes[rng.hash(worldSeed, 'affix', zoneId) % #config.affixes + 1]
end

-- Today's affix for the zone the player is in.
affixes.current = function(player)
    return affixes.pick(state.worldSeed(), player:getZoneID())
end

return affixes
