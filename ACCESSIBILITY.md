# Accessibility

Gridshot should be usable by everyone who can use Chrome or Edge. This page says what works today, what doesn't, and how to report a barrier.

## Supported environments

- Chrome and Edge (Chromium), current versions, on Windows, macOS and Linux
- The browser's zoom and the operating system's display scaling

## What works

- Every capture mode can be started from the keyboard: `Alt+Shift+S`, `Alt+Shift+H`, `Alt+Shift+V`, customizable at `chrome://extensions/shortcuts`
- The popup, the preview toolbar, the table export page and the help page use regular buttons and links, reachable with `Tab` and activated with `Enter` or `Space`
- In the preview, zoom uses `+` / `−` (`0` fits), annotation tools are picked with `A`, `R`, `T`, `B` (`V` or `Esc` for none) and undone with `Ctrl+Z`; `?` opens help
- Table export produces Excel and CSV files that screen readers and spreadsheet tools can read, unlike an image

## Known limitations

- **Element capture** needs a mouse or other pointer to pick the element (hover, then click; `↑` selects the parent)
- **Annotations** (arrows, boxes, blur) are drawn with a pointer
- A screenshot is an image: Gridshot does not add alternative text to it. Use **Export table** when you need the data as text

## Report a barrier

Open an issue with the [`accessibility` label](https://github.com/Andrei21XD/gridshot/issues/new?labels=accessibility,needs-triage&title=Accessibility:%20) and describe what you tried, the assistive technology you use (screen reader, voice control, switch access, …) and where you got stuck. Accessibility barriers are treated as bugs.
