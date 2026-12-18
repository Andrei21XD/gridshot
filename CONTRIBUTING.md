# Contributing to Gridshot

Thanks for helping. Bug reports, ideas and pull requests are all welcome.

## Report a bug

Open a [bug report](https://github.com/Andrei21XD/gridshot/issues/new?template=bug_report.yml). The most useful reports include:

- the Gridshot version (popup → **Help**, or `chrome://extensions`) and your browser
- the page or grid library involved (AG Grid, MUI, Handsontable, a plain `<table>`, …), or a public URL that shows the problem
- what you expected and what you got; a screenshot of the result helps a lot

Security problems go through the [security policy](SECURITY.md), not public issues.

## Suggest a feature

Open a [feature request](https://github.com/Andrei21XD/gridshot/issues/new?template=feature_request.yml) and describe the problem first, then the solution you have in mind.

## Run it from source

1. Clone the repository.
2. Open `chrome://extensions` (or `edge://extensions`) and enable **Developer mode**.
3. Click **Load unpacked** and select the `extension` folder.
4. After a change, click the reload icon on the Gridshot card and reload the page you test on.

There is no build step and no dependencies: the extension is plain JavaScript, HTML and CSS.

## Pull requests

- Keep each pull request to one change, and open an issue first for anything large.
- Follow the style of the surrounding code; don't add libraries.
- Test on at least one page with a scrollable grid and one plain page, in Chrome or Edge.
- Gridshot must keep working fully offline: no network requests, analytics or remote code (see the [privacy policy](docs/privacy.md)).

By contributing you agree that your contribution is licensed under the [MIT License](LICENSE) and that you follow the [Code of Conduct](CODE_OF_CONDUCT.md).
