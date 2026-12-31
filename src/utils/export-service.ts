import { TFile, Notice, App, Platform } from "obsidian";
import { HeaderHierarchy } from "./header-hierarchy";
import type { ExportTarget } from "../types";

export interface ExportOptions {
	createZip?: boolean;
	keepFolderStructure?: boolean;
	useHeaderHierarchy?: boolean;
	headerMap?: Map<string, string[][]>;
	sourceFileName?: string;
}

/** A file and every path it is exported to */
interface ExportEntry {
	file: TFile;
	paths: string[];
}

type ElectronDialog = {
	showOpenDialog(options: {
		properties: string[];
	}): Promise<{ canceled: boolean; filePaths: string[] }>;
};

export class ExportService {
	private app: App;
	private directoryPickerPromise: Promise<ExportTarget | null> | null = null;

	constructor(app: App) {
		this.app = app;
	}

	/**
	 * Export files to a selected directory
	 */
	async exportFiles(
		files: TFile[],
		target: ExportTarget,
		options: ExportOptions = {},
	): Promise<void> {
		try {
			const entries = this.resolveExportEntries(files, options);

			if (options.createZip) {
				await this.exportAsZip(entries, target);
			} else {
				await this.exportAsFiles(entries, target);
			}

			new Notice(`Successfully exported ${files.length} files!`);
		} catch (error) {
			console.error("Export failed:", error);
			new Notice(
				`Export failed: ${
					error instanceof Error ? error.message : String(error)
				}`,
				5000,
			);
		}
	}

	/**
	 * Work out where each file goes. With header grouping a file lands once
	 * under every header it appears under, and a path that is already taken
	 * is skipped. Otherwise files go flat or in their vault folders, and two
	 * files with the same path overwrite each other.
	 */
	private resolveExportEntries(
		files: TFile[],
		options: ExportOptions,
	): ExportEntry[] {
		const {
			keepFolderStructure = false,
			useHeaderHierarchy = false,
			headerMap = new Map<string, string[][]>(),
			sourceFileName = "",
		} = options;
		const takenPaths = new Set<string>();
		const entries: ExportEntry[] = [];

		for (const file of files) {
			let paths: string[];
			if (useHeaderHierarchy) {
				paths = HeaderHierarchy.getExportPathsForFile(
					file,
					headerMap,
					sourceFileName,
				).filter((path) => {
					if (takenPaths.has(path)) return false;
					takenPaths.add(path);
					return true;
				});
			} else {
				paths = [keepFolderStructure ? file.path : file.name];
			}

			if (paths.length > 0) entries.push({ file, paths });
		}

		return entries;
	}

	private async readContent(file: TFile): Promise<string | ArrayBuffer> {
		return file.extension === "md"
			? await this.app.vault.read(file)
			: await this.app.vault.readBinary(file);
	}

	/**
	 * Write each file individually into the target directory
	 */
	private async exportAsFiles(
		entries: ExportEntry[],
		target: ExportTarget,
	): Promise<void> {
		for (const { file, paths } of entries) {
			const content = await this.readContent(file);
			for (const path of paths) {
				await this.writeExportFile(target, path, content);
			}
		}
	}

	/**
	 * Write all files into one export.zip in the target directory
	 */
	private async exportAsZip(
		entries: ExportEntry[],
		target: ExportTarget,
	): Promise<void> {
		// Dynamically import JSZip to avoid bundling issues
		const JSZip = (await import("jszip")).default;
		const zip = new JSZip();

		for (const { file, paths } of entries) {
			const content = await this.readContent(file);
			for (const path of paths) {
				zip.file(path, content);
			}
		}

		const zipBlob = await zip.generateAsync({ type: "blob" });
		await this.writeExportFile(target, "export.zip", zipBlob);
	}

	/**
	 * Create a nested file structure in the target directory
	 */
	private async createNestedFile(
		targetDir: FileSystemDirectoryHandle,
		filePath: string,
	): Promise<FileSystemFileHandle> {
		const pathParts = filePath.split("/");
		const fileName = pathParts.pop()!;

		let currentDir = targetDir;

		// Create nested directories if needed
		for (const part of pathParts) {
			if (part) {
				currentDir = await currentDir.getDirectoryHandle(part, {
					create: true,
				});
			}
		}

		// Create the file
		return await currentDir.getFileHandle(fileName, { create: true });
	}

	private async writeExportFile(
		target: ExportTarget,
		filePath: string,
		content: string | ArrayBuffer | Blob,
	): Promise<void> {
		if (target.type === "local") {
			await this.writeLocalFile(target.path, filePath, content);
			return;
		}

		const targetFileHandle = await this.createNestedFile(
			target.handle,
			filePath,
		);
		const writable = await targetFileHandle.createWritable();
		await writable.write(content);
		await writable.close();
	}

	private async writeLocalFile(
		targetDirPath: string,
		filePath: string,
		content: string | ArrayBuffer | Blob,
	): Promise<void> {
		// Inline require to avoid bundling Node-only modules in the browser build
		// eslint-disable-next-line @typescript-eslint/no-require-imports -- Node-only module, loaded lazily so the mobile build never resolves it
		const fs = require("fs/promises") as typeof import("fs/promises");
		// eslint-disable-next-line @typescript-eslint/no-require-imports -- Node-only module, loaded lazily so the mobile build never resolves it
		const path = require("path") as typeof import("path");
		const outputPath = path.join(
			targetDirPath,
			...filePath.split("/").filter(Boolean),
		);
		await fs.mkdir(path.dirname(outputPath), { recursive: true });

		if (typeof content === "string") {
			await fs.writeFile(outputPath, content, "utf8");
			return;
		}

		if (content instanceof Blob) {
			const arrayBuffer = await content.arrayBuffer();
			await fs.writeFile(outputPath, Buffer.from(arrayBuffer));
			return;
		}

		await fs.writeFile(outputPath, Buffer.from(content));
	}

	/**
	 * Show directory picker and return selected directory
	 */
	async showDirectoryPicker(): Promise<ExportTarget | null> {
		if (this.directoryPickerPromise) {
			return this.directoryPickerPromise;
		}

		this.directoryPickerPromise = this.openDirectoryPicker();
		try {
			return await this.directoryPickerPromise;
		} finally {
			this.directoryPickerPromise = null;
		}
	}

	private async openDirectoryPicker(): Promise<ExportTarget | null> {
		try {
			if (Platform.isDesktopApp) {
				const electronDialog = this.getElectronDialog();
				if (electronDialog) {
					const result = await electronDialog.showOpenDialog({
						properties: ["openDirectory", "createDirectory"],
					});
					if (result.canceled || result.filePaths.length === 0) {
						return null;
					}

					return {
						type: "local",
						path: result.filePaths[0],
					};
				}

				new Notice(
					"Could not open native directory picker. Electron dialog unavailable.",
					5000,
				);
				return null;
			}

			// Check if the File System Access API is supported
			if (!("showDirectoryPicker" in window)) {
				new Notice(
					"File System Access API not supported in this browser. Please use a modern browser like Chrome or Edge.",
					5000,
				);
				return null;
			}

			const handle = await window.showDirectoryPicker({
				mode: "readwrite",
			});
			return {
				type: "file-system-access",
				handle,
			};
		} catch (error) {
			if (error instanceof Error && error.name === "AbortError") {
				// User cancelled the directory picker
				return null;
			}
			throw error;
		}
	}

	private getElectronDialog(): ElectronDialog | null {
		try {
			// eslint-disable-next-line @typescript-eslint/no-require-imports -- Node-only module, loaded lazily so the mobile build never resolves it
			const electron = require("electron") as {
				remote?: { dialog?: ElectronDialog };
			};
			return electron.remote?.dialog ?? null;
		} catch {
			return null;
		}
	}
}
