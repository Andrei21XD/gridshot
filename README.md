# Gridshot

Full-page screenshots that also capture **scrollable areas**: data grids, wide tables and virtualized lists that other screenshot tools cut off.
It can also export the data of a table or grid to Excel, CSV or the clipboard.

[![Get it for Chrome](https://img.shields.io/badge/Chrome%20Web%20Store-Get%20Gridshot-4285F4?logo=googlechrome&logoColor=white)](https://chromewebstore.google.com/detail/lkjiikkofbcpdiaoogokeplpdndegcmb)
[![Get it for Microsoft Edge](https://img.shields.io/badge/Microsoft%20Edge-Get%20Gridshot-0078D7?logo=microsoftedge&logoColor=white)](https://microsoftedge.microsoft.com/addons/detail/fniccficmocdojpnbaaapeldahfckcle)
[![Support me on Ko-fi](https://ko-fi.com/img/githubbutton_sm.svg)](https://ko-fi.com/O7H02BQKXV)

![Gridshot capturing a scrolling data grid](store-assets/gridshot-demo.gif)

## Features

### Capture

- **Entire scroll area**: every row and every column, stitched into one image
- **Horizontal**: all columns of a wide table, only the visible rows
- **Vertical**: all rows, only the visible columns
- **Visible area**: a regular screenshot
- **Element**: hover the page, click the part you want (`↑` selects the parent). Scrollable or very tall elements are captured whole
- Sticky headers and pinned columns appear once, not on every tile
- Works with virtualized grids that only render the rows on screen (tested with AG Grid)
- Optionally hides cookie banners and chat buttons while capturing

### Export table

- Reads the largest table or data grid on the page, scrolling virtualized grids so every row and column is included
- **Copy** (pastes straight into Excel or Google Sheets), **Download Excel** (.xlsx) or **Download CSV**
- Numbers become real numbers in Excel, in English (`1,234.56`) and European (`1.234,56`) formats; codes with leading zeros and long IDs stay text

### Preview

- Zoom (`+` / `−`, `Ctrl` + wheel, click to toggle) and drag to pan
- Annotate: arrows, boxes, text and **blur** for sensitive data, saved at full resolution
- Copy to clipboard, or download as PNG / JPG

Keyboard shortcuts: `Alt+Shift+S`, `Alt+Shift+H`, `Alt+Shift+V`, customizable at `chrome://extensions/shortcuts`.
The built-in help page (popup → **Help**) explains every feature.

## Privacy

Everything runs locally in your browser. No account, no analytics, no servers, no uploads.
Gridshot only accesses the tab you invoke it on. See the [privacy policy](docs/privacy.md).

## Install

**Microsoft Edge:** [Gridshot on Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/fniccficmocdojpnbaaapeldahfckcle).

**Chrome:** [Gridshot on the Chrome Web Store](https://chromewebstore.google.com/detail/lkjiikkofbcpdiaoogokeplpdndegcmb).

**From source:**

1. Clone this repository, or download the ZIP from the [latest release](https://github.com/Andrei21XD/gridshot/releases/latest) and unzip it.
2. Open `chrome://extensions` and enable **Developer mode**.
3. Click **Load unpacked** and select the `extension` folder.

## How it works

Gridshot looks for the largest scrollable element on the page (or the page itself), scrolls it step by step,
captures each step with `chrome.tabs.captureVisibleTab` and stitches the tiles on an `OffscreenCanvas`.
Rows and columns outside the scrolled area that move while scrolling (grid headers, pinned columns) are tiled
along with it; static ones (toolbars, sidebars) are drawn once. Anything inside the scroller that stays in place
while it scrolls (stacked sticky header rows, floating filters) is measured and kept out of the stitched area.

Table export reads grids through their ARIA roles (`role="grid"`, `aria-rowindex`, `aria-colindex`), which most
data grid libraries set, and plain `<table>` elements directly. The .xlsx file is written without any library.

Chrome limits captures to two per second, so a large grid can take a few seconds. Keep the tab in front while it runs.

## Build a package

```sh
cd extension
tar -a -c -f ../gridshot.zip *
```

## Support

Gridshot is free and open source. If it saves you time, you can buy me a coffee:

[![Support me on Ko-fi](https://ko-fi.com/img/githubbutton_sm.svg)](https://ko-fi.com/O7H02BQKXV)

## License

[MIT](LICENSE)
