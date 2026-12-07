-----------------------------------
-- CotZ Rogue: hooks into the player and trust globals
--
-- Custom content. Nothing here reproduces retail behaviour.
-----------------------------------
require('modules/module_utils')
require('scripts/globals/player')
require('scripts/globals/trust')
local config  = require('modules/cotz_rogue/lua/core/config')
local run     = require('modules/cotz_rogue/lua/core/run')
local bond    = require('modules/cotz_rogue/lua/trust/bond')
local stance  = require('modules/cotz_rogue/lua/trust/stance')
local boons   = require('modules/cotz_rogue/lua/random/boons')
local scaling = require('modules/cotz_rogue/lua/solo/scaling')
local bounty  = require('modules/cotz_rogue/lua/random/bounty')
-----------------------------------
local m = Module:new('cotz_rogue')

-- Runs on every login and zone change.
m:addOverride('xi.player.onGameIn', function(player, firstLogin, zoning)
    super(player, firstLogin, zoning)

    if player:getCharVar(config.var.ENTERED) ~= 1 then
        return
    end

    run.resetMods(player)
    run.attachListeners(player)
    run.refreshMods(player)

    -- Once the character has finished loading in, so the line is not lost.
    player:timer(5000, function(playerArg)
        run.announceAffix(playerArg)
    end)
end)

m:addOverride('xi.player.onPlayerDeath', function(player)
    super(player)

    if run.isActive(player) then
        run.finish(player)
    end
end)

-- The streak part of the bonus grows with levels gained, and every few levels bring a boon draft.
m:addOverride('xi.player.onPlayerLevelUp', function(player)
    super(player)

    run.refreshMods(player)

    if run.expBonus(player) > 0 then
        bounty.progress(player, 'levels', 1)
    end

    if boons.available(player) > 0 then
        player:printToPlayer('You have a boon draft waiting: use !boon.', xi.msg.channel.SYSTEM_3)
    end
end)

-- Stances, bond bonuses and solo scaling, for characters that have entered rogue mode at
-- least once.
m:addOverride('xi.trust.spawn', function(caster, spell)
    if caster:getCharVar(config.var.ENTERED) ~= 1 then
        return super(caster, spell)
    end

    -- The trust's script adds its gambits during the spawn, so the stance has to be known
    -- before it and closed after it.
    stance.begin(caster:getCharVar(string.format('%s%d', config.var.STANCE, spell:getID())))

    local result = super(caster, spell)
    local called = nil

    for _, member in pairs(caster:getPartyWithTrusts()) do
        if
            member:getObjType() == xi.objType.TRUST and
            member:getTrustID() == spell:getID()
        then
            called = member
        end
    end

    stance.finish(called)

    if called then
        bond.apply(caster, called, scaling.mods(caster))
    end

    return result
end)

-- Trust casting rules for characters that have entered rogue mode at least once.
-- Everyone else gets the original function untouched.
--
-- This is a copy of xi.trust.canCast from scripts/globals/trust.lua (LandSandBoat ab44f8e0)
-- with two changes, both marked below. Check it against the original when merging upstream.
m:addOverride('xi.trust.canCast', function(caster, spell, notAllowedTrustIds)
    if caster:getCharVar(config.var.ENTERED) ~= 1 then
        return super(caster, spell, notAllowedTrustIds)
    end

    if xi.settings.main.ENABLE_TRUST_CASTING == 0 then
        return xi.msg.basic.TRUST_NO_CAST_TRUST
    end

    if caster:getGMLevel() > 0 and caster:getVisibleGMLevel() >= 3 then
        return 0
    end

    if
        caster:checkSoloPartyAlliance() == 2 or
        caster:hasKeyItem(xi.keyItem.GLADIATORIAL_WRIT_OF_SUMMONS)
    then
        return xi.msg.basic.TRUST_NO_CAST_TRUST
    end

    if not caster:canUseMisc(xi.zoneMisc.TRUST) then
        return xi.msg.basic.TRUST_NO_CALL_AE
    end

    local leader = caster:getPartyLeader()
    if leader and caster:getID() ~= leader:getID() then
        caster:messageSystem(xi.msg.system.TRUST_SOLO_OR_LEADER)
        return -1
    end

    if caster:isSeekingParty() then
        caster:messageSystem(xi.msg.system.TRUST_NO_SEEKING_PARTY)
        return -1
    end

    if GetSystemTime() - caster:getPartyLastMemberJoinedTime() < 120 then
        caster:messageSystem(xi.msg.system.TRUST_DELAY_NEW_PARTY_MEMBER)
        return -1
    end

    if caster:hasEnmity() then
        caster:messageSystem(xi.msg.system.TRUST_NO_ENMITY)
        return -1
    end

    local numPt     = 0
    local numTrusts = 0

    for _, member in pairs(caster:getPartyWithTrusts()) do
        if member:getObjType() == xi.objType.TRUST then
            local trustId = member:getTrustID()

            if
                trustId == spell:getID() or
                trustId == notAllowedTrustIds or
                (type(notAllowedTrustIds) == 'table' and utils.contains(trustId, notAllowedTrustIds))
            then
                caster:messageSystem(xi.msg.system.TRUST_ALREADY_CALLED)
                return -1
            end

            numTrusts = numTrusts + 1
        end

        numPt = numPt + 1
    end

    if numPt >= 6 then
        caster:messageSystem(xi.msg.system.TRUST_MAXIMUM_NUMBER)
        return -1
    end

    -- Change 1: the original refuses trusts in battlefields that do not allow them, or that
    -- need Rhapsody in Umber. Rogue characters may call trusts in every battlefield.

    -- Change 2: the fourth and fifth slot come from Rhapsody in White and Crimson in the
    -- original. Slots bought with Rogue Shards count as well, whichever gives more.
    local slots = 3

    if caster:hasKeyItem(xi.keyItem.RHAPSODY_IN_WHITE) then
        slots = 4
    end

    if caster:hasKeyItem(xi.keyItem.RHAPSODY_IN_CRIMSON) then
        slots = 5
    end

    slots = math.max(slots, 3 + caster:getCharVar(config.var.TRUST_SLOTS))

    if numTrusts >= slots then
        caster:messageSystem(xi.msg.system.TRUST_MAXIMUM_NUMBER)
        return -1
    end

    if not xi.trust.checkBattlefieldTrustCount(caster) then
        return xi.msg.basic.TRUST_NO_CAST_TRUST
    end

    return 0
end)
