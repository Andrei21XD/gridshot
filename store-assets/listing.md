# Chrome Web Store listing - Gridshot

## Name
Gridshot – Full Page & Scroll Area Screenshot

## Summary (max 132 chars)
Full-page screenshots that also capture scrollable areas: data grids, wide tables and virtualized lists. Nothing leaves your browser.

## Category
Tools (or: Developer Tools)

## Description
Most screenshot tools only capture what the browser window scrolls. Modern web apps put their content inside scrollable panels: data grids, admin tables, dashboards, chat logs. Those get cut off.

Gridshot finds the scrollable area on the page, scrolls through it step by step and stitches everything into one clean image, including virtualized grids that only render the rows on screen.

FOUR CAPTURE MODES
• Entire scroll area: every row and every column
• Horizontal: all columns of a wide table, only the rows you see
• Vertical: all rows, only the columns you see
• Visible area: a regular screenshot

BUILT FOR DATA GRIDS
• Sticky headers and pinned columns appear once, not on every tile
• Works with virtualized grids that only render the visible rows (tested with AG Grid)
• Falls back to a normal full-page capture on regular pages

AFTER CAPTURE
• Preview the result, copy it to the clipboard or download it as PNG or JPG
• Or skip the preview and save the file straight away
• Keyboard shortcuts for every mode (customizable)

PRIVATE BY DESIGN
• Everything happens locally in your browser
• No account, no analytics, no servers, no uploads
• Only runs on the tab you click it on

Gridshot is free and open source. If it saves you time, you can buy me a coffee: https://ko-fi.com/andrei21xd

## Permission justifications

activeTab:
Gridshot captures the tab the user explicitly invokes it on (toolbar click or keyboard shortcut). activeTab grants temporary access to that tab only, so the extension needs no broad host permissions.

scripting:
Used to inject a script into the active tab that finds the scrollable area, scrolls it step by step during capture and restores the original scroll position afterwards.

downloads:
Used to save the finished screenshot to the user's Downloads folder when "Save file" is selected.

storage:
Stores two user preferences locally: the action after capture (preview or save) and the image format (PNG or JPG).

## Single purpose
Gridshot takes screenshots of web pages, including content inside scrollable areas such as data grids and tables.

## Data usage (Privacy practices tab)
Does not collect or use any user data. Tick none of the data categories, and certify:
- I do not sell or transfer user data to third parties
- I do not use or transfer user data for purposes unrelated to the item's single purpose
- I do not use or transfer user data to determine creditworthiness or for lending purposes

## Assets
- Icon: extension icons/128.png
- Screenshot: screenshot-1280x800.png
- Small promo tile: promo-small-440x280.png
