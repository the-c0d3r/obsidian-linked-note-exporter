import type { TFile } from "obsidian";

export type ExportTarget =
	| {
			type: "file-system-access";
			handle: FileSystemDirectoryHandle;
	  }
	| {
			type: "local";
			path: string;
	  };

// Plugin Settings Interface
export interface ExportPluginSettings {
	linkDepth: number;
	zipOutput: boolean;
	keepFolderStructure: boolean; // Whether to maintain directory structure in exports (both ZIP and regular)
	useHeaderHierarchy: boolean; // Whether to organize files by header structure in source note
	includeBacklinks: boolean; // Whether to include notes that link TO this note (1 level only)
	ignoreFolders: string[]; // e.g. ["Templates", "Archive"]
	ignoreTags: string[]; // e.g. ["#draft", "#private"]
}

// What the export modal returns when the user confirms (it returns null when closed or cancelled)
export interface ExportModalResult {
	createZip: boolean; // Whether to export files as a ZIP archive
	keepFolderStructure: boolean; // Whether to keep directory structure in exports (both ZIP and regular)
	useHeaderHierarchy: boolean; // Whether to organize files by header structure in source note
	headerMap: Map<string, string[][]>; // Map of file paths to their header hierarchy paths
	selectedFiles: TFile[]; // The list of files selected for export
	target: ExportTarget; // Directory selected for export
}

// Filtered File Interface
export interface FilteredFile {
	file: TFile;
	reason: string;
}

// Add missing type declarations for File System Access API
declare global {
	interface Window {
		showDirectoryPicker(
			options?: DirectoryPickerOptions,
		): Promise<FileSystemDirectoryHandle>;
	}
}

interface DirectoryPickerOptions {
	mode?: "read" | "readwrite";
}
