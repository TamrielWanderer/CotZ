-----------------------------------
-- CotZ Rogue: boon drafts
--
-- A draft offers a few boons and the player keeps one. Boons last until the run ends.
-----------------------------------
local config = require('modules/cotz_rogue/lua/core/config')
local state  = require('modules/cotz_rogue/lua/core/state')
-----------------------------------
local boons = {}

local channel = xi.msg.channel.SYSTEM_3

-- Drafts earned from the levels gained in a run. One comes with the start of the run.
boons.draftsForLevels = function(levelsGained)
    return 1 + math.floor(levelsGained / config.drafts.levelsPer)
end

-- Drafts the player can still take.
boons.available = function(player)
    if not state.onRunJob(player) then
        return 0
    end

    local earned = boons.draftsForLevels(state.levelsGained(player)) + player:getCharVar(config.var.DRAFTS_BONUS)

    return math.max(earned - player:getCharVar(config.var.DRAFTS_TAKEN), 0)
end

-- Picks different boon indexes with a generator.
boons.pick = function(generator)
    local indexes = {}
    for index = 1, #config.boons do
        indexes[index] = index
    end

    local picked = {}
    while #picked < config.drafts.choices and #indexes > 0 do
        table.insert(picked, table.remove(indexes, generator:int(1, #indexes)))
    end

    return picked
end

-- The boons of the player's next draft. The same until that draft is taken.
boons.choices = function(player)
    return boons.pick(state.generator(player, 'draft', player:getCharVar(config.var.DRAFTS_TAKEN)))
end

-- Every modifier the player's boons give, as { [xi.mod.*] = amount }, and their extra experience percent.
boons.totals = function(player)
    local mods = {}
    local exp  = 0

    for index, boon in ipairs(config.boons) do
        local taken = player:getCharVar(string.format('%s%d', config.var.BOON, index))

        if taken > 0 then
            exp = exp + (boon.exp or 0) * taken

            for mod, amount in pairs(boon.mods) do
                mods[mod] = (mods[mod] or 0) + amount * taken
            end
        end
    end

    return mods, exp
end

-- Removes every boon and draft. Called when a run starts and when it ends.
boons.clear = function(player)
    for index = 1, #config.boons do
        player:setCharVar(string.format('%s%d', config.var.BOON, index), 0)
    end

    player:setCharVar(config.var.DRAFTS_TAKEN, 0)
    player:setCharVar(config.var.DRAFTS_BONUS, 0)
end

-- Opens the draft menu. onTaken runs after a boon is taken, so the caller can refresh modifiers.
-- The title and options together have to fit in one 150 byte chat packet.
boons.showDraft = function(player, onTaken)
    local available = boons.available(player)

    if available == 0 then
        player:printToPlayer('You have no boon draft waiting.', channel)
        return
    end

    local options = {}

    for _, index in ipairs(boons.choices(player)) do
        local boon = config.boons[index]

        table.insert(options,
        {
            string.format('%s: %s', boon.name, boon.text),
            function(playerArg)
                -- The menu can stay open across a death, so check again.
                if boons.available(playerArg) == 0 then
                    return
                end

                local varName = string.format('%s%d', config.var.BOON, index)

                playerArg:setCharVar(varName, playerArg:getCharVar(varName) + 1)
                playerArg:setCharVar(config.var.DRAFTS_TAKEN, playerArg:getCharVar(config.var.DRAFTS_TAKEN) + 1)
                playerArg:printToPlayer(string.format('Boon gained: %s (%s).', boon.name, boon.text), channel)
                onTaken(playerArg)
            end,
        })
    end

    table.insert(options,
    {
        'Later',
        function(playerArg)
        end,
    })

    player:customMenu({
        title   = string.format('Choose a boon (%d left)', available),
        options = options,
    })
end

return boons
