# Gridshot

Full-page screenshots that also capture **scrollable areas**: data grids, wide tables and virtualized lists that other screenshot tools cut off.

![Gridshot](store-assets/screenshot-1280x800.png)

## Features

- **Entire scroll area**: every row and every column, stitched into one image
- **Horizontal**: all columns of a wide table, only the visible rows
- **Vertical**: all rows, only the visible columns
- **Visible area**: a regular screenshot
- Sticky headers and pinned columns appear once, not on every tile
- Works with virtualized grids that only render the rows on screen (tested with AG Grid)
- Preview, copy to clipboard, or download as PNG / JPG
- Keyboard shortcuts: `Alt+Shift+S`, `Alt+Shift+H`, `Alt+Shift+V` (customizable at `chrome://extensions/shortcuts`)

## Privacy

Everything runs locally in your browser. No account, no analytics, no servers, no uploads.
Gridshot only accesses the tab you invoke it on. See the [privacy policy](docs/privacy.md).

## Install from source

1. Clone this repository.
2. Open `chrome://extensions` and enable **Developer mode**.
3. Click **Load unpacked** and select the `extension` folder.

## How it works

Gridshot looks for the largest scrollable element on the page (or the page itself), scrolls it step by step,
captures each step with `chrome.tabs.captureVisibleTab` and stitches the tiles on an `OffscreenCanvas`.
Rows and columns outside the scrolled area that move while scrolling (grid headers, pinned columns) are tiled
along with it; static ones (toolbars, sidebars) are drawn once.

Chrome limits captures to two per second, so a large grid can take a few seconds. Keep the tab in front while it runs.

## Build a package

```sh
cd extension
tar -a -c -f ../gridshot.zip *
```

## Support

Gridshot is free and open source. If it saves you time, you can [buy me a coffee on Ko-fi](https://ko-fi.com/andrei21xd).

## License

[MIT](LICENSE)
