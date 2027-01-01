import { LinkExtractor } from "../../src/utils/link-extractor";
import { FilterUtils } from "../../src/utils/filter-utils";
import { HeaderHierarchy } from "../../src/utils/header-hierarchy";
import { ExportService } from "../../src/utils/export-service";
import { Platform, TFile } from "obsidian";
import fs from "fs/promises";
import os from "os";
import path from "path";

describe("FileUtils", () => {
	describe("getLinkedPaths", () => {
		it("keeps literal percent signs without losing later links", () => {
			const content = "[stats](100%.md#total) ![plot](my%20plot.png)";
			const paths = ["100%.md", "my plot.png"];
			expect(LinkExtractor.getLinkedPaths(content)).toEqual(paths);
			const links = LinkExtractor.extractLinksFromContent(content);
			expect(links.map((link) => link.linkText)).toEqual(paths);
		});

		it("decodes valid escapes in a link that also has a literal percent sign", () => {
			const content =
				"[a](100% done%20v2.md#top) ![b](50%25%20off.png) [c](a%2.md)";
			const paths = ["100% done v2.md", "50% off.png", "a%2.md"];
			expect(LinkExtractor.getLinkedPaths(content)).toEqual(paths);
			const links = LinkExtractor.extractLinksFromContent(content);
			expect(links.map((link) => link.linkText)).toEqual(paths);
			expect(links.map((link) => link.position)).toEqual([
				0,
				content.indexOf("!["),
				content.indexOf("[c]"),
			]);
		});

		it("should extract standard markdown links", () => {
			const content = "[[Note 1]] and [[Note 2]]";
			const result = LinkExtractor.getLinkedPaths(content);
			expect(result).toEqual(["Note 1", "Note 2"]);
		});

		it("should extract embedded links", () => {
			const content = "![[Image.png]]";
			const result = LinkExtractor.getLinkedPaths(content);
			expect(result).toEqual(["Image.png"]);
		});

		it("should handle links with display text", () => {
			const content = "[[Note 1|My Note]]";
			const result = LinkExtractor.getLinkedPaths(content);
			expect(result).toEqual(["Note 1"]);
		});

		it("should handle WikiLink anchors correctly", () => {
			const content = "[[Note#Section]]";
			const result = LinkExtractor.getLinkedPaths(content);
			expect(result).toEqual(["Note"]);
		});

		it("should handle WikiLink anchors with formatting and aliases", () => {
			const content =
				"[[Procedural type of info#**Definition**|Procedural]]";
			const result = LinkExtractor.getLinkedPaths(content);
			expect(result).toEqual(["Procedural type of info"]);
		});

		it("should handle PDF links with fragments correctly", () => {
			const content = "[[Document.pdf#page=1]]";
			const result = LinkExtractor.getLinkedPaths(content);
			expect(result).toEqual(["Document.pdf"]);
		});

		it("should handle angle bracket syntax for paths with spaces", () => {
			const content = "![My Image](<../Imgs/image with spaces.png>)";
			const result = LinkExtractor.getLinkedPaths(content);
			expect(result).toEqual(["../Imgs/image with spaces.png"]);
		});

		it("should handle angle bracket syntax for markdown links", () => {
			const content = "[Link](<path/to/file with spaces.md>)";
			const result = LinkExtractor.getLinkedPaths(content);
			expect(result).toEqual(["path/to/file with spaces.md"]);
		});

		it("should collapse a link and an embed of the same file into one path", () => {
			const content = "[[Note]] ![[Note]] [t](a.md) ![i](a.md)";
			const result = LinkExtractor.getLinkedPaths(content);
			expect(result).toEqual(["Note", "a.md"]);
		});

		it("should return unique paths", () => {
			const content = "[[Note 1]] and [[Note 1]]";
			const result = LinkExtractor.getLinkedPaths(content);
			expect(result).toEqual(["Note 1"]);
		});
	});

	describe("extractCanvasLinks", () => {
		it("should extract file nodes", () => {
			const content = JSON.stringify({
				nodes: [
					{ type: "file", file: "image.png" },
					{ type: "file", file: "note.md" },
				],
			});
			const result = LinkExtractor.extractCanvasLinks(content);
			expect(result).toContain("image.png");
			expect(result).toContain("note.md");
		});

		it("should extract links from text nodes", () => {
			const content = JSON.stringify({
				nodes: [
					{
						type: "text",
						text: "Check [[wiki-link]] and [md-link](file.md)",
					},
				],
			});
			const result = LinkExtractor.extractCanvasLinks(content);
			expect(result).toContain("wiki-link");
			expect(result).toContain("file.md");
		});

		it("should handle mixed nodes", () => {
			const content = JSON.stringify({
				nodes: [
					{ type: "file", file: "image.png" },
					{ type: "text", text: "[[note]]" },
				],
			});
			const result = LinkExtractor.extractCanvasLinks(content);
			expect(result).toHaveLength(2);
			expect(result).toContain("image.png");
			expect(result).toContain("note");
		});

		it("should return empty array for invalid json", () => {
			const result = LinkExtractor.extractCanvasLinks("invalid json");
			expect(result).toEqual([]);
		});

		it("should return empty array if no nodes", () => {
			const result = LinkExtractor.extractCanvasLinks("{}");
			expect(result).toEqual([]);
		});
	});

	describe("matchesIgnore", () => {
		it("should match exact tags", () => {
			expect(FilterUtils.matchesIgnore("#private", ["#private"])).toBe(
				true,
			);
			expect(FilterUtils.matchesIgnore("#public", ["#private"])).toBe(
				false,
			);
		});

		it("should match wildcard patterns", () => {
			expect(
				FilterUtils.matchesIgnore("#personal/journal", ["#personal/*"]),
			).toBe(true);
			expect(
				FilterUtils.matchesIgnore("#personal", ["#personal/*"]),
			).toBe(true);
			expect(
				FilterUtils.matchesIgnore("#work/project", ["#personal/*"]),
			).toBe(false);
		});
	});
});

describe("ExportService", () => {
	describe("showDirectoryPicker", () => {
		const originalWindow = global.window;
		const originalDesktopApp = Platform.isDesktopApp;

		afterEach(() => {
			global.window = originalWindow;
			Platform.isDesktopApp = originalDesktopApp;
			jest.restoreAllMocks();
		});

		it("should reuse an in-flight File System Access directory picker request", async () => {
			const directoryHandle = { kind: "directory", name: "export" };
			let resolvePicker: (value: unknown) => void;
			const pickerPromise = new Promise((resolve) => {
				resolvePicker = resolve;
			});
			const showDirectoryPicker = jest.fn(() => pickerPromise);
			global.window = { showDirectoryPicker } as unknown as Window &
				typeof globalThis;

			const service = new ExportService({} as any);
			const firstRequest = service.showDirectoryPicker();
			const secondRequest = service.showDirectoryPicker();

			expect(showDirectoryPicker).toHaveBeenCalledTimes(1);

			resolvePicker!(directoryHandle);
			await expect(firstRequest).resolves.toEqual({
				type: "file-system-access",
				handle: directoryHandle,
			});
			await expect(secondRequest).resolves.toEqual({
				type: "file-system-access",
				handle: directoryHandle,
			});
		});

		it("should use Electron's native directory picker on desktop", async () => {
			Platform.isDesktopApp = true;
			const showOpenDialog = jest.fn().mockResolvedValue({
				canceled: false,
				filePaths: ["/tmp/export-target"],
			});
			jest.spyOn(
				ExportService.prototype as any,
				"getElectronDialog",
			).mockReturnValue({ showOpenDialog });
			global.window = {} as Window & typeof globalThis;

			const service = new ExportService({} as any);

			await expect(service.showDirectoryPicker()).resolves.toEqual({
				type: "local",
				path: "/tmp/export-target",
			});
			expect(showOpenDialog).toHaveBeenCalledWith({
				properties: ["openDirectory", "createDirectory"],
			});
		});

		it("should show a notice and return null when on desktop but Electron dialog is unavailable", async () => {
			Platform.isDesktopApp = true;
			jest.spyOn(
				ExportService.prototype as any,
				"getElectronDialog",
			).mockReturnValue(null);
			global.window = {} as Window & typeof globalThis;

			const noticeMock = jest.fn();
			jest.mock("obsidian", () => ({
				...jest.requireActual("obsidian"),
				Notice: noticeMock,
			}));

			const service = new ExportService({} as any);
			const result = await service.showDirectoryPicker();

			expect(result).toBeNull();
		});

		it("should reuse an in-flight Electron directory picker request", async () => {
			Platform.isDesktopApp = true;
			let resolvePicker: (value: unknown) => void;
			const pickerPromise = new Promise((resolve) => {
				resolvePicker = resolve;
			});
			const showOpenDialog = jest.fn(() => pickerPromise);
			jest.spyOn(
				ExportService.prototype as any,
				"getElectronDialog",
			).mockReturnValue({ showOpenDialog });
			global.window = {} as Window & typeof globalThis;

			const service = new ExportService({} as any);
			const firstRequest = service.showDirectoryPicker();
			const secondRequest = service.showDirectoryPicker();

			expect(showOpenDialog).toHaveBeenCalledTimes(1);

			resolvePicker!({
				canceled: false,
				filePaths: ["/tmp/export-target"],
			});
			await expect(firstRequest).resolves.toEqual({
				type: "local",
				path: "/tmp/export-target",
			});
			await expect(secondRequest).resolves.toEqual({
				type: "local",
				path: "/tmp/export-target",
			});
		});
	});

	describe("exportFiles", () => {
		let tempDir: string;

		afterEach(async () => {
			if (tempDir) {
				await fs.rm(tempDir, { recursive: true, force: true });
			}
			jest.restoreAllMocks();
		});

		it("should write exported files to a local desktop path", async () => {
			tempDir = await fs.mkdtemp(
				path.join(os.tmpdir(), "linked-note-exporter-"),
			);
			const file = new TFile();
			file.path = "Folder/Note.md";
			file.name = "Note.md";
			file.extension = "md";
			const app = {
				vault: {
					read: jest.fn().mockResolvedValue("# Note"),
				},
			};

			const service = new ExportService(app as any);
			await service.exportFiles(
				[file],
				{ type: "local", path: tempDir },
				{ keepFolderStructure: true },
			);

			await expect(
				fs.readFile(path.join(tempDir, "Folder", "Note.md"), "utf8"),
			).resolves.toBe("# Note");
		});

		it("should write ZIP exports to a local desktop path", async () => {
			tempDir = await fs.mkdtemp(
				path.join(os.tmpdir(), "linked-note-exporter-"),
			);
			const file = new TFile();
			file.path = "Note.md";
			file.name = "Note.md";
			file.extension = "md";
			const app = {
				vault: {
					read: jest.fn().mockResolvedValue("# Note"),
				},
			};

			const service = new ExportService(app as any);
			await service.exportFiles(
				[file],
				{ type: "local", path: tempDir },
				{ createZip: true },
			);

			const zipStat = await fs.stat(path.join(tempDir, "export.zip"));
			expect(zipStat.size).toBeGreaterThan(0);
		});
	});
});

describe("sanitizeHeaderPath", () => {
	it("should remove markdown headers", () => {
		const result = HeaderHierarchy.sanitizeHeaderPath([
			"# Header 1",
			"## Header 2",
		]);
		expect(result).toBe("Header 1/Header 2");
	});

	it("should replace invalid characters", () => {
		const result = HeaderHierarchy.sanitizeHeaderPath([
			"Header/With/Slashes",
			"Header:With:Colons",
		]);
		expect(result).toBe("Header With Slashes/Header With Colons");
	});

	it("should trim and collapse spaces", () => {
		const result = HeaderHierarchy.sanitizeHeaderPath(["  Header   1  "]);
		expect(result).toBe("Header 1");
	});

	it("should turn '.' and '..' into Untitled so they never climb folders", () => {
		const result = HeaderHierarchy.sanitizeHeaderPath([".", "..", " .. "]);
		expect(result).toBe("Untitled/Untitled/Untitled");
	});
});

describe("parseList", () => {
	it("should split, trim and drop empty entries", () => {
		expect(
			FilterUtils.parseList(" Templates, Archive ,, #draft ,"),
		).toEqual(["Templates", "Archive", "#draft"]);
	});

	it("should return an empty list for empty or missing input", () => {
		expect(FilterUtils.parseList("")).toEqual([]);
		expect(FilterUtils.parseList("  ,  ")).toEqual([]);
		expect(FilterUtils.parseList(undefined)).toEqual([]);
	});
});

describe("normalizeTags", () => {
	it("should handle undefined", () => {
		expect(FilterUtils.normalizeTags(undefined)).toEqual([]);
	});

	it("should handle single string", () => {
		expect(FilterUtils.normalizeTags("tag1")).toEqual(["#tag1"]);
		expect(FilterUtils.normalizeTags("#tag1")).toEqual(["#tag1"]);
	});

	it("should handle array of strings", () => {
		expect(FilterUtils.normalizeTags(["tag1", "#tag2"])).toEqual([
			"#tag1",
			"#tag2",
		]);
	});
});

describe("isPathIgnored", () => {
	it("should match ignored folders", () => {
		expect(
			FilterUtils.isPathIgnored("ignored/folder/file.md", [
				"ignored/folder",
			]),
		).toBeTruthy();
	});

	it("should not match partial folder names", () => {
		expect(
			FilterUtils.isPathIgnored("ignored_folder_like/file.md", [
				"ignored_folder",
			]),
		).toBeFalsy();
	});

	it("should return false for non-matching paths", () => {
		expect(
			FilterUtils.isPathIgnored("valid/folder/file.md", ["ignored"]),
		).toBeFalsy();
	});
});

describe("extractLinksFromContent", () => {
	it("should extract correct link text and position", () => {
		const content = "Start [[Link]] End";
		const result = LinkExtractor.extractLinksFromContent(content);
		expect(result).toHaveLength(1);
		expect(result[0].linkText).toBe("Link");
		expect(result[0].position).toBe(6);
	});

	it("should handle WikiLink anchors in extractLinksFromContent", () => {
		const content = "[[Note#Section]]";
		const result = LinkExtractor.extractLinksFromContent(content);
		expect(result[0].linkText).toBe("Note");
	});

	it("should handle multiple links", () => {
		const content = "[[Link1]] [[Link2]]";
		const result = LinkExtractor.extractLinksFromContent(content);
		expect(result).toHaveLength(2);
		expect(result[0].linkText).toBe("Link1");
		expect(result[1].linkText).toBe("Link2");
	});

	it("should clean link text", () => {
		const content = "[[Link|Alias]] [[Page#Header]]";
		const result = LinkExtractor.extractLinksFromContent(content);
		expect(result[0].linkText).toBe("Link");
		expect(result[1].linkText).toBe("Page");
	});
	it("should extract standard markdown links", () => {
		const content = "Text [Link](File.md) more text";
		const result = LinkExtractor.extractLinksFromContent(content);
		expect(result).toHaveLength(1);
		expect(result[0].linkText).toBe("File.md");
	});

	it("should handle standard markdown link anchors in extractLinksFromContent", () => {
		const content = "[Note](Note.md#Section)";
		const result = LinkExtractor.extractLinksFromContent(content);
		expect(result[0].linkText).toBe("Note.md");
	});

	it("should extract mixed links sorted by position", () => {
		const content = "[[Wiki]] then [MD](File.md)";
		const result = LinkExtractor.extractLinksFromContent(content);
		expect(result).toHaveLength(2);
		expect(result[0].linkText).toBe("Wiki");
		expect(result[1].linkText).toBe("File.md");
	});

	it("should ignore external markdown links", () => {
		const content =
			"[Google](https://google.com) and [Custom](ethis://test)";
		const result = LinkExtractor.extractLinksFromContent(content);
		expect(result).toHaveLength(0);
	});

	it("should handle angle bracket syntax in extractLinksFromContent", () => {
		const content = "![Image](<path/to/image with spaces.png>)";
		const result = LinkExtractor.extractLinksFromContent(content);
		expect(result).toHaveLength(1);
		expect(result[0].linkText).toBe("path/to/image with spaces.png");
	});

	it("should extract standard markdown links", () => {
		const content =
			"Check [Note 1](Note%201.md) and [Note 2](path/to/Note%202.md)";
		const result = LinkExtractor.getLinkedPaths(content);
		expect(result).toContain("Note 1.md");
		expect(result).toContain("path/to/Note 2.md");
	});

	it("should extract standard image embeds", () => {
		const content = "![Image](img.png)";
		const result = LinkExtractor.getLinkedPaths(content);
		expect(result).toContain("img.png");
	});

	it("should ignore external links", () => {
		const content =
			"[External](https://example.com) and [FTP](ftp://server) and [Custom](ethis://test)";
		const result = LinkExtractor.getLinkedPaths(content);
		expect(result.length).toBe(0);
	});

	it("should handle standard markdown link anchors in getLinkedPaths", () => {
		const content = "[Note](Note.md#Section)";
		const result = LinkExtractor.getLinkedPaths(content);
		expect(result).toContain("Note.md");
	});

	it("should ignore local anchors in markdown links", () => {
		const content = "[Link](Note.md#header)";
		const result = LinkExtractor.getLinkedPaths(content);
		expect(result).toContain("Note.md");
	});
});

describe("getHeaderPathAtPosition", () => {
	it("should return correct path", () => {
		const headings = [
			{
				level: 1,
				heading: "Title",
				position: {
					start: { offset: 0, line: 0, col: 0 },
					end: { offset: 0, line: 0, col: 0 },
				},
			},
			{
				level: 2,
				heading: "Section",
				position: {
					start: { offset: 50, line: 0, col: 0 },
					end: { offset: 50, line: 0, col: 0 },
				},
			},
		];
		expect(
			HeaderHierarchy.getHeaderPathAtPosition(100, headings, "File"),
		).toEqual(["Title", "Section"]);
	});

	it("should respect hierarchy nesting", () => {
		const headings = [
			{
				level: 1,
				heading: "H1",
				position: {
					start: { offset: 0, line: 0, col: 0 },
					end: { offset: 0, line: 0, col: 0 },
				},
			},
			{
				level: 2,
				heading: "H2-A",
				position: {
					start: { offset: 20, line: 0, col: 0 },
					end: { offset: 20, line: 0, col: 0 },
				},
			},
			{
				level: 2,
				heading: "H2-B",
				position: {
					start: { offset: 40, line: 0, col: 0 },
					end: { offset: 40, line: 0, col: 0 },
				},
			},
			{
				level: 3,
				heading: "H3",
				position: {
					start: { offset: 60, line: 0, col: 0 },
					end: { offset: 60, line: 0, col: 0 },
				},
			},
		];
		expect(
			HeaderHierarchy.getHeaderPathAtPosition(70, headings, "File"),
		).toEqual(["H1", "H2-B", "H3"]);
	});

	it("should skip H1 if it matches filename", () => {
		const headings = [
			{
				level: 1,
				heading: "My Note",
				position: {
					start: { offset: 0, line: 0, col: 0 },
					end: { offset: 0, line: 0, col: 0 },
				},
			},
			{
				level: 2,
				heading: "Section",
				position: {
					start: { offset: 50, line: 0, col: 0 },
					end: { offset: 50, line: 0, col: 0 },
				},
			},
		];
		expect(
			HeaderHierarchy.getHeaderPathAtPosition(100, headings, "My Note"),
		).toEqual(["Section"]);
	});
});

describe("getFileTags", () => {
	const mockApp = {
		metadataCache: {
			getFileCache: jest.fn(),
		},
	};

	it("should return empty array if no cache", () => {
		mockApp.metadataCache.getFileCache.mockReturnValue(null);
		expect(FilterUtils.getFileTags(new TFile(), mockApp as any)).toEqual(
			[],
		);
	});

	it("should extract frontmatter and inline tags", () => {
		mockApp.metadataCache.getFileCache.mockReturnValue({
			frontmatter: { tags: ["#front"] },
			tags: [{ tag: "#inline" }],
		});
		const result = FilterUtils.getFileTags(new TFile(), mockApp as any);
		expect(result).toContain("#front");
		expect(result).toContain("#inline");
	});
});

describe("shouldExcludeFile", () => {
	const mockApp = {
		metadataCache: {
			getFileCache: jest.fn(),
		},
	};

	it("should exclude by folder", () => {
		const file = new TFile();
		file.path = "ignored/folder/file.md";
		const result = FilterUtils.shouldExcludeFile(
			file,
			mockApp as any,
			["ignored/folder"],
			[],
		);
		expect(result).toBeTruthy();
		expect(result).toContain("Folder path matches");
	});

	it("should exclude by tag", () => {
		const file = new TFile();
		file.path = "notes/file.md";
		mockApp.metadataCache.getFileCache.mockReturnValue({
			frontmatter: { tags: ["#ignore"] },
		});

		const result = FilterUtils.shouldExcludeFile(
			file,
			mockApp as any,
			[],
			["#ignore"],
		);
		expect(result).toBeTruthy();
		expect(result).toContain("Tag matches");
	});

	it("should not exclude valid files", () => {
		const file = new TFile();
		file.path = "notes/file.md";
		mockApp.metadataCache.getFileCache.mockReturnValue({
			frontmatter: { tags: ["#keep"] },
		});

		const result = FilterUtils.shouldExcludeFile(
			file,
			mockApp as any,
			[],
			["#ignore"],
		);
		expect(result).toBeFalsy();
	});
});

describe("getExportPathsForFile", () => {
	function makeNote() {
		const file = new TFile();
		file.name = "note.md";
		file.path = "note.md";
		return file;
	}

	it("should return the source folder path if no headers", () => {
		const result = HeaderHierarchy.getExportPathsForFile(
			makeNote(),
			new Map(),
			"Source",
		);
		expect(result).toEqual(["Source/note.md"]);
	});

	it("should return paths under nested headers", () => {
		const headerMap = new Map();
		headerMap.set("note.md", [["H1", "H2"]]);

		const result = HeaderHierarchy.getExportPathsForFile(
			makeNote(),
			headerMap,
			"Source",
		);
		expect(result).toEqual(["Source/H1/H2/note.md"]);
	});

	it("should not leave an empty segment for a link before the first heading", () => {
		const headerMap = new Map();
		headerMap.set("note.md", [[], ["H1"]]);

		const result = HeaderHierarchy.getExportPathsForFile(
			makeNote(),
			headerMap,
			"Source",
		);
		expect(result).toEqual(["Source/note.md", "Source/H1/note.md"]);
	});

	it("should return one path per header the file appears under", () => {
		const headerMap = new Map();
		headerMap.set("note.md", [["H1"], ["H2"]]);

		const result = HeaderHierarchy.getExportPathsForFile(
			makeNote(),
			headerMap,
			"Source",
		);
		expect(result).toEqual(["Source/H1/note.md", "Source/H2/note.md"]);
	});
});

describe("buildHeaderHierarchyAsync", () => {
	const mockApp = {
		metadataCache: {
			getFileCache: jest.fn(),
			getFirstLinkpathDest: jest.fn(),
		},
		vault: {
			read: jest.fn(),
		},
	};

	const sourceFile = new TFile();
	sourceFile.path = "source.md";
	sourceFile.basename = "source";
	sourceFile.name = "source.md";

	const linkedFile = new TFile();
	linkedFile.path = "linked.md";
	linkedFile.basename = "linked";
	linkedFile.name = "linked.md";

	const childFile = new TFile();
	childFile.path = "child.md";
	childFile.basename = "child";
	childFile.name = "child.md";

	beforeEach(() => {
		jest.clearAllMocks();
	});

	it("should return empty map if no cache or headings", async () => {
		mockApp.metadataCache.getFileCache.mockReturnValue(null);
		const result = await HeaderHierarchy.buildHeaderHierarchyAsync(
			sourceFile,
			mockApp as any,
			[],
			new Map(),
			new Map(),
		);
		expect(result.size).toBe(0);
	});

	it("should return empty map if no links in content", async () => {
		mockApp.metadataCache.getFileCache.mockReturnValue({ headings: [] });
		mockApp.vault.read.mockResolvedValue("No links here");

		const result = await HeaderHierarchy.buildHeaderHierarchyAsync(
			sourceFile,
			mockApp as any,
			[],
			new Map(),
			new Map(),
		);
		expect(result.size).toBe(0);
	});

	it("should map linked file to header path", async () => {
		mockApp.metadataCache.getFileCache.mockReturnValue({
			headings: [
				{
					level: 1,
					heading: "Section 1",
					position: {
						start: { offset: 0, line: 0, col: 0 },
						end: { offset: 0, line: 0, col: 0 },
					},
				},
			],
		});
		mockApp.vault.read.mockResolvedValue("Some text \n\n [[linked]]");
		mockApp.metadataCache.getFirstLinkpathDest.mockReturnValue(linkedFile);

		const result = await HeaderHierarchy.buildHeaderHierarchyAsync(
			sourceFile,
			mockApp as any,
			[],
			new Map(),
			new Map(),
		);

		expect(result.has("linked.md")).toBeTruthy();
		expect(result.get("linked.md")).toEqual([["Section 1"]]);
	});

	it("should propagate header context to child files", async () => {
		// Setup source file with link to 'linked.md' under 'Section 1'
		mockApp.metadataCache.getFileCache.mockReturnValue({
			headings: [
				{
					level: 1,
					heading: "Section 1",
					position: {
						start: { offset: 0, line: 0, col: 0 },
						end: { offset: 0, line: 0, col: 0 },
					},
				},
			],
		});
		mockApp.vault.read.mockResolvedValue("\n\n[[linked]]");
		mockApp.metadataCache.getFirstLinkpathDest.mockReturnValue(linkedFile);

		// Setup parent map: linked.md is parent of child.md
		const parentMap = new Map();
		parentMap.set("child.md", new Set(["linked.md"]));

		// Setup depth map
		const depthMap = new Map();
		depthMap.set("linked.md", 1);
		depthMap.set("child.md", 2);

		const files = [linkedFile, childFile];

		const result = await HeaderHierarchy.buildHeaderHierarchyAsync(
			sourceFile,
			mockApp as any,
			files,
			parentMap,
			depthMap,
		);

		// Check direct link
		expect(result.get("linked.md")).toEqual([["Section 1"]]);

		// Check propagated link (child should inherit from parent)
		expect(result.get("child.md")).toEqual([["Section 1"]]);
	});
});

describe("getBacklinks", () => {
	const targetFile = new TFile();
	targetFile.path = "target.md";
	targetFile.name = "target.md";

	const backlinkFile = new TFile();
	backlinkFile.path = "backlink.md";
	backlinkFile.name = "backlink.md";

	const anotherFile = new TFile();
	anotherFile.path = "another.md";
	anotherFile.name = "another.md";

	it("should return files that link to the given file", () => {
		const mockApp = {
			metadataCache: {
				resolvedLinks: {
					"backlink.md": { "target.md": 1 },
					"another.md": { "other.md": 1 },
				},
			},
			vault: {
				getAbstractFileByPath: jest.fn((path: string) => {
					if (path === "backlink.md") return backlinkFile;
					return null;
				}),
			},
		};

		const result = LinkExtractor.getBacklinks(targetFile, mockApp as any);
		expect(result).toHaveLength(1);
		expect(result[0]).toBe(backlinkFile);
	});

	it("should return empty array if no backlinks", () => {
		const mockApp = {
			metadataCache: {
				resolvedLinks: {
					"other.md": { "unrelated.md": 1 },
				},
			},
			vault: {
				getAbstractFileByPath: jest.fn(),
			},
		};

		const result = LinkExtractor.getBacklinks(targetFile, mockApp as any);
		expect(result).toHaveLength(0);
	});

	it("should return multiple backlinks", () => {
		const mockApp = {
			metadataCache: {
				resolvedLinks: {
					"backlink.md": { "target.md": 1 },
					"another.md": { "target.md": 2 },
				},
			},
			vault: {
				getAbstractFileByPath: jest.fn((path: string) => {
					if (path === "backlink.md") return backlinkFile;
					if (path === "another.md") return anotherFile;
					return null;
				}),
			},
		};

		const result = LinkExtractor.getBacklinks(targetFile, mockApp as any);
		expect(result).toHaveLength(2);
		expect(result).toContain(backlinkFile);
		expect(result).toContain(anotherFile);
	});
});
