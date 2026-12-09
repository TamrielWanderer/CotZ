-----------------------------------
-- CotZ Rogue: champions
--
-- A monster the rogue character engages at full HP can turn into a champion: tougher,
-- and worth Rogue Shards, a boon draft, a treasure and sometimes a new trust.
-----------------------------------
local config    = require('modules/cotz_rogue/lua/core/config')
local state     = require('modules/cotz_rogue/lua/core/state')
local loot      = require('modules/cotz_rogue/lua/random/loot')
local trustPool = require('modules/cotz_rogue/lua/data/trust_pool')
-----------------------------------
local champions = {}

local channel = xi.msg.channel.SYSTEM_3

-- Called when the rogue character engages a target. Each monster is rolled once.
champions.onEngage = function(player, mob)
    if
        not mob or
        not mob:isMob() or
        mob:isNM() or
        mob:getMaster() or
        mob:getHPP() < 100 or
        mob:getLocalVar(config.localVar.CHAMPION) ~= 0
    then
        return
    end

    local generator = state.generator(player, 'champion', string.format('%d:%d', player:getCharVar(config.var.KILLS), mob:getID()))

    if generator:int(1, 100) > config.champion.chance then
        mob:setLocalVar(config.localVar.CHAMPION, 2)
        return
    end

    mob:setLocalVar(config.localVar.CHAMPION, 1)

    for mod, amount in pairs(config.champion.mods) do
        mob:addMod(mod, amount)
    end

    mob:updateHealth()
    mob:setHP(mob:getMaxHP())

    player:printToPlayer(string.format('A champion rises! The %s is far stronger than it looks.', mob:getPacketName()), channel)
end

-- Rewards for defeating a champion.
champions.reward = function(player, mob)
    local generator = state.generator(player, 'championReward', player:getCharVar(config.var.KILLS))

    player:setCharVar(config.var.RUN_SHARDS, player:getCharVar(config.var.RUN_SHARDS) + config.champion.shards)
    player:setCharVar(config.var.DRAFTS_BONUS, player:getCharVar(config.var.DRAFTS_BONUS) + 1)
    player:printToPlayer(string.format('Champion defeated! %d Rogue Shards and a boon draft (!boon).', config.champion.shards), channel)

    loot.grant(player, mob:getMainLvl(), generator)

    if generator:int(1, 100) <= config.champion.trophyChance then
        player:setCharVar(config.var.TROPHIES, player:getCharVar(config.var.TROPHIES) + 1)
        player:printToPlayer('You take a champion trophy. Trophies pay for ascension rites.', channel)
    end

    if generator:int(1, 100) > config.champion.trustChance then
        return
    end

    local unknown = {}
    for _, spellId in ipairs(trustPool) do
        if not player:hasSpell(spellId) then
            table.insert(unknown, spellId)
        end
    end

    if #unknown > 0 then
        player:addSpell(unknown[generator:int(1, #unknown)])
        player:printToPlayer('The champion carried a cipher: you learn a new trust!', channel)
    end
end

return champions
