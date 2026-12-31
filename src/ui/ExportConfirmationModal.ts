import { Modal, TFile, App, Notice } from "obsidian";
import type { ExportModalResult, ExportTarget, FilteredFile } from "../types";

import { LinkExtractor } from "../utils/link-extractor";
import { FilterUtils } from "../utils/filter-utils";
import { HeaderHierarchy } from "../utils/header-hierarchy";
import { FileTreeComponent } from "./components/FileTreeComponent";
import { ExportSettingsSection } from "./components/ExportSettingsSection";
import { ExportService } from "../utils/export-service";
import ExportPlugin from "../ExportPlugin";

export class ExportConfirmationModal extends Modal {
	private resolve: (value: ExportModalResult | null) => void;
	private sourceFile: TFile;
	private filesToExport: Map<string, TFile>;
	private filteredFiles: Map<string, FilteredFile>;
	private fileCheckboxes: Map<string, HTMLInputElement>;
	private plugin: ExportPlugin;
	private parentMap: Map<string, Set<string>>;
	private depthMap: Map<string, number>;
	private childrenMap: Map<string, Set<string>>;
	private backlinksSet: Set<string> = new Set();
	private recalcRun = 0;

	private settingsSection: ExportSettingsSection;
	private treeComponent: FileTreeComponent;
	private exportService: ExportService;
	private statsEl?: HTMLElement;
	private selectedCountEl?: HTMLElement;
	private fileListEl?: HTMLElement;

	constructor(
		app: App,
		sourceFile: TFile,
		defaultZipSetting: boolean,
		defaultkeepFolderStructureSetting: boolean,
		defaultUseHeaderHierarchy: boolean,
		resolve: (value: ExportModalResult | null) => void,
		plugin: ExportPlugin,
		exportService: ExportService,
	) {
		super(app);
		this.sourceFile = sourceFile;
		this.filesToExport = new Map();
		this.filteredFiles = new Map();
		this.resolve = resolve;
		this.plugin = plugin;
		this.exportService = exportService;
		this.fileCheckboxes = new Map();
		this.parentMap = new Map();
		this.depthMap = new Map();
		this.childrenMap = new Map();

		// Folders and header groups exclude each other; header groups win if both are stored
		const folders =
			defaultkeepFolderStructureSetting && !defaultUseHeaderHierarchy;

		// Initialize components
		this.settingsSection = new ExportSettingsSection({
			plugin: this.plugin,
			currentLinkDepth: plugin.settings.linkDepth,
			defaultZipSetting,
			defaultkeepFolderStructureSetting: folders,
			defaultUseHeaderHierarchy,
			defaultIncludeBacklinks: plugin.settings.includeBacklinks,
			onSettingsChanged: () => this.refreshFileList(),
		});

		this.treeComponent = new FileTreeComponent({
			app: this.app,
			filesToExport: this.filesToExport,
			filteredFiles: this.filteredFiles,
			fileCheckboxes: this.fileCheckboxes,
			childrenMap: this.childrenMap,
			backlinksSet: this.backlinksSet,
			getIgnoreFolders: () => this.getIgnoreFolders(),
			getIgnoreTags: () => this.getIgnoreTags(),
			updateSelectedCount: this.updateSelectedCount.bind(this),
			updateSourceInfo: this.updateSourceInfo.bind(this),
		});
	}

	async onOpen() {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.addClass("export-modal-root");

		this.createHeader();
		this.createSourceInfo();

		// Render settings first to create inputs
		this.settingsSection.render(contentEl);

		// Initial calculation and file list creation
		await this.recalculateFiles();
		this.createFileList();
		this.createButtons();
	}

	onClose() {
		const { contentEl } = this;
		contentEl.empty();
		// Does nothing after an export, which has already resolved
		this.resolve(null);
	}

	private createHeader() {
		this.titleEl.setText("Ready to Export?");
	}

	private createSourceInfo() {
		const container = this.contentEl.createDiv({
			cls: "export-source-info",
		});

		const details = container.createDiv({ cls: "source-details" });
		details.createSpan({ cls: "source-label", text: "Exporting Note:" });
		details.createSpan({
			cls: "source-name",
			text: this.sourceFile.basename,
		});

		this.statsEl = container.createDiv({ cls: "source-stats" });
		this.updateSourceInfo();
	}

	private createFileList() {
		const fileListHeader = this.contentEl.createDiv({
			cls: "file-list-header",
		});
		fileListHeader.createSpan({ text: "Files:" });
		this.selectedCountEl = fileListHeader.createSpan({ cls: "file-meta" });

		this.fileListEl = this.contentEl.createDiv({
			cls: "export-file-list",
		});

		this.treeComponent.render(this.fileListEl, this.sourceFile);
	}

	/** Recalculate the files to export, then redraw the file list */
	private async refreshFileList() {
		await this.recalculateFiles();
		if (this.fileListEl) {
			this.fileListEl.empty();
			this.treeComponent.render(this.fileListEl, this.sourceFile);
		}
	}

	private createButtons() {
		const buttonContainer = this.contentEl.createDiv({
			cls: "modal-button-container",
		});

		const cancelButton = buttonContainer.createEl("button", {
			text: "Cancel",
		});
		cancelButton.addEventListener("click", () => this.close());

		const exportButton = buttonContainer.createEl("button", {
			cls: "mod-cta export-button",
			text: "Export",
		});

		exportButton.addEventListener("click", () => {
			void this.handleExportClick();
		});
	}

	private async handleExportClick() {
		// IMPORTANT: showDirectoryPicker must be called directly in the click handler
		// to preserve the transient user activation context required by the File System Access API.
		// Moving this call outside the click handler (e.g., after awaiting a modal) causes
		// DOMException on Windows: "The request is not allowed by the user agent or the platform"
		let target: ExportTarget | null = null;
		try {
			target = await this.exportService.showDirectoryPicker();
		} catch (error) {
			// console.error removed for compliance
			new Notice(
				`Failed to open directory picker: ${
					error instanceof Error ? error.message : String(error)
				}`,
				5000,
			);
			return; // Don't close modal on error
		}

		if (!target) {
			// User cancelled directory selection, keep modal open
			return;
		}

		let headerMap: Map<string, string[][]>;
		try {
			headerMap = await this.buildHeaderMap();
		} catch (error) {
			new Notice(
				`Export failed: ${
					error instanceof Error ? error.message : String(error)
				}`,
				5000,
			);
			return; // Don't close modal on error
		}

		this.resolve({
			createZip: this.settingsSection.zipToggle.checked,
			keepFolderStructure:
				this.settingsSection.keepFolderStructureToggle.checked,
			useHeaderHierarchy:
				this.settingsSection.useHeaderHierarchyToggle.checked,
			selectedFiles: this.getSelectedFiles(),
			headerMap,
			target,
		});
		this.close();
	}

	/** Which header folder(s) each exported file goes under; empty unless header grouping is on */
	private async buildHeaderMap(): Promise<Map<string, string[][]>> {
		if (!this.settingsSection.useHeaderHierarchyToggle.checked) {
			return new Map();
		}
		return HeaderHierarchy.buildHeaderHierarchyAsync(
			this.sourceFile,
			this.plugin.app,
			Array.from(this.filesToExport.values()),
			this.parentMap,
			this.depthMap,
		);
	}

	private updateSourceInfo() {
		const statsContainer = this.statsEl;
		if (statsContainer) {
			statsContainer.empty();

			const included = statsContainer.createSpan({ cls: "stat-item" });
			included.createEl("strong", { text: `${this.filesToExport.size}` });
			included.createSpan({ text: " included" });

			statsContainer.createSpan({
				cls: "stat-item stat-item-muted",
				text: "•",
			});

			const filtered = statsContainer.createSpan({ cls: "stat-item" });
			filtered.createEl("strong", { text: `${this.filteredFiles.size}` });
			filtered.createSpan({ text: " filtered" });
			if (this.filteredFiles.size > 0) {
				filtered.addClass("stat-item-error");
			}
		}
		this.updateSelectedCount();
	}

	private updateSelectedCount() {
		if (this.selectedCountEl) {
			const selected = Array.from(this.fileCheckboxes.values()).filter(
				(cb) => cb.checked,
			).length;
			this.selectedCountEl.textContent = `${selected} selected`;
		}
	}

	private getIgnoreFolders(): string[] {
		return FilterUtils.parseList(
			this.settingsSection?.ignoreFoldersInput?.value,
		);
	}

	private getIgnoreTags(): string[] {
		return FilterUtils.parseList(
			this.settingsSection?.ignoreTagsInput?.value,
		);
	}

	private getSelectedFiles(): TFile[] {
		const selectedFiles: TFile[] = [];
		this.fileCheckboxes.forEach((checkbox, path) => {
			if (checkbox.checked) {
				const file = this.filesToExport.get(path);
				if (file) selectedFiles.push(file);
			}
		});
		return selectedFiles;
	}

	/**
	 * Work out which files to export. Each run builds its result privately and
	 * only the newest run publishes it, so overlapping runs (a keystroke or
	 * slider tick while one is still reading notes) cannot leave a stale list
	 * behind, and the previous result stays in place until the new one is ready.
	 */
	private async recalculateFiles() {
		const run = ++this.recalcRun;
		const isStale = () => run !== this.recalcRun;

		const ignoreFolders = this.getIgnoreFolders();
		const ignoreTags = this.getIgnoreTags();
		const linkDepth = this.settingsSection.currentLinkDepth;
		const includeBacklinks =
			!!this.settingsSection.includeBacklinksToggle?.checked;

		const filesToExport = new Map<string, TFile>();
		const filteredFiles = new Map<string, FilteredFile>();
		const childrenMap = new Map<string, Set<string>>();
		const parentMap = new Map<string, Set<string>>();
		const depthMap = new Map<string, number>();
		const backlinksSet = new Set<string>();
		const visited = new Set<string>();

		/** Add a file to the export unless the ignore settings filter it out */
		const register = (file: TFile): boolean => {
			const reason = FilterUtils.shouldExcludeFile(
				file,
				this.plugin.app,
				ignoreFolders,
				ignoreTags,
			);
			if (reason) {
				filteredFiles.set(file.path, { file, reason });
				return false;
			}
			filesToExport.set(file.path, file);
			return true;
		};

		const addChild = (parentPath: string, childPath: string) => {
			if (!childrenMap.has(parentPath)) {
				childrenMap.set(parentPath, new Set());
			}
			childrenMap.get(parentPath)!.add(childPath);
		};

		const processFile = async (
			f: TFile,
			level = 0,
			parentPath?: string,
		) => {
			if (isStale() || visited.has(f.path) || level > linkDepth) return;
			visited.add(f.path);

			// Header grouping passes a parent's section down to the files it
			// links, so record each file's depth and the parent that reached it
			depthMap.set(f.path, level);

			if (parentPath) {
				parentMap.set(f.path, new Set([parentPath]));
				addChild(parentPath, f.path);
			}

			if (!register(f)) return;

			if (f.extension !== "md" && f.extension !== "canvas") return;

			const content = await this.plugin.app.vault.read(f);
			const linkedPaths =
				f.extension === "md"
					? LinkExtractor.getLinkedPaths(content)
					: LinkExtractor.extractCanvasLinks(content);

			for (const path of linkedPaths) {
				const linkedFile =
					this.plugin.app.metadataCache.getFirstLinkpathDest(
						path,
						f.path,
					);
				if (linkedFile) {
					await processFile(linkedFile, level + 1, f.path);
				}
			}
		};

		await processFile(this.sourceFile);

		// Backlinks (1 level only) appear as children of the source in the tree
		if (includeBacklinks) {
			const backlinks = LinkExtractor.getBacklinks(
				this.sourceFile,
				this.plugin.app,
			);
			for (const backlink of backlinks) {
				if (visited.has(backlink.path)) continue;
				visited.add(backlink.path);

				if (register(backlink)) {
					backlinksSet.add(backlink.path);
					addChild(this.sourceFile.path, backlink.path);
				}
			}
		}

		// A newer run has started and will publish its own result
		if (isStale()) return;

		// Fill the existing collections rather than replacing them, because
		// the settings section and the tree hold references to them
		replaceContents(this.filesToExport, filesToExport);
		replaceContents(this.filteredFiles, filteredFiles);
		replaceContents(this.childrenMap, childrenMap);
		replaceContents(this.parentMap, parentMap);
		replaceContents(this.depthMap, depthMap);
		this.backlinksSet.clear();
		backlinksSet.forEach((path) => this.backlinksSet.add(path));
		this.fileCheckboxes.clear();
	}
}

/** Empty `target` and fill it with the entries of `source`, keeping its identity */
function replaceContents<K, V>(target: Map<K, V>, source: Map<K, V>) {
	target.clear();
	source.forEach((value, key) => target.set(key, value));
}
