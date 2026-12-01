-----------------------------------
-- CotZ Rogue: Run Moogle
--
-- Starts a run, banks Rogue Shards, gives the free starter kit and sells trust slots.
-- Custom content. The positions in the settings have not been checked in game.
-----------------------------------
require('modules/module_utils')
local config   = require('modules/cotz_rogue/lua/core/config')
local run      = require('modules/cotz_rogue/lua/core/run')
local registry = require('modules/cotz_rogue/lua/npc/moogle_registry')
-----------------------------------
local m = Module:new('cotz_rogue_moogle')

local channel = xi.msg.channel.SYSTEM_3

-- The whole menu, title and options together, has to fit in one 150 byte chat packet,
-- so the option texts are kept short.
local onTrigger = function(player, npc)
    local options = {}

    if run.isActive(player) then
        table.insert(options,
        {
            string.format('Bank shards (%d)', player:getCharVar(config.var.RUN_SHARDS)),
            function(playerArg)
                run.bank(playerArg)
            end,
        })
    elseif player:getCharVar(config.var.LOCKOUT) ~= 0 then
        player:printToPlayer('Your last run ended today. Come back after the daily reset, kupo.', channel, npc:getPacketName())
    else
        player:printToPlayer('Choose a job to start a rogue run, kupo. It lasts until you fall.', channel, npc:getPacketName())

        for _, job in ipairs(run.todaysOffer(player)) do
            table.insert(options,
            {
                string.format('%s (Lv %d)', xi.jobName[job][2], player:getJobLevel(job)),
                function(playerArg)
                    -- The menu can stay open across a death or the daily reset, so check again.
                    if run.isActive(playerArg) or playerArg:getCharVar(config.var.LOCKOUT) ~= 0 then
                        return
                    end

                    run.start(playerArg, job)
                end,
            })
        end
    end

    if
        player:getCharVar(config.var.ENTERED) == 1 and
        player:getCharVar(config.var.KIT_CLAIMED) == 0
    then
        table.insert(options,
        {
            'Starter kit: 0',
            function(playerArg)
                run.claimKit(playerArg)
            end,
        })
    end

    local slot  = player:getCharVar(config.var.TRUST_SLOTS) + 1
    local price = config.shards.slotPrices[slot]

    if price and player:getCharVar(config.var.ENTERED) == 1 then
        table.insert(options,
        {
            string.format('Trust slot %d: %d', slot + 3, price),
            function(playerArg)
                local balance = playerArg:getCharVar(config.var.SHARDS)

                if
                    balance < price or
                    playerArg:getCharVar(config.var.TRUST_SLOTS) + 1 ~= slot
                then
                    playerArg:printToPlayer(string.format('That costs %d banked Rogue Shards. You have %d.', price, balance), channel)
                    return
                end

                playerArg:setCharVar(config.var.SHARDS, balance - price)
                playerArg:setCharVar(config.var.TRUST_SLOTS, slot)
                playerArg:printToPlayer(string.format('You can now call %d trusts.', slot + 3), channel)
            end,
        })
    end

    table.insert(options,
    {
        'Not now',
        function(playerArg)
        end,
    })

    player:customMenu({
        title   = string.format('Run Moogle (shards: %d)', player:getCharVar(config.var.SHARDS)),
        options = options,
    })
end

for _, moogle in ipairs(config.moogles) do
    require(string.format('scripts/zones/%s/Zone', moogle.zone))

    m:addOverride(string.format('xi.zones.%s.Zone.onInitialize', moogle.zone), function(zone)
        super(zone)

        -- A GM can move the moogle with !movemoogle. That position is kept in server variables
        -- and wins over the one in the settings.
        local zoneId   = zone:getID()
        local x        = moogle.x
        local y        = moogle.y
        local z        = moogle.z
        local rotation = moogle.rotation

        if GetServerVariable(registry.varName(zoneId, 'Set')) == 1 then
            x        = GetServerVariable(registry.varName(zoneId, 'X')) / 1000
            y        = GetServerVariable(registry.varName(zoneId, 'Y')) / 1000
            z        = GetServerVariable(registry.varName(zoneId, 'Z')) / 1000
            rotation = GetServerVariable(registry.varName(zoneId, 'Rot'))
        end

        registry.npcs[zoneId] = zone:insertDynamicEntity({
            objtype    = xi.objType.NPC,
            name       = 'Run Moogle',
            look       = 981, -- Same model as the Explorer Moogle
            x          = x,
            y          = y,
            z          = z,
            rotation   = rotation,
            widescan   = 1,
            onTrigger  = onTrigger,
        })
    end)
end
