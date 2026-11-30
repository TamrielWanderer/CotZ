-----------------------------------
-- CotZ Rogue: randomized loot
--
-- A kill can give the rogue character a piece of equipment with random augments.
-- It goes straight to the inventory, not to the party's treasure pool.
-----------------------------------
local config   = require('modules/cotz_rogue/lua/core/config')
local lootPool = require('modules/cotz_rogue/lua/data/loot_pool')
-----------------------------------
local loot = {}

local channel = xi.msg.channel.SYSTEM_3

-- Level band of the loot pool: 1 for levels 1 to 10, up to 10 for levels 91 and above.
loot.bandFor = function(level)
    return math.min(math.max(math.ceil(level / 10), 1), #lootPool)
end

-- Random augments for an item of this level, as a list of { id = augment id, value = raw value }.
loot.rollAugments = function(level, generator)
    local candidates = {}
    for index = 1, #config.loot.augments do
        candidates[index] = index
    end

    local augments = {}
    for _ = 1, generator:int(1, config.loot.maxAugments) do
        local augment  = config.loot.augments[table.remove(candidates, generator:int(1, #candidates))]
        local maxValue = math.min(math.floor(level * augment.perLevel), 31)

        table.insert(augments, { id = augment.id, value = generator:int(0, maxValue) })
    end

    return augments
end

-- Gives the player one augmented item for a monster of this level.
loot.grant = function(player, level, generator)
    if player:getFreeSlotsCount() == 0 then
        player:printToPlayer('A rogue treasure was lost: your inventory is full.', channel)
        return
    end

    -- Prefer something the run job can wear. Give up after a few tries and keep the last pick.
    local items  = lootPool[loot.bandFor(level)]
    local itemId = items[generator:int(1, #items)]

    for _ = 1, 10 do
        if player:canEquipItem(itemId, false) then
            break
        end

        itemId = items[generator:int(1, #items)]
    end

    player:addItem({
        id     = itemId,
        exdata =
        {
            augmentKind    = xi.augment.kind.HAS_AUGMENTS,
            augmentSubKind = xi.augment.subKind.STANDARD,
            augments       = loot.rollAugments(level, generator),
        },
    })

    player:printToPlayer('You find a rogue treasure!', channel)
end

return loot
