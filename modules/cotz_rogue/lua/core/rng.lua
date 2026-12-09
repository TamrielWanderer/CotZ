-----------------------------------
-- CotZ Rogue: seeded random numbers
--
-- Every roll of the module comes from a generator built from a seed, never from
-- math.random, so a roll can be replayed from the seeds that produced it.
--
-- rng.hash(...)    : 32 bit FNV-1a hash of its arguments
-- rng.new(seed)    : xorshift32 generator
-----------------------------------
local rng = {}

local uint32Range = 0x100000000
local fnvOffset   = 0x811C9DC5
local fnvPrime    = 0x01000193

-- The product of two 32 bit values does not fit in a double, so multiply in 16 bit halves.
local function multiply32(a, b)
    local low  = bit.band(a, 0xFFFF) * b
    local high = bit.lshift(bit.band(bit.rshift(a, 16) * b, 0xFFFF), 16)

    return bit.tobit(low + high) % uint32Range
end

-- Returns an unsigned 32 bit hash of the arguments, which are joined as strings.
rng.hash = function(...)
    local parts = { ... }
    for i = 1, #parts do
        parts[i] = tostring(parts[i])
    end

    local text = table.concat(parts, ':')
    local hash = fnvOffset
    for i = 1, #text do
        hash = multiply32(bit.bxor(hash, string.byte(text, i)), fnvPrime)
    end

    return hash
end

local generator = {}
generator.__index = generator

-- Unsigned 32 bit integer.
function generator:next()
    local x = self.state
    x = bit.bxor(x, bit.lshift(x, 13))
    x = bit.bxor(x, bit.rshift(x, 17))
    x = bit.bxor(x, bit.lshift(x, 5))

    self.state = x

    return x % uint32Range
end

-- Integer in [min, max].
function generator:int(min, max)
    return min + self:next() % (max - min + 1)
end

-- Index into a list of non-negative weights, chosen in proportion to the weights.
-- Returns nil when every weight is zero.
function generator:weightedIndex(weights)
    local total = 0
    for _, weight in ipairs(weights) do
        total = total + weight
    end

    if total <= 0 then
        return nil
    end

    local roll = self:next() / uint32Range * total
    for index, weight in ipairs(weights) do
        roll = roll - weight
        if roll < 0 then
            return index
        end
    end

    -- Floating point rounding can leave the roll at zero after the last weight.
    return #weights
end

-- Seeds are reduced to 32 bits. xorshift never leaves zero, so zero is replaced.
rng.new = function(seed)
    local state = bit.tobit(seed % uint32Range)
    if state == 0 then
        state = bit.tobit(fnvOffset)
    end

    return setmetatable({ state = state }, generator)
end

return rng
