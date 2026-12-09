-----------------------------------
-- CotZ Rogue: daily bounty
--
-- One bounty per day, drawn from the world seed and the same for every character.
-- Progress counts during a run, on the run job, and resets at JST midnight.
-----------------------------------
local config = require('modules/cotz_rogue/lua/core/config')
local rng    = require('modules/cotz_rogue/lua/core/rng')
local state  = require('modules/cotz_rogue/lua/core/state')
-----------------------------------
local bounty = {}

local channel = xi.msg.channel.SYSTEM_3

-- The bounty for a world seed, as { kind, text, target, reward }.
bounty.pick = function(worldSeed)
    local generator = rng.new(rng.hash(worldSeed, 'bounty'))
    local entry     = config.bounties[generator:int(1, #config.bounties)]
    local target    = generator:int(entry.min, entry.max)

    return
    {
        kind   = entry.kind,
        text   = string.format(entry.text, target),
        target = target,
        reward = entry.reward,
    }
end

bounty.today = function()
    return bounty.pick(state.worldSeed())
end

-- Counts progress of one kind toward today's bounty.
bounty.progress = function(player, kind, amount)
    local today = bounty.today()

    if today.kind ~= kind or player:getCharVar(config.var.BOUNTY_CLAIMED) ~= 0 then
        return
    end

    local before = player:getCharVar(config.var.BOUNTY_PROGRESS)
    local after  = math.min(before + amount, today.target)

    player:setCharVar(config.var.BOUNTY_PROGRESS, after, JstMidnight())

    if after == today.target and before < today.target then
        player:printToPlayer(string.format('Bounty complete: %s. Claim %d Rogue Shards at a Run Moogle.', today.text, today.reward), channel)
    end
end

-- Pays today's bounty into the banked balance, once.
bounty.claim = function(player)
    local today = bounty.today()

    if
        player:getCharVar(config.var.BOUNTY_CLAIMED) ~= 0 or
        player:getCharVar(config.var.BOUNTY_PROGRESS) < today.target
    then
        return
    end

    player:setCharVar(config.var.BOUNTY_CLAIMED, 1, JstMidnight())
    player:setCharVar(config.var.SHARDS, player:getCharVar(config.var.SHARDS) + today.reward)
    player:printToPlayer(string.format('Bounty paid: %d Rogue Shards. Balance: %d.', today.reward, player:getCharVar(config.var.SHARDS)), channel)
end

return bounty
