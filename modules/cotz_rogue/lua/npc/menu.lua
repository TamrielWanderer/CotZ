-----------------------------------
-- CotZ Rogue: paged menus
--
-- A custom menu travels in one chat packet with room for 150 bytes of text: the title and
-- every option, each in quotes. This splits a list of options into pages that fit, with a
-- small margin.
-----------------------------------
local menu = {}

local packetLimit   = 140
local optionsOnPage = 8
local moreText      = 'More'
local closeText     = 'Close'

-- Bytes a title or an option takes in the packet: the text and its two quotes.
local function cost(text)
    return #text + 2
end

-- Splits entries into pages. Each entry is { text, function(player) }.
menu.paginate = function(title, entries)
    local budget = packetLimit - cost(title) - cost(moreText) - cost(closeText)
    local pages  = { {} }
    local used   = 0

    for _, entry in ipairs(entries) do
        local page = pages[#pages]

        if #page > 0 and (used + cost(entry[1]) > budget or #page >= optionsOnPage) then
            page = {}
            used = 0
            table.insert(pages, page)
        end

        table.insert(page, entry)
        used = used + cost(entry[1])
    end

    return pages
end

-- Shows a menu, starting at a page. "More" moves to the next page and wraps around.
menu.show = function(player, title, entries, pageNumber)
    local pages   = menu.paginate(title, entries)
    local current = pageNumber or 1
    local options = {}

    for _, entry in ipairs(pages[current]) do
        table.insert(options, entry)
    end

    if #pages > 1 then
        table.insert(options,
        {
            moreText,
            function(playerArg)
                menu.show(playerArg, title, entries, current % #pages + 1)
            end,
        })
    end

    table.insert(options,
    {
        closeText,
        function(playerArg)
        end,
    })

    -- A menu opened from inside another menu's option has to wait for that one to close.
    player:timer(50, function(playerArg)
        playerArg:customMenu({
            title   = title,
            options = options,
        })
    end)
end

return menu
