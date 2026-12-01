-----------------------------------
-- CotZ Rogue: the Run Moogle of each zone
--
-- Shared by the module that creates the moogles and the command that moves them.
-----------------------------------
local registry =
{
    -- Run Moogle entities, by zone id.
    npcs = {},
}

-- Server variable that holds one part of a moved moogle's position: 'Set', 'X', 'Y', 'Z' or 'Rot'.
-- Coordinates are stored in thousandths of a yalm.
registry.varName = function(zoneId, part)
    return string.format('[RL]Moogle%d%s', zoneId, part)
end

return registry
