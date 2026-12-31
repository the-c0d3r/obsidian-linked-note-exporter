import { TFile } from "obsidian";
import { ExportConfirmationModal } from "../../src/ui/ExportConfirmationModal";
import { HeaderHierarchy } from "../../src/utils/header-hierarchy";

function makeFile(path: string): TFile {
	const file = new TFile();
	file.path = path;
	file.name = path.split("/").pop()!;
	file.extension = file.name.split(".").pop()!;
	file.basename = file.name.replace(/\.[^.]+$/, "");
	return file;
}

/** Headings of a note, with offsets, as Obsidian's metadata cache reports them */
function headingsOf(content: string) {
	const headings: Array<{
		level: number;
		heading: string;
		position: { start: { offset: number } };
	}> = [];
	let offset = 0;
	for (const line of content.split("\n")) {
		const match = line.match(/^(#+)\s+(.*)$/);
		if (match) {
			headings.push({
				level: match[1].length,
				heading: match[2],
				position: { start: { offset } },
			});
		}
		offset += line.length + 1;
	}
	return headings;
}

/**
 * Build a modal over an in-memory vault so the real traversal in
 * recalculateFiles runs, without the Obsidian UI.
 */
function createModal(
	notes: Record<string, string>,
	options: { linkDepth: number; headerGroups: boolean },
) {
	const files = new Map<string, TFile>();
	for (const path of Object.keys(notes)) files.set(path, makeFile(path));

	const app = {
		vault: {
			read: jest.fn(async (file: TFile) => notes[file.path]),
		},
		metadataCache: {
			getFileCache: jest.fn((file: TFile) => ({
				headings: headingsOf(notes[file.path]),
			})),
			getFirstLinkpathDest: jest.fn(
				(link: string) =>
					files.get(link) ?? files.get(`${link}.md`) ?? null,
			),
			resolvedLinks: {},
		},
	};
	const plugin = {
		app,
		settings: {
			linkDepth: options.linkDepth,
			includeBacklinks: false,
			ignoreFolders: [],
			ignoreTags: [],
		},
	};

	const source = files.get("source.md")!;
	const modal: any = new ExportConfirmationModal(
		app as any,
		source,
		false,
		false,
		options.headerGroups,
		jest.fn(),
		plugin as any,
		{} as any,
	);
	// The settings UI is not rendered in unit tests; stand in for the toggle
	modal.settingsSection.useHeaderHierarchyToggle = {
		checked: options.headerGroups,
	};
	return { modal, files };
}

function exportPaths(modal: any, files: Map<string, TFile>, path: string) {
	return HeaderHierarchy.getExportPathsForFile(
		files.get(path)!,
		modal.settingsSection.headerMap,
		true,
		"source",
	);
}

describe("ExportConfirmationModal traversal", () => {
	// source -> a -> b -> c, plus source -> x
	const chain = {
		"source.md": "# Section A\n[[a]]\n# Section B\n[[x]]\n",
		"a.md": "[[b]]",
		"b.md": "[[c]]",
		"c.md": "end",
		"x.md": "end",
	};

	describe("parent and depth tracking", () => {
		it("records the parent and depth of every file it follows", async () => {
			const { modal } = createModal(chain, {
				linkDepth: 3,
				headerGroups: false,
			});

			await modal.recalculateFiles();

			expect(modal.depthMap.get("source.md")).toBe(0);
			expect(modal.depthMap.get("a.md")).toBe(1);
			expect(modal.depthMap.get("b.md")).toBe(2);
			expect(modal.depthMap.get("c.md")).toBe(3);
			expect(modal.depthMap.get("x.md")).toBe(1);

			expect(modal.parentMap.has("source.md")).toBe(false);
			expect(modal.parentMap.get("a.md")).toEqual(new Set(["source.md"]));
			expect(modal.parentMap.get("b.md")).toEqual(new Set(["a.md"]));
			expect(modal.parentMap.get("c.md")).toEqual(new Set(["b.md"]));
			expect(modal.parentMap.get("x.md")).toEqual(new Set(["source.md"]));
		});

		it("does not record files beyond the link depth", async () => {
			const { modal } = createModal(chain, {
				linkDepth: 1,
				headerGroups: false,
			});

			await modal.recalculateFiles();

			expect([...modal.depthMap.keys()].sort()).toEqual([
				"a.md",
				"source.md",
				"x.md",
			]);
			expect(modal.parentMap.has("b.md")).toBe(false);
		});

		it("starts from empty maps on every recalculation", async () => {
			const { modal } = createModal(chain, {
				linkDepth: 3,
				headerGroups: false,
			});
			await modal.recalculateFiles();
			expect(modal.depthMap.has("c.md")).toBe(true);

			modal.settingsSection["context"].currentLinkDepth = 1;
			await modal.recalculateFiles();

			expect(modal.depthMap.has("c.md")).toBe(false);
			expect(modal.parentMap.has("c.md")).toBe(false);
			expect(modal.parentMap.has("b.md")).toBe(false);
		});
	});

	describe("header grouping at depth 2 and beyond", () => {
		it("places a deeper note under the section of the note that links it", async () => {
			const { modal, files } = createModal(chain, {
				linkDepth: 3,
				headerGroups: true,
			});

			await modal.recalculateFiles();

			const headerMap = modal.settingsSection.headerMap;
			expect(headerMap.get("a.md")).toEqual([["Section A"]]);
			expect(headerMap.get("b.md")).toEqual([["Section A"]]);
			expect(headerMap.get("c.md")).toEqual([["Section A"]]);
			expect(headerMap.get("x.md")).toEqual([["Section B"]]);

			expect(exportPaths(modal, files, "c.md")).toEqual([
				"source/Section A/c.md",
			]);
			expect(exportPaths(modal, files, "x.md")).toEqual([
				"source/Section B/x.md",
			]);
		});

		it("leaves the source note at the root of the export", async () => {
			const { modal, files } = createModal(chain, {
				linkDepth: 3,
				headerGroups: true,
			});

			await modal.recalculateFiles();

			expect(modal.settingsSection.headerMap.has("source.md")).toBe(false);
			expect(exportPaths(modal, files, "source.md")).toEqual([
				"source/source.md",
			]);
		});

		it("puts a note reachable from two sections under the first one found", async () => {
			const notes = {
				"source.md": "# Section A\n[[a]]\n# Section B\n[[x]]\n",
				"a.md": "[[shared]]",
				"x.md": "[[shared]]",
				"shared.md": "end",
			};
			const { modal } = createModal(notes, {
				linkDepth: 2,
				headerGroups: true,
			});

			await modal.recalculateFiles();

			expect(modal.parentMap.get("shared.md")).toEqual(new Set(["a.md"]));
			expect(modal.settingsSection.headerMap.get("shared.md")).toEqual([
				["Section A"],
			]);
		});

		it("keeps a note linked directly from the source in its own section", async () => {
			// d is reached first through a (Section A), but the source links it
			// directly under Section B, which wins
			const notes = {
				"source.md": "# Section A\n[[a]]\n# Section B\n[[d]]\n",
				"a.md": "[[d]]",
				"d.md": "end",
			};
			const { modal } = createModal(notes, {
				linkDepth: 2,
				headerGroups: true,
			});

			await modal.recalculateFiles();

			expect(modal.settingsSection.headerMap.get("d.md")).toEqual([
				["Section B"],
			]);
			expect(modal.settingsSection.headerMap.get("a.md")).toEqual([
				["Section A"],
			]);
		});

		it("builds no header map when header grouping is off", async () => {
			const { modal } = createModal(chain, {
				linkDepth: 3,
				headerGroups: false,
			});

			await modal.recalculateFiles();

			expect(modal.settingsSection.headerMap.size).toBe(0);
		});
	});
});
