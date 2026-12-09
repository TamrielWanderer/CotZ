-----------------------------------
-- CotZ Rogue: boon drafts
--
-- A draft offers a few boons and the player keeps one. Boons last until the run ends.
-----------------------------------
local config = require('modules/cotz_rogue/lua/core/config')
local state  = require('modules/cotz_rogue/lua/core/state')
local menu   = require('modules/cotz_rogue/lua/npc/menu')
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
boons.pick = function(generator, count)
    local indexes = {}
    for index = 1, #config.boons do
        indexes[index] = index
    end

    local picked = {}
    while #picked < count and #indexes > 0 do
        table.insert(picked, table.remove(indexes, generator:int(1, #indexes)))
    end

    return picked
end

-- True when the player owns the draft reroll and has not used it on the next draft.
boons.canReroll = function(player)
    return player:getCharVar(config.var.DRAFT_REROLL) == 1 and
        player:getCharVar(config.var.DRAFT_REROLLED) ~= player:getCharVar(config.var.DRAFTS_TAKEN) + 1
end

-- The boons of the player's next draft. The same until that draft is taken or rerolled.
boons.choices = function(player)
    local draft    = player:getCharVar(config.var.DRAFTS_TAKEN)
    local rerolled = player:getCharVar(config.var.DRAFT_REROLLED) == draft + 1 and 1 or 0
    local count    = config.drafts.choices + player:getCharVar(config.var.DRAFT_CHOICES)

    return boons.pick(state.generator(player, 'draft', string.format('%d:%d', draft, rerolled)), count)
end

-- How many times stronger a boon is for this player: more than once if it is transcended.
boons.factor = function(player, index)
    if player:getCharVar(string.format('%s%d', config.var.TRANSCENDED, index)) == 1 then
        return config.transcendFactor
    end

    return 1
end

-- Every modifier the player's boons give, as { [xi.mod.*] = amount }, and their extra experience percent.
boons.totals = function(player)
    local mods = {}
    local exp  = 0

    for index, boon in ipairs(config.boons) do
        local strength = player:getCharVar(string.format('%s%d', config.var.BOON, index)) * boons.factor(player, index)

        if strength > 0 then
            exp = exp + (boon.exp or 0) * strength

            for mod, amount in pairs(boon.mods) do
                mods[mod] = (mods[mod] or 0) + amount * strength
            end
        end
    end

    return mods, exp
end

-- Removes every boon, transcendence and draft. Called when a run starts and when it ends.
boons.clear = function(player)
    for index = 1, #config.boons do
        player:setCharVar(string.format('%s%d', config.var.BOON, index), 0)
        player:setCharVar(string.format('%s%d', config.var.TRANSCENDED, index), 0)
    end

    player:setCharVar(config.var.DRAFTS_TAKEN, 0)
    player:setCharVar(config.var.DRAFTS_BONUS, 0)
    player:setCharVar(config.var.DRAFT_REROLLED, 0)
end

-- Opens the draft menu. onTaken runs after a boon is taken, so the caller can refresh modifiers.
boons.showDraft = function(player, onTaken)
    local available = boons.available(player)

    if available == 0 then
        player:printToPlayer('You have no boon draft waiting.', channel)
        return
    end

    local entries = {}

    for _, index in ipairs(boons.choices(player)) do
        local boon = config.boons[index]

        table.insert(entries,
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

    if boons.canReroll(player) then
        table.insert(entries,
        {
            'Reroll',
            function(playerArg)
                if boons.available(playerArg) == 0 or not boons.canReroll(playerArg) then
                    return
                end

                playerArg:setCharVar(config.var.DRAFT_REROLLED, playerArg:getCharVar(config.var.DRAFTS_TAKEN) + 1)
                boons.showDraft(playerArg, onTaken)
            end,
        })
    end

    menu.show(player, string.format('Choose a boon (%d left)', available), entries)
end

return boons
