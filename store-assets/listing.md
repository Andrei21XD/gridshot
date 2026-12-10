# Store listing - Gridshot

Published:
- Edge Add-ons: https://microsoftedge.microsoft.com/addons/detail/fniccficmocdojpnbaaapeldahfckcle
- Chrome Web Store: https://chromewebstore.google.com/detail/lkjiikkofbcpdiaoogokeplpdndegcmb

## Name
Gridshot – Full Page & Scroll Area Screenshot

## Summary (max 132 chars)
Full-page screenshots that include scrollable data grids and wide tables, plus table export to Excel and CSV. Runs locally.

## Category
Tools (or: Developer Tools)

## Description
Gridshot is a full page screenshot and scrolling screenshot extension that also captures what other tools cut off. Most of them only capture what the browser window scrolls, but modern web apps put their content inside scrollable panels: data grids, admin tables, dashboards, chat logs.

Gridshot finds the scrollable area on the page, scrolls through it step by step and stitches everything into one clean image, including virtualized grids that only render the rows on screen. It can also export a table or data grid to Excel or CSV.

CAPTURE MODES
• Entire scroll area: every row and every column
• Horizontal: all columns of a wide table, only the rows you see
• Vertical: all rows, only the columns you see
• Visible area: a regular screenshot
• Element: click any part of the page (a chart, a card, a grid) and capture just that, including the part hidden by scrolling

BUILT FOR DATA GRIDS
• Sticky headers, filter rows and pinned columns appear once, not on every tile
• Works with virtualized grids that only render the visible rows (tested with AG Grid)
• Falls back to a normal full-page capture on regular pages
• Also captures reports and pages loaded inside frames, including previews embedded from another site (for example a Google Drive file inside Google Classroom), once you allow access
• Hides cookie banners and chat buttons while capturing (optional)

EXPORT TABLE
• Export the largest table or data grid on the page, every row and column
• Copy and paste into Excel or Google Sheets, or download as Excel (.xlsx) or CSV
• Amounts become real numbers in Excel, in English (1,234.56) and European (1.234,56) formats

PREVIEW AND ANNOTATE
• Zoom, pan, copy to clipboard, download as PNG or JPG
• Arrows, boxes and text to point things out
• Blur names, amounts or anything private before sharing
• Keyboard shortcuts for every mode (customizable) and a built-in help page

PRIVATE BY DESIGN
• Everything happens locally in your browser
• No account, no analytics, no servers, no uploads
• Only runs on the tab you click it on

Gridshot is free and open source. If it saves you time, you can buy me a coffee: https://ko-fi.com/andrei21xd

## Permission justifications

activeTab:
Gridshot captures or reads the tab the user explicitly invokes it on (toolbar click or keyboard shortcut). activeTab grants temporary access to that tab only, so the extension needs no host permissions at install.

scripting:
Used to inject a script into the active tab that finds the scrollable area, scrolls it step by step during capture, lets the user pick an element, reads the cells of a table or data grid when the user chooses Export table, temporarily hides cookie banners and chat buttons, and restores the page afterwards.

downloads:
Used to save the finished screenshot to the user's Downloads folder when "Save file" is selected.

Host permissions (optional, https://*/* and http://*/*):
Not granted at install. Requested for a single site only when the page the user invoked Gridshot on shows content from another site inside a frame (for example a Google Drive preview inside Google Classroom). activeTab does not reach such frames; with access to that one site, Gridshot can scroll the embedded content and capture it locally. The user can remove the access at any time.

storage:
Stores three user preferences locally: the action after capture (preview or save), the image format (PNG or JPG) and whether to hide cookie and chat popups. For the current browser session it also keeps a pending request for access to an embedded site, so the capture can restart once access is granted.

## Single purpose
Gridshot captures the content of web pages, including content inside scrollable areas such as data grids and tables, as an image or as table data.

## Data usage (Privacy practices tab)
Does not collect or use any user data. Tick none of the data categories, and certify:
- I do not sell or transfer user data to third parties
- I do not use or transfer user data for purposes unrelated to the item's single purpose
- I do not use or transfer user data to determine creditworthiness or for lending purposes

## Assets
- Icon: extension icons/128.png
- Screenshots (1280x800, in this order):
  1. screenshot-1280x800.png (capture)
  2. screenshot-2-export.png (export table)
  3. screenshot-3-annotate.png (annotations and blur)
  4. screenshot-4-element.png (element capture)
- Small promo tile: promo-small-440x280.png
- Large promo tile: promo-large-1400x560.png
- Logo (Edge): logo-300x300.png
