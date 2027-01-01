# Linked Note Exporter

![Build Status](https://github.com/the-c0d3r/obsidian-linked-note-exporter/actions/workflows/test.yml/badge.svg)
![Obsidian Downloads](https://img.shields.io/badge/dynamic/json?label=downloads&query=$["linked-note-exporter"].downloads&url=https%3A%2F%2Fraw.githubusercontent.com%2Fobsidianmd%2Fobsidian-releases%2Fmaster%2Fcommunity-plugin-stats.json&logo=obsidian&color=%23483699)
![Version](https://img.shields.io/github/v/release/the-c0d3r/obsidian-linked-note-exporter?label=version)
![Min Obsidian](https://img.shields.io/badge/dynamic/json?label=obsidian&query=%24.minAppVersion&url=https%3A%2F%2Fraw.githubusercontent.com%2Fthe-c0d3r%2Fobsidian-linked-note-exporter%2Fmaster%2Fmanifest.json&prefix=%E2%89%A5%20&color=7c3aed)
![License](https://img.shields.io/github/license/the-c0d3r/obsidian-linked-note-exporter)

![Linked Note Exporter banner](assets/banner.png)

This Obsidian plugin helps you share your notes with others.

When you share a simple markdown file, any attachments like images, PDFs, or links to other notes usually break because the files are missing. This plugin solves that by collecting your note and everything connected to it — any attachments or linked notes — into a single folder or ZIP file.

It's great for sharing a complete topic, project, or idea without losing the context.

## How to Use

1.  **Right-click** any note in your file list.
2.  Choose **Export note & related files**.
3.  Click **Export**.

_You can also use the Command Palette: search for "Export note & related files"._

![demo](assets/demo.png)

![demo](assets/demo.gif)

## Features

-   **Complete Package**: Automatically finds and includes every attachment or linked note you've added to your note.
-   **Follows Connections**: If your note links to other notes, it can include those too, so the reader gets the full picture.
-   **Easy Sharing**: Can save everything as a single `.zip` file that you can easily email or send.
-   **Organized**: Keeps your files tidy. You can choose to keep your original folder structure or organize files based on the headers in your document.
-   **Flexible**: Works with both `[[WikiLinks]]` and standard `[Markdown Links](path.md)` links.

## Settings Explained

Here is what the different options do:

-   **Linked Notes Depth**: How far should we look for connections?
    -   `0`: Just export this specific note, nothing else, no attachments.
    -   `1`: Export this note plus any note it links to directly, and any attachments.
    -   `2`: Also include notes linked by _those_ notes (and so on).
-   **Create ZIP Archive**: Wraps everything into a single file (a ZIP). Best for emailing.
-   **Maintain Vault Folders**: Keeps the files in the same folders they are in your Vault.
-   **Organize by Headers**: Moves linked notes into folders named after the section they appear in. For example, if you have a section called "## Research", notes linked there will go into a "Research" folder. Notes found through those notes (link depth 2 and more) go into the same folder as the note that links them.
-   **Include Backlinks**: Also export notes that link _to_ this note (the "What links here" notes).
-   **Ignore Folders/Tags**: Tell the exporter to skip certain files, like your daily journal or private templates.

## Files Outside Your Vault

Exporting means creating files outside your vault, so the plugin writes to the folder you pick when you click **Export**:

-   It only reads notes and attachments from your vault.
-   It only writes inside the folder you choose: the exported notes and attachments, or `export.zip`. It never writes anywhere else, even if a heading or file name looks like a path.
-   On desktop, it uses your system's folder picker and the Node.js file system to write those files.

## Installation

1.  Open Obsidian **Settings**.
2.  Go to **Community Plugins** and turn off "Restricted mode".
3.  Click **Browse** and search for `Linked Note Exporter`.
4.  Click **Install** and then **Enable**.

Or you can click [here](https://obsidian.md/plugins?id=linked-note-exporter) to install.

Requires Obsidian 1.13.0 or newer.

## License & Support

MIT License

If this plugin saved you time (or sanity), consider [buying me a coffee](https://buymeacoffee.com/the.c0d3r).
Your support keeps the updates coming!

## Development

Install dependencies

```bash
npm install --include=dev
```

## Testing

Run end to end test using wdio. It needs Node 22.23.4 or newer 22, Node 24.22.1 or newer 24, or Node 26.12.1 or newer (a requirement of wdio 10).

```bash
npm run test:e2e
```

Expected output:

```bash
...
Linked Note Exporter - Comprehensive Tests
   ✓ Scenario 1: Default Export (Depth 0) - Only Source.md
   ✓ Scenario 2: Depth 1 + Subfolders - Linked files included
   ✓ Scenario 3: Depth 2 - Includes deep links
   ✓ Scenario 4: Ignore Tag - Excludes matching files
   ✓ Scenario 5: Header Hierarchy - Files grouped by headers
   ✓ Scenario 6: ZIP Export - Creates export.zip
   ✓ Scenario 7: Backlinks Toggle - Includes files that link TO source
   ✓ Scenario 8: Ignore Folders - Excludes files in ignored folders
   ✓ Scenario 9: File Deselection - Unchecked files excluded
   ✓ Scenario 10: Canvas File Export - Canvas links followed
   ✓ Scenario 11: Maintain Folders - Subdirectory paths preserved
   ✓ Scenario 12: Embedded Images - Binary attachments exported
   ✓ Scenario 13: Export Cancellation - No files exported
   ✓ Scenario 14: No File Open - Notice shown, no modal
   ✓ Scenario 15: Header Hierarchy Depth 2 - Deep notes inherit the parent's section
   ✓ Scenario 16: Maintain Folders and Header Groups switch each other off
   ✓ Scenario 17: File list shows counts, icons and backlinks
   ✓ Scenario 18: Settings tab shows, saves and resets the settings
18 passing
```

Run unit test

```bash
npm run test:unit
```
