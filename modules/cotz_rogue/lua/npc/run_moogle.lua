-----------------------------------
-- CotZ Rogue: Run Moogle
--
-- Starts runs and holds everything Rogue Shards buy: the run services, the shop,
-- the trust trainer and the daily bounty.
-- Custom content.
-----------------------------------
require('modules/module_utils')
local config     = require('modules/cotz_rogue/lua/core/config')
local rng        = require('modules/cotz_rogue/lua/core/rng')
local run        = require('modules/cotz_rogue/lua/core/run')
local bond       = require('modules/cotz_rogue/lua/trust/bond')
local boons      = require('modules/cotz_rogue/lua/random/boons')
local bargains   = require('modules/cotz_rogue/lua/random/bargains')
local bounty     = require('modules/cotz_rogue/lua/random/bounty')
local menu       = require('modules/cotz_rogue/lua/npc/menu')
local registry   = require('modules/cotz_rogue/lua/npc/moogle_registry')
local trustPool  = require('modules/cotz_rogue/lua/data/trust_pool')
local trustNames = require('modules/cotz_rogue/lua/data/trust_names')
local trustJobs  = require('modules/cotz_rogue/lua/data/trust_jobs')
-----------------------------------
local m = Module:new('cotz_rogue_moogle')

local channel = xi.msg.channel.SYSTEM_3

-- One function per menu page. Option texts are kept short, a page has to fit in one chat packet.
local pages = {}

-----------------------------------
-- Run: start a run, or the services of a run in progress
-----------------------------------

pages.bargains = function(player)
    local entries = {}

    for index, bargain in ipairs(config.bargains) do
        if not bargains.has(player, index) then
            table.insert(entries,
            {
                string.format('%s: %s', bargain.name, bargain.text),
                function(playerArg)
                    if not run.isActive(playerArg) then
                        return
                    end

                    playerArg:setCharVar(string.format('%s%d', config.var.BARGAIN, index), 1)
                    run.refreshMods(playerArg)
                    playerArg:printToPlayer(string.format('Bargain struck: %s (%s). It lasts until the run ends.', bargain.name, bargain.text), channel)
                end,
            })
        end
    end

    menu.show(player, 'Bargains last all run', entries)
end

pages.removeBoon = function(player)
    local entries = {}

    for index, boon in ipairs(config.boons) do
        local varName = string.format('%s%d', config.var.BOON, index)
        local taken   = player:getCharVar(varName)

        if taken > 0 then
            table.insert(entries,
            {
                string.format('%s x%d', boon.name, taken),
                function(playerArg)
                    if
                        playerArg:getCharVar(varName) == 0 or
                        not run.spend(playerArg, config.prices.removeBoon)
                    then
                        return
                    end

                    playerArg:setCharVar(varName, playerArg:getCharVar(varName) - 1)
                    run.refreshMods(playerArg)
                    playerArg:printToPlayer(string.format('Boon removed: %s.', boon.name), channel)
                end,
            })
        end
    end

    menu.show(player, string.format('Remove a boon: %d', config.prices.removeBoon), entries)
end

pages.run = function(player)
    local entries = {}

    if run.isActive(player) then
        table.insert(entries,
        {
            string.format('Bank shards (%d)', player:getCharVar(config.var.RUN_SHARDS)),
            run.bank,
        })

        table.insert(entries, { 'Bargains', pages.bargains })
        table.insert(entries, { 'Remove a boon', pages.removeBoon })
    elseif player:getCharVar(config.var.LOCKOUT) ~= 0 then
        player:printToPlayer('Your last run ended today. Come back after the daily reset, kupo.', channel)
    else
        player:printToPlayer('Choose a job to start a rogue run, kupo. It lasts until you fall.', channel)

        for _, job in ipairs(run.todaysOffer(player)) do
            table.insert(entries,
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

        if player:getCharVar(config.var.OFFER_REROLLS) == 0 then
            table.insert(entries,
            {
                string.format('Reroll offer: %d', config.prices.offerReroll),
                function(playerArg)
                    if
                        playerArg:getCharVar(config.var.OFFER_REROLLS) ~= 0 or
                        not run.spend(playerArg, config.prices.offerReroll)
                    then
                        return
                    end

                    playerArg:setCharVar(config.var.OFFER_REROLLS, 1, JstMidnight())
                    pages.run(playerArg)
                end,
            })
        end
    end

    if
        player:getCharVar(config.var.ENTERED) == 1 and
        player:getCharVar(config.var.KIT_CLAIMED) == 0
    then
        table.insert(entries, { 'Starter kit: 0', run.claimKit })
    end

    menu.show(player, 'Rogue run', entries)
end

-----------------------------------
-- Shop: permanent unlocks, ciphers and currencies
-----------------------------------

pages.ciphers = function(player)
    local entries = {}

    for _, spellId in ipairs(trustPool) do
        if not player:hasSpell(spellId) then
            table.insert(entries,
            {
                trustNames[spellId],
                function(playerArg)
                    if
                        playerArg:hasSpell(spellId) or
                        not run.spend(playerArg, config.prices.chosenCipher)
                    then
                        return
                    end

                    playerArg:addSpell(spellId)
                end,
            })
        end
    end

    menu.show(player, string.format('Choose a trust: %d', config.prices.chosenCipher), entries)
end

pages.transcend = function(player)
    local entries = {}

    for index, boon in ipairs(config.boons) do
        local held        = player:getCharVar(string.format('%s%d', config.var.BOON, index)) > 0
        local transcended = boons.factor(player, index) > 1

        if held and not transcended then
            table.insert(entries,
            {
                string.format('%s: %s', boon.name, boon.text),
                function(playerArg)
                    if
                        boons.factor(playerArg, index) > 1 or
                        not run.spend(playerArg, config.prices.transcend)
                    then
                        return
                    end

                    playerArg:setCharVar(string.format('%s%d', config.var.TRANSCENDED, index), 1)
                    run.refreshMods(playerArg)
                    playerArg:printToPlayer(string.format('%s has transcended. It is %d times as strong until this run ends.', boon.name, config.transcendFactor), channel)
                end,
            })
        end
    end

    if #entries == 0 then
        player:printToPlayer('Transcendence empowers a boon you hold until your current run ends. You hold none that can be transcended.', channel)
        return
    end

    menu.show(player, string.format('Transcend a boon: %d', config.prices.transcend), entries)
end

pages.currencies = function(player)
    local entries = {}

    for _, currency in ipairs(config.currencies) do
        table.insert(entries,
        {
            string.format('%d %s: %d', currency.amount, currency.label, currency.price),
            function(playerArg)
                if not run.spend(playerArg, currency.price) then
                    return
                end

                if currency.kind == 'conquest' then
                    playerArg:addCP(currency.amount)
                elseif currency.kind == 'seals' then
                    playerArg:addSeals(currency.amount, currency.key)
                else
                    playerArg:addCurrency(currency.key, currency.amount)
                end

                playerArg:printToPlayer(string.format('You receive %d %s.', currency.amount, currency.label), channel)
                pages.currencies(playerArg)
            end,
        })
    end

    menu.show(player, string.format('Currencies (shards: %d)', player:getCharVar(config.var.SHARDS)), entries)
end

pages.shop = function(player)
    local entries = {}
    local slot    = player:getCharVar(config.var.TRUST_SLOTS) + 1
    local price   = config.shards.slotPrices[slot]

    if price then
        table.insert(entries,
        {
            string.format('Trust slot %d: %d', slot + 3, price),
            function(playerArg)
                if
                    playerArg:getCharVar(config.var.TRUST_SLOTS) + 1 ~= slot or
                    not run.spend(playerArg, price)
                then
                    return
                end

                playerArg:setCharVar(config.var.TRUST_SLOTS, slot)
                playerArg:printToPlayer(string.format('You can now call %d trusts.', slot + 3), channel)
            end,
        })
    end

    table.insert(entries,
    {
        string.format('Random trust: %d', config.prices.randomCipher),
        function(playerArg)
            local unknown = {}
            for _, spellId in ipairs(trustPool) do
                if not playerArg:hasSpell(spellId) then
                    table.insert(unknown, spellId)
                end
            end

            if #unknown == 0 then
                playerArg:printToPlayer('You already know every trust.', channel)
                return
            end

            if run.spend(playerArg, config.prices.randomCipher) then
                -- Seeded by the moment of purchase: there may be no run, and so no run seed.
                playerArg:addSpell(unknown[rng.new(rng.hash(playerArg:getID(), 'cipher', GetSystemTime())):int(1, #unknown)])
            end
        end,
    })

    table.insert(entries, { 'Choose a trust', pages.ciphers })

    if player:getCharVar(config.var.DRAFT_CHOICES) == 0 then
        table.insert(entries,
        {
            string.format('4th boon choice: %d', config.prices.draftChoice),
            function(playerArg)
                if
                    playerArg:getCharVar(config.var.DRAFT_CHOICES) ~= 0 or
                    not run.spend(playerArg, config.prices.draftChoice)
                then
                    return
                end

                playerArg:setCharVar(config.var.DRAFT_CHOICES, 1)
                playerArg:printToPlayer('Every boon draft now offers four boons.', channel)
            end,
        })
    end

    if player:getCharVar(config.var.DRAFT_REROLL) == 0 then
        table.insert(entries,
        {
            string.format('Draft reroll: %d', config.prices.draftReroll),
            function(playerArg)
                if
                    playerArg:getCharVar(config.var.DRAFT_REROLL) ~= 0 or
                    not run.spend(playerArg, config.prices.draftReroll)
                then
                    return
                end

                playerArg:setCharVar(config.var.DRAFT_REROLL, 1)
                playerArg:printToPlayer('You can now reroll each boon draft once.', channel)
            end,
        })
    end

    table.insert(entries, { 'Transcend a boon', pages.transcend })
    table.insert(entries, { 'Currencies', pages.currencies })

    menu.show(player, string.format('Shop (shards: %d)', player:getCharVar(config.var.SHARDS)), entries)
end

-----------------------------------
-- Trusts: the enhancement tree, stances and ascension rites of the trusts the character knows
-----------------------------------

-- The stances of one trust. The current one is not listed.
pages.stance = function(player, trustId)
    local name      = trustNames[trustId]
    local stanceVar = string.format('%s%d', config.var.STANCE, trustId)
    local current   = player:getCharVar(stanceVar)
    local entries   = {}

    for index, stance in ipairs(config.bond.stances) do
        if index - 1 ~= current then
            table.insert(entries,
            {
                string.format('%s: %s', stance.name, stance.text),
                function(playerArg)
                    playerArg:setCharVar(stanceVar, index - 1)
                    playerArg:printToPlayer(string.format('%s takes the %s stance (%s). It applies the next time you call them.', name, stance.name, stance.text), channel)
                    pages.trust(playerArg, trustId)
                end,
            })
        end
    end

    menu.show(player, string.format('%s: %s', name, config.bond.stances[current + 1].name), entries)
end

-- The trainer page of one trust. The trust does not have to be called: its role comes from
-- the main job in the trust job list.
pages.trust = function(player, trustId)
    local name     = trustNames[trustId]
    local role     = bond.roleFor(trustJobs[trustId])
    local level    = bond.getLevel(player, trustId)
    local tier     = bond.getTier(player, trustId)
    local treeVar  = string.format('%s%d', config.var.TREE, trustId)
    local mask     = player:getCharVar(treeVar)
    local points   = bond.pointsFor(level) - bond.pointsSpent(role, mask)
    local entries  = {}

    for index, node in ipairs(config.bond.tree[role]) do
        local flag = bit.lshift(1, index - 1)

        if bit.band(mask, flag) == 0 then
            table.insert(entries,
            {
                string.format('%s: %s (%d)', node.name, node.text, node.cost),
                function(playerArg)
                    local current = playerArg:getCharVar(treeVar)
                    local left    = bond.pointsFor(bond.getLevel(playerArg, trustId)) - bond.pointsSpent(role, current)

                    if bit.band(current, flag) ~= 0 then
                        return
                    end

                    if left < node.cost then
                        playerArg:printToPlayer(string.format('%s costs %d bond points. %s has %d.', node.name, node.cost, name, left), channel)
                        return
                    end

                    playerArg:setCharVar(treeVar, bit.bor(current, flag))
                    playerArg:printToPlayer(string.format('%s learns %s. It applies the next time you call them.', name, node.name), channel)
                    pages.trust(playerArg, trustId)
                end,
            })
        end
    end

    table.insert(entries,
    {
        string.format('Stance: %s', config.bond.stances[player:getCharVar(string.format('%s%d', config.var.STANCE, trustId)) + 1].name),
        function(playerArg)
            pages.stance(playerArg, trustId)
        end,
    })

    local rite = bond.nextRite(level, tier)

    if rite then
        local byTrophy = player:getCharVar(config.var.TROPHIES) >= rite.trophies
        local label    = byTrophy and string.format('Ascend to %s: %d trophy', rite.suffix, rite.trophies) or string.format('Ascend to %s: %d', rite.suffix, rite.shards)

        table.insert(entries,
        {
            label,
            function(playerArg)
                if bond.getTier(playerArg, trustId) ~= tier then
                    return
                end

                local trophies = playerArg:getCharVar(config.var.TROPHIES)

                if trophies >= rite.trophies then
                    playerArg:setCharVar(config.var.TROPHIES, trophies - rite.trophies)
                elseif not run.spend(playerArg, rite.shards) then
                    return
                end

                playerArg:setCharVar(string.format('%s%d', config.var.TIER, trustId), tier)
                playerArg:printToPlayer(string.format('%s ascends to tier %s! It applies the next time you call them.', name, rite.suffix), channel)
                pages.trust(playerArg, trustId)
            end,
        })
    end

    menu.show(player, string.format('%s Lv %d, %d pts', name, level, points), entries)
end

-- Every trust the character knows, the ones with the most bond experience first. Trusts
-- cannot be called in the cities, so the list does not depend on which trusts are out.
pages.trusts = function(player)
    local known = {}

    for _, trustId in ipairs(trustPool) do
        if player:hasSpell(trustId) then
            table.insert(known, { id = trustId, exp = player:getCharVar(string.format('%s%d', config.var.BOND, trustId)) })
        end
    end

    if #known == 0 then
        player:printToPlayer('You know no trusts yet, kupo. Buy one in my shop or earn one from a champion.', channel)
        return
    end

    -- trustPool is in spell id order, so the id settles ties the same way every time.
    table.sort(known, function(a, b)
        if a.exp ~= b.exp then
            return a.exp > b.exp
        end

        return a.id < b.id
    end)

    local entries = {}

    for _, trust in ipairs(known) do
        table.insert(entries,
        {
            string.format('%s Lv%d', trustNames[trust.id], bond.levelFromExp(trust.exp)),
            function(playerArg)
                pages.trust(playerArg, trust.id)
            end,
        })
    end

    menu.show(player, 'Train which trust?', entries)
end

-----------------------------------
-- Bounty
-----------------------------------

pages.bounty = function(player)
    local today    = bounty.today()
    local progress = player:getCharVar(config.var.BOUNTY_PROGRESS)
    local claimed  = player:getCharVar(config.var.BOUNTY_CLAIMED) ~= 0

    player:printToPlayer(string.format('Today\'s bounty: %s, during a run. Reward: %d Rogue Shards.', today.text, today.reward), channel)

    if claimed then
        player:printToPlayer('You have claimed it. A new bounty comes with the daily reset.', channel)
        return
    end

    player:printToPlayer(string.format('Progress: %d of %d.', progress, today.target), channel)

    if progress >= today.target then
        menu.show(player, 'Bounty complete', { { string.format('Claim %d shards', today.reward), bounty.claim } })
    end
end

-----------------------------------
-- Top menu and the moogles themselves
-----------------------------------

local onTrigger = function(player, npc)
    local entries = { { 'Run', pages.run } }

    if player:getCharVar(config.var.ENTERED) == 1 then
        table.insert(entries, { 'Shop', pages.shop })
        table.insert(entries, { 'Trusts', pages.trusts })
        table.insert(entries, { 'Bounty', pages.bounty })
    end

    menu.show(player, string.format('Run Moogle (shards: %d)', player:getCharVar(config.var.SHARDS)), entries)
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
