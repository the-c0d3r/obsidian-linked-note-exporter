import { Notice, TFile } from "obsidian";
import fs from "fs/promises";
import os from "os";
import path from "path";
import JSZip from "jszip";
import { ExportOptions, ExportService } from "../../src/utils/export-service";

function makeFile(filePath: string): TFile {
	const file = new TFile();
	file.path = filePath;
	file.name = filePath.split("/").pop()!;
	file.extension = file.name.split(".").pop()!;
	file.basename = file.name.replace(/\.[^.]+$/, "");
	return file;
}

/** List every file under dir, relative and posix-style, sorted */
async function listFiles(dir: string, base = dir): Promise<string[]> {
	const results: string[] = [];
	for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) {
			results.push(...(await listFiles(full, base)));
		} else {
			results.push(path.relative(base, full).split(path.sep).join("/"));
		}
	}
	return results.sort();
}

describe("ExportService export layout", () => {
	let tempDir: string;
	let contents: Record<string, string>;
	let binaries: Record<string, number[]>;
	let service: ExportService;

	beforeEach(async () => {
		tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "lne-export-"));
		contents = {};
		binaries = {};
		(Notice as unknown as jest.Mock).mockClear();
		const app = {
			vault: {
				read: jest.fn(async (file: TFile) => {
					if (!(file.path in contents)) throw new Error("boom");
					return contents[file.path];
				}),
				readBinary: jest.fn(
					async (file: TFile) =>
						new Uint8Array(binaries[file.path]).buffer,
				),
			},
		};
		service = new ExportService(app as any);
	});

	afterEach(async () => {
		await fs.rm(tempDir, { recursive: true, force: true });
	});

	async function runExport(files: TFile[], options: ExportOptions = {}) {
		await service.exportFiles(
			files,
			{ type: "local", path: tempDir },
			options,
		);
	}

	async function zipEntries(): Promise<string[]> {
		const zip = await JSZip.loadAsync(
			await fs.readFile(path.join(tempDir, "export.zip")),
		);
		return Object.keys(zip.files)
			.filter((name) => !zip.files[name].dir)
			.sort();
	}

	async function zipText(name: string): Promise<string> {
		const zip = await JSZip.loadAsync(
			await fs.readFile(path.join(tempDir, "export.zip")),
		);
		return zip.files[name].async("string");
	}

	describe("writes stay inside the chosen folder", () => {
		it("turns '.' and '..' headings into Untitled folders", async () => {
			const target = path.join(tempDir, "target");
			contents["Note.md"] = "n";

			await service.exportFiles(
				[makeFile("Note.md")],
				{ type: "local", path: target },
				{
					useHeaderHierarchy: true,
					headerMap: new Map([["Note.md", [["..", ".."]]]]),
					sourceFileName: "Source",
				},
			);

			expect(await listFiles(tempDir)).toEqual([
				"target/Source/Untitled/Untitled/Note.md",
			]);
		});

		it("refuses a path that resolves outside the folder", async () => {
			const target = path.join(tempDir, "target");
			await fs.mkdir(target);

			await expect(
				(service as any).writeLocalFile(target, "../escape.md", "x"),
			).rejects.toThrow("outside the export folder");
			expect(await listFiles(tempDir)).toEqual([]);
		});
	});

	describe("plain files", () => {
		it("flattens files into the target by default", async () => {
			contents["Folder/A.md"] = "a";
			contents["B.md"] = "b";

			await runExport([makeFile("Folder/A.md"), makeFile("B.md")]);

			expect(await listFiles(tempDir)).toEqual(["A.md", "B.md"]);
			expect(await fs.readFile(path.join(tempDir, "A.md"), "utf8")).toBe(
				"a",
			);
		});

		it("keeps the vault folder structure when asked", async () => {
			contents["Folder/Sub/A.md"] = "a";

			await runExport([makeFile("Folder/Sub/A.md")], {
				keepFolderStructure: true,
			});

			expect(await listFiles(tempDir)).toEqual(["Folder/Sub/A.md"]);
		});

		it("writes binary files byte for byte", async () => {
			binaries["Images/pic.png"] = [0, 1, 2, 250, 255];

			await runExport([makeFile("Images/pic.png")]);

			const written = await fs.readFile(path.join(tempDir, "pic.png"));
			expect([...written]).toEqual([0, 1, 2, 250, 255]);
		});

		it("groups files under header folders, once per header they appear under", async () => {
			contents["Note.md"] = "note";
			contents["Deep.md"] = "deep";
			contents["Other.md"] = "other";
			const headerMap = new Map([
				["Note.md", [["Section A"]]],
				["Deep.md", [["Section A"], ["Section B"]]],
			]);

			await runExport(
				[
					makeFile("Note.md"),
					makeFile("Deep.md"),
					makeFile("Other.md"),
				],
				{
					useHeaderHierarchy: true,
					headerMap,
					sourceFileName: "Source",
				},
			);

			expect(await listFiles(tempDir)).toEqual([
				"Source/Other.md",
				"Source/Section A/Deep.md",
				"Source/Section A/Note.md",
				"Source/Section B/Deep.md",
			]);
			expect(
				await fs.readFile(
					path.join(tempDir, "Source/Section B/Deep.md"),
					"utf8",
				),
			).toBe("deep");
		});

		it("nests header folders and sanitizes their names", async () => {
			contents["Note.md"] = "note";
			const headerMap = new Map([["Note.md", [["Part 1", "Q: Why?"]]]]);

			await runExport([makeFile("Note.md")], {
				useHeaderHierarchy: true,
				headerMap,
				sourceFileName: "Source",
			});

			expect(await listFiles(tempDir)).toEqual([
				"Source/Part 1/Q Why/Note.md",
			]);
		});

		it("writes binary files under their header folder", async () => {
			contents["Note.md"] = "note";
			binaries["Images/pic.png"] = [0, 1, 2, 250, 255];
			const headerMap = new Map([
				["Note.md", [["Section A"]]],
				["Images/pic.png", [["Section B"]]],
			]);

			await runExport([makeFile("Note.md"), makeFile("Images/pic.png")], {
				useHeaderHierarchy: true,
				headerMap,
				sourceFileName: "Source",
			});

			expect(await listFiles(tempDir)).toEqual([
				"Source/Section A/Note.md",
				"Source/Section B/pic.png",
			]);
			const written = await fs.readFile(
				path.join(tempDir, "Source/Section B/pic.png"),
			);
			expect([...written]).toEqual([0, 1, 2, 250, 255]);
		});

		it("skips a later file whose header export path is already taken", async () => {
			contents["One/Same.md"] = "first";
			contents["Two/Same.md"] = "second";

			await runExport(
				[makeFile("One/Same.md"), makeFile("Two/Same.md")],
				{
					useHeaderHierarchy: true,
					headerMap: new Map(),
					sourceFileName: "Source",
				},
			);

			expect(await listFiles(tempDir)).toEqual(["Source/Same.md"]);
			expect(
				await fs.readFile(path.join(tempDir, "Source/Same.md"), "utf8"),
			).toBe("first");
		});

		it("lets a later file overwrite an earlier one with the same flat name", async () => {
			contents["One/Same.md"] = "first";
			contents["Two/Same.md"] = "second";

			await runExport([makeFile("One/Same.md"), makeFile("Two/Same.md")]);

			expect(await listFiles(tempDir)).toEqual(["Same.md"]);
			expect(
				await fs.readFile(path.join(tempDir, "Same.md"), "utf8"),
			).toBe("second");
		});

		it("puts a file linked before the first heading directly under the source folder", async () => {
			contents["Note.md"] = "note";
			const headerMap = new Map([["Note.md", [[]]]]);

			await runExport([makeFile("Note.md")], {
				useHeaderHierarchy: true,
				headerMap,
				sourceFileName: "Source",
			});

			expect(await listFiles(tempDir)).toEqual(["Source/Note.md"]);
		});

		it("ignores the header map when header grouping is off", async () => {
			contents["Note.md"] = "note";
			const headerMap = new Map([["Note.md", [["Section A"]]]]);

			await runExport([makeFile("Note.md")], {
				useHeaderHierarchy: false,
				headerMap,
				sourceFileName: "Source",
			});

			expect(await listFiles(tempDir)).toEqual(["Note.md"]);
		});
	});

	describe("ZIP", () => {
		it("flattens files inside export.zip by default", async () => {
			contents["Folder/A.md"] = "a";
			contents["B.md"] = "b";

			await runExport([makeFile("Folder/A.md"), makeFile("B.md")], {
				createZip: true,
			});

			expect(await listFiles(tempDir)).toEqual(["export.zip"]);
			expect(await zipEntries()).toEqual(["A.md", "B.md"]);
			expect(await zipText("A.md")).toBe("a");
		});

		it("keeps the vault folder structure inside the zip when asked", async () => {
			contents["Folder/Sub/A.md"] = "a";

			await runExport([makeFile("Folder/Sub/A.md")], {
				createZip: true,
				keepFolderStructure: true,
			});

			expect(await zipEntries()).toEqual(["Folder/Sub/A.md"]);
		});

		it("groups files under header folders inside the zip", async () => {
			contents["Note.md"] = "note";
			contents["Deep.md"] = "deep";
			contents["Other.md"] = "other";
			const headerMap = new Map([
				["Note.md", [["Section A"]]],
				["Deep.md", [["Section A"], ["Section B"]]],
			]);

			await runExport(
				[
					makeFile("Note.md"),
					makeFile("Deep.md"),
					makeFile("Other.md"),
				],
				{
					createZip: true,
					useHeaderHierarchy: true,
					headerMap,
					sourceFileName: "Source",
				},
			);

			expect(await zipEntries()).toEqual([
				"Source/Other.md",
				"Source/Section A/Deep.md",
				"Source/Section A/Note.md",
				"Source/Section B/Deep.md",
			]);
			expect(await zipText("Source/Section B/Deep.md")).toBe("deep");
		});

		it("skips a later file whose header export path is already taken", async () => {
			contents["One/Same.md"] = "first";
			contents["Two/Same.md"] = "second";

			await runExport(
				[makeFile("One/Same.md"), makeFile("Two/Same.md")],
				{
					createZip: true,
					useHeaderHierarchy: true,
					headerMap: new Map(),
					sourceFileName: "Source",
				},
			);

			expect(await zipEntries()).toEqual(["Source/Same.md"]);
			expect(await zipText("Source/Same.md")).toBe("first");
		});

		it("lets a later file overwrite an earlier one with the same flat name", async () => {
			contents["One/Same.md"] = "first";
			contents["Two/Same.md"] = "second";

			await runExport(
				[makeFile("One/Same.md"), makeFile("Two/Same.md")],
				{
					createZip: true,
				},
			);

			expect(await zipEntries()).toEqual(["Same.md"]);
			expect(await zipText("Same.md")).toBe("second");
		});

		it("puts a file linked before the first heading directly under the source folder", async () => {
			contents["Note.md"] = "note";
			const headerMap = new Map([["Note.md", [[]]]]);

			await runExport([makeFile("Note.md")], {
				createZip: true,
				useHeaderHierarchy: true,
				headerMap,
				sourceFileName: "Source",
			});

			expect(await zipEntries()).toEqual(["Source/Note.md"]);
		});

		it("stores binary files byte for byte", async () => {
			binaries["Images/pic.png"] = [0, 1, 2, 250, 255];

			await runExport([makeFile("Images/pic.png")], { createZip: true });

			const zip = await JSZip.loadAsync(
				await fs.readFile(path.join(tempDir, "export.zip")),
			);
			const bytes = await zip.files["pic.png"].async("uint8array");
			expect([...bytes]).toEqual([0, 1, 2, 250, 255]);
		});
	});

	describe("notices", () => {
		it("reports how many files were exported", async () => {
			contents["A.md"] = "a";
			contents["B.md"] = "b";

			await runExport([makeFile("A.md"), makeFile("B.md")]);

			expect(Notice).toHaveBeenCalledWith(
				"Successfully exported 2 files!",
			);
		});

		it("shows a notice instead of throwing when the export fails", async () => {
			jest.spyOn(console, "error").mockImplementation(() => undefined);

			await expect(
				runExport([makeFile("Missing.md")]),
			).resolves.toBeUndefined();

			expect(Notice).toHaveBeenCalledWith("Export failed: boom", 5000);
			jest.restoreAllMocks();
		});
	});
});
