// JSZip only falls back to the lie promise polyfill when Promise is missing, and lie's
// scheduler injects a script element. Obsidian always has a native Promise.
module.exports = Promise;
