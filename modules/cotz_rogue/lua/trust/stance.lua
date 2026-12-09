-----------------------------------
-- CotZ Rogue: trust stances
--
-- A stance changes what a trust does in battle. A trust script gives its trust a list of
-- gambits when the trust is called. A stance drops the gambits that do not fit it and adds
-- its own, by the trust's main job and level.
--
-- Every gambit goes through CBaseEntity:addGambit, so that function is wrapped here. The
-- wrapper sorts each gambit into a kind:
--   support: cures, status removal and buffs on the trust or its party
--   tank:    enmity tools and defensive abilities
--   offense: weapon skills, ranged attacks, damage spells and attack abilities
--   combat:  everything else aimed at the enemy, such as enfeebles and stuns
--   neutral: idle animations
-- config.bond.stances says which kinds each stance keeps.
--
-- Custom content. Nothing here reproduces retail behaviour.
-----------------------------------
require('scripts/globals/gambits')
local config = require('modules/cotz_rogue/lua/core/config')
-----------------------------------
local stance = {}

-- Abilities by kind. An ability that is not listed counts as offense when it is aimed at
-- the enemy and as combat otherwise.
local abilityKind =
{
    [xi.ja.AFFLATUS_SOLACE] = 'support',
    [xi.ja.ANCIENT_CIRCLE]  = 'support',
    [xi.ja.CHAKRA]          = 'support',
    [xi.ja.CHAOS_ROLL]      = 'support',
    [xi.ja.CHIVALRY]        = 'support',
    [xi.ja.CONVERT]         = 'support',
    [xi.ja.CORSAIRS_ROLL]   = 'support',
    [xi.ja.CURING_WALTZ]    = 'support',
    [xi.ja.EMBOLDEN]        = 'support',
    [xi.ja.ENTRUST]         = 'support',
    [xi.ja.HEALING_WALTZ]   = 'support',
    [xi.ja.HOLY_CIRCLE]     = 'support',
    [xi.ja.MANTRA]          = 'support',
    [xi.ja.VIVACIOUS_PULSE] = 'support',

    [xi.ja.BATTUTA]         = 'tank',
    [xi.ja.COUNTERSTANCE]   = 'tank',
    [xi.ja.DEFENDER]        = 'tank',
    [xi.ja.DIVINE_EMBLEM]   = 'tank',
    [xi.ja.DODGE]           = 'tank',
    [xi.ja.FEALTY]          = 'tank',
    [xi.ja.MAJESTY]         = 'tank',
    [xi.ja.ONE_FOR_ALL]     = 'tank',
    [xi.ja.PALISADE]        = 'tank',
    [xi.ja.PROVOKE]         = 'tank',
    [xi.ja.RAMPART]         = 'tank',
    [xi.ja.RETALIATION]     = 'tank',
    [xi.ja.SENTINEL]        = 'tank',
    [xi.ja.SHIELD_BASH]     = 'tank',
    [xi.ja.SWORDPLAY]       = 'tank',
    [xi.ja.THIRD_EYE]       = 'tank',
    [xi.ja.VALIANCE]        = 'tank',
    [xi.ja.VALLATION]       = 'tank',
    [xi.ja.YONIN]           = 'tank',

    [xi.ja.AGGRESSOR]       = 'offense',
    [xi.ja.BERSERK]         = 'offense',
    [xi.ja.BLOOD_RAGE]      = 'offense',
    [xi.ja.FOCUS]           = 'offense',
    [xi.ja.HASSO]           = 'offense',
    [xi.ja.IMPETUS]         = 'offense',
    [xi.ja.INNIN]           = 'offense',
    [xi.ja.LAST_RESORT]     = 'offense',
    [xi.ja.RESTRAINT]       = 'offense',
    [xi.ja.SABER_DANCE]     = 'offense',
    [xi.ja.SOULEATER]       = 'offense',
    [xi.ja.SUPER_JUMP]      = 'offense',

    [xi.ja.IGNIS]            = 'combat',
    [xi.ja.QUICKSTEP]        = 'combat',
    [xi.ja.STUTTER_STEP]     = 'combat',
    [xi.ja.VIOLENT_FLOURISH] = 'combat',
    [xi.ja.WARCRY]           = 'combat',
}

-- Monster skills that hold enmity or guard. Other monster skills count as support on the
-- trust or its party and as offense on the enemy.
local mobSkillKind =
{
    [xi.mobSkill.FLASHBULB_AUTOMATON]   = 'tank',
    [xi.mobSkill.PROVOKE_AUTOMATON]     = 'tank',
    [xi.mobSkill.SHIELD_BASH_AUTOMATON] = 'tank',
    [xi.mobSkill.SHIELD_STRIKE_TRUST]   = 'tank',
}

-- Gambits a stance adds. job and level limit an entry to the trusts that have the ability.
-- A spell needs no limit: a trust that cannot cast it skips the gambit.
-- first: checked before the trust's own gambits. last: checked after them.
local kits =
{
    Offensive =
    {
        first =
        {
            { job = xi.job.WAR, level = 15, target = ai.t.SELF,   when = { ai.c.NOT_STATUS, xi.effect.BERSERK     }, act = { ai.r.JA, ai.s.SPECIFIC, xi.ja.BERSERK     } },
            { job = xi.job.WAR, level = 35, target = ai.t.SELF,   when = { ai.c.NOT_STATUS, xi.effect.WARCRY      }, act = { ai.r.JA, ai.s.SPECIFIC, xi.ja.WARCRY      } },
            { job = xi.job.WAR, level = 45, target = ai.t.SELF,   when = { ai.c.NOT_STATUS, xi.effect.AGGRESSOR   }, act = { ai.r.JA, ai.s.SPECIFIC, xi.ja.AGGRESSOR   } },
            { job = xi.job.MNK, level = 25, target = ai.t.SELF,   when = { ai.c.NOT_STATUS, xi.effect.FOCUS       }, act = { ai.r.JA, ai.s.SPECIFIC, xi.ja.FOCUS       } },
            { job = xi.job.DRK, level = 15, target = ai.t.SELF,   when = { ai.c.NOT_STATUS, xi.effect.LAST_RESORT }, act = { ai.r.JA, ai.s.SPECIFIC, xi.ja.LAST_RESORT } },
            { job = xi.job.SAM, level = 25, target = ai.t.SELF,   when = { ai.c.NOT_STATUS, xi.effect.HASSO       }, act = { ai.r.JA, ai.s.SPECIFIC, xi.ja.HASSO       } },
            { job = xi.job.SAM, level = 30, target = ai.t.SELF,   when = { ai.c.TP_LT,      1000                  }, act = { ai.r.JA, ai.s.SPECIFIC, xi.ja.MEDITATE    } },
            { job = xi.job.NIN, level = 40, target = ai.t.SELF,   when = { ai.c.NOT_STATUS, xi.effect.INNIN       }, act = { ai.r.JA, ai.s.SPECIFIC, xi.ja.INNIN       } },
            { job = xi.job.RNG, level = 1,  target = ai.t.SELF,   when = { ai.c.NOT_STATUS, xi.effect.SHARPSHOT   }, act = { ai.r.JA, ai.s.SPECIFIC, xi.ja.SHARPSHOT   } },
            { job = xi.job.RNG, level = 30, target = ai.t.SELF,   when = { ai.c.NOT_STATUS, xi.effect.BARRAGE     }, act = { ai.r.JA, ai.s.SPECIFIC, xi.ja.BARRAGE     } },
            { job = xi.job.DRG, level = 10, target = ai.t.TARGET, when = { ai.c.ALWAYS,     0                     }, act = { ai.r.JA, ai.s.SPECIFIC, xi.ja.JUMP        } },
            { job = xi.job.DRG, level = 35, target = ai.t.TARGET, when = { ai.c.ALWAYS,     0                     }, act = { ai.r.JA, ai.s.SPECIFIC, xi.ja.HIGH_JUMP   } },
            { target = ai.t.TARGET, when = { ai.c.MB_AVAILABLE, 0 }, act = { ai.r.MA, ai.s.MB_ELEMENT, xi.magic.spellFamily.NONE } },
        },

        last =
        {
            -- The strongest damage spell, whenever the trust has nothing else to do.
            { target = ai.t.TARGET, when = { ai.c.ALWAYS, 0 }, act = { ai.r.MA, ai.s.HIGHEST, xi.magic.spellFamily.NONE } },
        },
    },

    Defensive =
    {
        first =
        {
            { job = xi.job.WAR, level = 5,  target = ai.t.TARGET, when = { ai.c.ALWAYS,         0                       }, act = { ai.r.JA, ai.s.SPECIFIC, xi.ja.PROVOKE              } },
            {                               target = ai.t.TARGET, when = { ai.c.NOT_STATUS,     xi.effect.FLASH         }, act = { ai.r.MA, ai.s.SPECIFIC, xi.magic.spell.FLASH       } },
            { job = xi.job.PLD, level = 30, target = ai.t.SELF,   when = { ai.c.NOT_STATUS,     xi.effect.SENTINEL      }, act = { ai.r.JA, ai.s.SPECIFIC, xi.ja.SENTINEL             } },
            { job = xi.job.WAR, level = 25, target = ai.t.SELF,   when = { ai.c.NOT_STATUS,     xi.effect.DEFENDER      }, act = { ai.r.JA, ai.s.SPECIFIC, xi.ja.DEFENDER             } },
            { job = xi.job.NIN, level = 40, target = ai.t.SELF,   when = { ai.c.NOT_STATUS,     xi.effect.YONIN         }, act = { ai.r.JA, ai.s.SPECIFIC, xi.ja.YONIN                } },
            {                               target = ai.t.SELF,   when = { ai.c.NOT_STATUS,     xi.effect.COPY_IMAGE    }, act = { ai.r.MA, ai.s.HIGHEST,  xi.magic.spellFamily.UTSUSEMI } },
            { job = xi.job.SAM, level = 15, target = ai.t.SELF,   when = { ai.c.HAS_TOP_ENMITY, 0                       }, act = { ai.r.JA, ai.s.SPECIFIC, xi.ja.THIRD_EYE            } },
            { job = xi.job.MNK, level = 45, target = ai.t.SELF,   when = { ai.c.NOT_STATUS,     xi.effect.COUNTERSTANCE }, act = { ai.r.JA, ai.s.SPECIFIC, xi.ja.COUNTERSTANCE        } },
            {                               target = ai.t.SELF,   when = { ai.c.HPP_LT,         50                      }, act = { ai.r.MA, ai.s.HIGHEST,  xi.magic.spellFamily.CURE  } },
        },

        last = {},
    },

    Healing =
    {
        first =
        {
            { target = ai.t.PARTY, when = { ai.c.HPP_LT, 33 }, act = { ai.r.MA, ai.s.HIGHEST, xi.magic.spellFamily.CURE } },
        },

        last =
        {
            { target = ai.t.PARTY_DEAD, when = { ai.c.ALWAYS,      0                        }, act = { ai.r.MA, ai.s.HIGHEST,  xi.magic.spellFamily.RAISE     } },
            { target = ai.t.PARTY,      when = { ai.c.HPP_LT,      75                       }, act = { ai.r.MA, ai.s.HIGHEST,  xi.magic.spellFamily.CURE      } },
            { target = ai.t.PARTY,      when = { ai.c.STATUS,      xi.effect.PETRIFICATION  }, act = { ai.r.MA, ai.s.SPECIFIC, xi.magic.spell.STONA           } },
            { target = ai.t.PARTY,      when = { ai.c.STATUS,      xi.effect.PARALYSIS      }, act = { ai.r.MA, ai.s.SPECIFIC, xi.magic.spell.PARALYNA        } },
            { target = ai.t.PARTY,      when = { ai.c.STATUS,      xi.effect.SILENCE        }, act = { ai.r.MA, ai.s.SPECIFIC, xi.magic.spell.SILENA          } },
            { target = ai.t.PARTY,      when = { ai.c.STATUS,      xi.effect.CURSE_I        }, act = { ai.r.MA, ai.s.SPECIFIC, xi.magic.spell.CURSNA          } },
            { target = ai.t.PARTY,      when = { ai.c.STATUS,      xi.effect.POISON         }, act = { ai.r.MA, ai.s.SPECIFIC, xi.magic.spell.POISONA         } },
            { target = ai.t.PARTY,      when = { ai.c.STATUS,      xi.effect.BLINDNESS      }, act = { ai.r.MA, ai.s.SPECIFIC, xi.magic.spell.BLINDNA         } },
            { target = ai.t.PARTY,      when = { ai.c.STATUS,      xi.effect.DISEASE        }, act = { ai.r.MA, ai.s.SPECIFIC, xi.magic.spell.VIRUNA          } },
            { target = ai.t.PARTY,      when = { ai.c.STATUS_FLAG, xi.effectFlag.ERASABLE   }, act = { ai.r.MA, ai.s.SPECIFIC, xi.magic.spell.ERASE           } },
            { target = ai.t.PARTY,      when = { ai.c.NOT_STATUS,  xi.effect.PROTECT        }, act = { ai.r.MA, ai.s.HIGHEST,  xi.magic.spellFamily.PROTECTRA } },
            { target = ai.t.PARTY,      when = { ai.c.NOT_STATUS,  xi.effect.SHELL          }, act = { ai.r.MA, ai.s.HIGHEST,  xi.magic.spellFamily.SHELLRA   } },
            { target = ai.t.PARTY,      when = { ai.c.NOT_STATUS,  xi.effect.PROTECT        }, act = { ai.r.MA, ai.s.HIGHEST,  xi.magic.spellFamily.PROTECT   } },
            { target = ai.t.PARTY,      when = { ai.c.NOT_STATUS,  xi.effect.SHELL          }, act = { ai.r.MA, ai.s.HIGHEST,  xi.magic.spellFamily.SHELL     } },
            { target = ai.t.MELEE,      when = { ai.c.NOT_STATUS,  xi.effect.HASTE          }, act = { ai.r.MA, ai.s.HIGHEST,  xi.magic.spellFamily.HASTE     } },
            { target = ai.t.CASTER,     when = { ai.c.NOT_STATUS,  xi.effect.REFRESH        }, act = { ai.r.MA, ai.s.HIGHEST,  xi.magic.spellFamily.REFRESH   } },
            { target = ai.t.PARTY,      when = { { ai.c.NOT_STATUS, xi.effect.REGEN }, { ai.c.HPP_LT, 90 } }, act = { ai.r.MA, ai.s.HIGHEST, xi.magic.spellFamily.REGEN } },
        },
    },
}

-- The stance of the trust that is being called right now, and whether its first gambits
-- have been added. Set by stance.begin, cleared by stance.finish.
local calling = nil

-- The kind of a gambit, from its target and its reactions. A gambit with reactions of more
-- than one kind is 'mixed', which only a stance that keeps every kind will keep.
stance.kindOf = function(target, reactions)
    local friendly = target ~= ai.t.TARGET and target ~= ai.t.TRIGGER_SELF_ACTION_TARGET
    local actions  = type(reactions[1]) == 'table' and reactions or { reactions }
    local result   = nil

    for _, action in ipairs(actions) do
        local reaction = action[1]
        local select   = action[2]
        local argument = action[3]
        local kind     = 'offense'

        if reaction == ai.r.ANIM_STRING then
            kind = 'neutral'
        elseif reaction == ai.r.JA then
            kind = abilityKind[argument] or (friendly and 'combat' or 'offense')

            if select == ai.s.HIGHEST_WALTZ then
                kind = 'support'
            end
        elseif reaction == ai.r.MS then
            kind = mobSkillKind[argument] or (friendly and 'support' or 'offense')
        elseif reaction == ai.r.MA then
            if friendly or select == ai.s.DEF_BAR_ELEMENT then
                kind = 'support'
            elseif select == ai.s.SPECIFIC and argument == xi.magic.spell.FLASH then
                kind = 'tank'
            elseif
                select == ai.s.SPECIFIC or
                (select == ai.s.HIGHEST and argument ~= xi.magic.spellFamily.NONE)
            then
                -- One named spell or spell family on the enemy: an enfeeble, a stun or a dispel.
                kind = 'combat'
            end
        end

        if result and result ~= kind then
            return 'mixed'
        end

        result = kind
    end

    return result or 'neutral'
end

-- True when a stance lets a trust keep a gambit. index is the stored stance, from 0.
stance.keeps = function(index, target, reactions)
    local keep = config.bond.stances[index + 1].keep

    return keep == nil or keep[stance.kindOf(target, reactions)] == true
end

-- The gambits of a kit that fit a trust of this main job and level.
stance.kitFor = function(name, part, job, level)
    local kit     = kits[name]
    local gambits = {}

    if not kit then
        return gambits
    end

    for _, entry in ipairs(kit[part]) do
        if not entry.job or (entry.job == job and level >= entry.level) then
            table.insert(gambits, entry)
        end
    end

    return gambits
end

-- Adds one part of a stance's kit to a trust. Every kit entry is of a kind its own stance
-- keeps, so the entries pass the wrapper below.
local function addKit(trust, name, part)
    for _, entry in ipairs(stance.kitFor(name, part, trust:getMainJob(), trust:getMainLvl())) do
        trust:addGambit(entry.target, entry.when, entry.act, entry.retry)
    end
end

-- luacheck: globals CBaseEntity
-- The original functions are kept in a global, so that reloading this file does not wrap
-- the wrappers a second time.
xi.cotzRogue                  = xi.cotzRogue or {}
xi.cotzRogue.addGambit        = xi.cotzRogue.addGambit or CBaseEntity.addGambit
xi.cotzRogue.setTrustTPSkills = xi.cotzRogue.setTrustTPSkills or CBaseEntity.setTrustTPSkillSettings

if
    type(xi.cotzRogue.addGambit) == 'function' and
    type(xi.cotzRogue.setTrustTPSkills) == 'function'
then
    CBaseEntity.addGambit = function(entity, target, predicates, reactions, retry)
        local index = calling and calling.index or entity:getLocalVar(config.localVar.STANCE)

        if calling and not calling.started then
            calling.started = true
            addKit(entity, config.bond.stances[index + 1].name, 'first')
        end

        -- An empty identifier is what the original returns for a gambit it does not add.
        if not stance.keeps(index, target, reactions) then
            return ''
        end

        return xi.cotzRogue.addGambit(entity, target, predicates, reactions, retry)
    end

    CBaseEntity.setTrustTPSkillSettings = function(entity, trigger, select, value)
        local index = calling and calling.index or entity:getLocalVar(config.localVar.STANCE)

        if config.bond.stances[index + 1].weaponSkillsAsap then
            trigger = ai.tp.ASAP
        end

        xi.cotzRogue.setTrustTPSkills(entity, trigger, select, value)
    end
else
    print('[cotz_rogue] Could not wrap CBaseEntity:addGambit. Stances will add their gambits but will not drop any.')
end

-- Call just before a trust is spawned. index is the stored stance of that trust, from 0.
stance.begin = function(index)
    calling = { index = index, started = false }
end

-- Call just after the spawn, with the trust, or with nil when it did not appear.
stance.finish = function(trust)
    local state = calling

    calling = nil

    if not state or not trust then
        return
    end

    local settings = config.bond.stances[state.index + 1]

    if not state.started then
        addKit(trust, settings.name, 'first')
    end

    addKit(trust, settings.name, 'last')
    trust:setLocalVar(config.localVar.STANCE, state.index)

    if settings.holdBack then
        trust:setAutoAttackEnabled(false)
        trust:setMobMod(xi.mobMod.TRUST_DISTANCE, xi.trust.movementType.MID_RANGE)
    end
end

return stance
