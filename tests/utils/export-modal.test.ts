import { Notice, TFile } from "obsidian";
import { ExportConfirmationModal } from "../../src/ui/ExportConfirmationModal";
import { HeaderHierarchy } from "../../src/utils/header-hierarchy";

const TARGET = { type: "local", path: "/tmp/out" } as const;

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

interface ModalOptions {
	linkDepth: number;
	headerGroups: boolean;
	keepFolders?: boolean;
	zip?: boolean;
	pickDirectory?: () => Promise<any>;
}

/**
 * Build a modal over an in-memory vault so the real traversal and export
 * click run, without the Obsidian UI.
 */
function createModal(notes: Record<string, string>, options: ModalOptions) {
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

	const resolve = jest.fn();
	const source = files.get("source.md")!;
	const modal: any = new ExportConfirmationModal(
		app as any,
		source,
		options.zip ?? false,
		options.keepFolders ?? false,
		options.headerGroups,
		resolve,
		plugin as any,
		{} as any,
	);

	// The settings UI is not rendered in unit tests; stand in for its toggles
	modal.settingsSection.zipToggle = { checked: options.zip ?? false };
	modal.settingsSection.keepFolderStructureToggle = { checked: false };
	modal.settingsSection.useHeaderHierarchyToggle = {
		checked: options.headerGroups,
	};
	modal.exportService = {
		showDirectoryPicker: jest.fn(
			options.pickDirectory ?? (async () => TARGET),
		),
	};
	modal.contentEl = { empty: jest.fn() };
	// Closing the real modal calls onClose
	modal.close = jest.fn(() => modal.onClose());

	/** Click Export and return what the modal resolved with */
	const exportResult = async () => {
		await modal.handleExportClick();
		return resolve.mock.calls[0][0];
	};

	return { modal, files, resolve, exportResult };
}

function exportPaths(
	headerMap: Map<string, string[][]>,
	files: Map<string, TFile>,
	path: string,
) {
	return HeaderHierarchy.getExportPathsForFile(
		files.get(path)!,
		headerMap,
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
			const { modal, files, exportResult } = createModal(chain, {
				linkDepth: 3,
				headerGroups: true,
			});
			await modal.recalculateFiles();

			const { headerMap } = await exportResult();

			expect(headerMap.get("a.md")).toEqual([["Section A"]]);
			expect(headerMap.get("b.md")).toEqual([["Section A"]]);
			expect(headerMap.get("c.md")).toEqual([["Section A"]]);
			expect(headerMap.get("x.md")).toEqual([["Section B"]]);

			expect(exportPaths(headerMap, files, "c.md")).toEqual([
				"source/Section A/c.md",
			]);
			expect(exportPaths(headerMap, files, "x.md")).toEqual([
				"source/Section B/x.md",
			]);
		});

		it("leaves the source note at the root of the export", async () => {
			const { modal, files, exportResult } = createModal(chain, {
				linkDepth: 3,
				headerGroups: true,
			});
			await modal.recalculateFiles();

			const { headerMap } = await exportResult();

			expect(headerMap.has("source.md")).toBe(false);
			expect(exportPaths(headerMap, files, "source.md")).toEqual([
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
			const { modal, exportResult } = createModal(notes, {
				linkDepth: 2,
				headerGroups: true,
			});
			await modal.recalculateFiles();

			const { headerMap } = await exportResult();

			expect(modal.parentMap.get("shared.md")).toEqual(new Set(["a.md"]));
			expect(headerMap.get("shared.md")).toEqual([["Section A"]]);
		});

		it("keeps a note linked directly from the source in its own section", async () => {
			// d is reached first through a (Section A), but the source links it
			// directly under Section B, which wins
			const notes = {
				"source.md": "# Section A\n[[a]]\n# Section B\n[[d]]\n",
				"a.md": "[[d]]",
				"d.md": "end",
			};
			const { modal, exportResult } = createModal(notes, {
				linkDepth: 2,
				headerGroups: true,
			});
			await modal.recalculateFiles();

			const { headerMap } = await exportResult();

			expect(headerMap.get("d.md")).toEqual([["Section B"]]);
			expect(headerMap.get("a.md")).toEqual([["Section A"]]);
		});

		it("builds no header map when header grouping is off", async () => {
			const { modal, exportResult } = createModal(chain, {
				linkDepth: 3,
				headerGroups: false,
			});
			await modal.recalculateFiles();

			const { headerMap } = await exportResult();

			expect(headerMap.size).toBe(0);
		});

		it("uses the files and depth chosen at the time of export", async () => {
			const { modal, exportResult } = createModal(chain, {
				linkDepth: 3,
				headerGroups: true,
			});
			await modal.recalculateFiles();
			modal.settingsSection["context"].currentLinkDepth = 1;
			await modal.recalculateFiles();

			const { headerMap } = await exportResult();

			expect(headerMap.get("a.md")).toEqual([["Section A"]]);
			expect(headerMap.has("b.md")).toBe(false);
		});
	});
});

describe("ExportConfirmationModal overlapping recalculations", () => {
	const notes = {
		"source.md": "[[a]] [[sub/x]]",
		"a.md": "end",
		"sub/x.md": "end",
	};

	/**
	 * A modal whose first read of a.md waits on `releaseA`, so a recalculation
	 * can be held part way through while another one runs. `heldAtA` settles
	 * once that read has started.
	 */
	function createSlowModal() {
		let releaseA!: () => void;
		const gate = new Promise<void>((resolve) => {
			releaseA = resolve;
		});
		let markHeld!: () => void;
		const heldAtA = new Promise<void>((resolve) => {
			markHeld = resolve;
		});
		const { modal, files } = createModal(notes, {
			linkDepth: 1,
			headerGroups: false,
		});
		let aReads = 0;
		modal.plugin.app.vault.read.mockImplementation(async (file: TFile) => {
			if (file.path === "a.md" && aReads++ === 0) {
				markHeld();
				await gate;
			}
			return notes[file.path as keyof typeof notes];
		});
		modal.settingsSection.ignoreFoldersInput = { value: "" };
		return { modal, files, releaseA, heldAtA };
	}

	it("keeps the newest result when an older recalculation finishes last", async () => {
		const { modal, releaseA, heldAtA } = createSlowModal();

		// Starts with nothing ignored, then stalls reading a.md
		const older = modal.recalculateFiles();
		await heldAtA;
		// The user then ignores the sub folder and a newer run completes
		modal.settingsSection.ignoreFoldersInput.value = "sub";
		await modal.recalculateFiles();
		expect([...modal.filesToExport.keys()].sort()).toEqual([
			"a.md",
			"source.md",
		]);

		releaseA();
		await older;

		expect([...modal.filesToExport.keys()].sort()).toEqual([
			"a.md",
			"source.md",
		]);
		expect([...modal.filteredFiles.keys()]).toEqual(["sub/x.md"]);
		expect([...modal.depthMap.keys()].sort()).toEqual([
			"a.md",
			"source.md",
			"sub/x.md",
		]);
	});

	it("keeps showing the previous result until a recalculation finishes", async () => {
		const { modal, releaseA } = createSlowModal();
		// Let one run finish first so there is a previous result
		releaseA();
		await modal.recalculateFiles();
		expect([...modal.filesToExport.keys()].sort()).toEqual([
			"a.md",
			"source.md",
			"sub/x.md",
		]);

		// Hold the next run part way through
		let releaseNext!: () => void;
		const gate = new Promise<void>((resolve) => {
			releaseNext = resolve;
		});
		modal.plugin.app.vault.read.mockImplementation(async (file: TFile) => {
			if (file.path === "a.md") await gate;
			return notes[file.path as keyof typeof notes];
		});
		const next = modal.recalculateFiles();

		expect([...modal.filesToExport.keys()].sort()).toEqual([
			"a.md",
			"source.md",
			"sub/x.md",
		]);
		releaseNext();
		await next;
	});
});

describe("ExportConfirmationModal result", () => {
	const notes = { "source.md": "" };

	it("resolves with the chosen options and directory when Export is clicked", async () => {
		const { modal, resolve, exportResult } = createModal(notes, {
			linkDepth: 0,
			headerGroups: true,
			zip: true,
		});

		const result = await exportResult();

		expect(result).toEqual({
			createZip: true,
			keepFolderStructure: false,
			useHeaderHierarchy: true,
			selectedFiles: [],
			headerMap: new Map(),
			target: TARGET,
		});
		// Closing the modal after the export must not overwrite that result
		expect(modal.close).toHaveBeenCalled();
		expect(resolve).toHaveBeenCalledTimes(2);
		expect(resolve.mock.calls[0][0]).not.toBeNull();
	});

	it("resolves null when the modal is closed without exporting", () => {
		const { modal, resolve } = createModal(notes, {
			linkDepth: 0,
			headerGroups: false,
		});

		modal.onClose();

		expect(resolve).toHaveBeenCalledWith(null);
	});

	it("keeps the modal open when the directory picker is cancelled", async () => {
		const { modal, resolve } = createModal(notes, {
			linkDepth: 0,
			headerGroups: false,
			pickDirectory: async () => null,
		});

		await modal.handleExportClick();

		expect(resolve).not.toHaveBeenCalled();
		expect(modal.close).not.toHaveBeenCalled();
	});

	it("keeps the modal open and shows a notice when the picker fails", async () => {
		(Notice as unknown as jest.Mock).mockClear();
		const { modal, resolve } = createModal(notes, {
			linkDepth: 0,
			headerGroups: false,
			pickDirectory: async () => {
				throw new Error("denied");
			},
		});

		await modal.handleExportClick();

		expect(Notice).toHaveBeenCalledWith(
			"Failed to open directory picker: denied",
			5000,
		);
		expect(resolve).not.toHaveBeenCalled();
		expect(modal.close).not.toHaveBeenCalled();
	});
});

describe("ExportConfirmationModal export failure", () => {
	it("keeps the modal open and shows a notice when the header map cannot be built", async () => {
		(Notice as unknown as jest.Mock).mockClear();
		const { modal, resolve } = createModal(
			{ "source.md": "# A\n[[a]]", "a.md": "" },
			{ linkDepth: 1, headerGroups: true },
		);
		modal.buildHeaderMap = jest
			.fn()
			.mockRejectedValue(new Error("read failed"));

		await modal.handleExportClick();

		expect(Notice).toHaveBeenCalledWith("Export failed: read failed", 5000);
		expect(resolve).not.toHaveBeenCalled();
		expect(modal.close).not.toHaveBeenCalled();
	});
});

describe("ExportConfirmationModal initial toggles", () => {
	const notes = { "source.md": "" };

	function initialToggles(settings: {
		keepFolders: boolean;
		headerGroups: boolean;
		zip?: boolean;
	}) {
		const { modal } = createModal(notes, { linkDepth: 0, ...settings });
		const context = modal.settingsSection["context"];
		return {
			zip: context.defaultZipSetting,
			folders: context.defaultkeepFolderStructureSetting,
			headers: context.defaultUseHeaderHierarchy,
		};
	}

	it("starts with the stored values", () => {
		expect(
			initialToggles({
				keepFolders: true,
				headerGroups: false,
				zip: true,
			}),
		).toEqual({ zip: true, folders: true, headers: false });
		expect(
			initialToggles({ keepFolders: false, headerGroups: true }),
		).toEqual({ zip: false, folders: false, headers: true });
		expect(
			initialToggles({ keepFolders: false, headerGroups: false }),
		).toEqual({ zip: false, folders: false, headers: false });
	});

	it("keeps header groups when both folders and header groups were stored", () => {
		expect(
			initialToggles({ keepFolders: true, headerGroups: true }),
		).toEqual({
			zip: false,
			folders: false,
			headers: true,
		});
	});
});
