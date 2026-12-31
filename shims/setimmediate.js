// JSZip loads the setimmediate polyfill, whose fallback injects a script element.
// Obsidian desktop (Electron) already has setImmediate, so a timer fallback is enough.
if (typeof globalThis.setImmediate !== "function") {
	globalThis.setImmediate = (callback, ...args) =>
		setTimeout(callback, 0, ...args);
}
