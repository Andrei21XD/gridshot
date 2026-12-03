const NAMES = {
  'capture-full': 'Entire scroll area', 'capture-horizontal': 'Horizontal', 'capture-vertical': 'Vertical',
  'capture-visible': 'Visible area', 'capture-element': 'Element', 'export-table': 'Export table',
};
const keys = s => s.split('+').map(k => `<kbd>${k}</kbd>`).join('+');

// Show the shortcuts the user actually has, not the defaults.
const cmds = await chrome.commands?.getAll().catch(() => null);
if (cmds) {
  const rows = cmds.filter(c => NAMES[c.name]).map(c =>
    `<tr><td>${NAMES[c.name]}</td><td>${c.shortcut ? keys(c.shortcut) : '<span class="muted">not set</span>'}</td></tr>`);
  document.querySelector('#cmds').innerHTML = rows.join('');
}

document.querySelector('#shortcuts').addEventListener('click', e => {
  e.preventDefault();
  chrome.tabs.create({ url: 'chrome://extensions/shortcuts' });
});
