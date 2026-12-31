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
	private headerMap: Map<string, string[][]>;
	private parentMap: Map<string, Set<string>>;
	private depthMap: Map<string, number>;
	private childrenMap: Map<string, Set<string>>;
	private backlinksSet: Set<string> = new Set();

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
		this.headerMap = new Map();
		this.parentMap = new Map();
		this.depthMap = new Map();
		this.childrenMap = new Map();

		// Handle mutual exclusivity for initial settings
		const zip = defaultZipSetting;
		let folders = defaultkeepFolderStructureSetting;
		let headers = defaultUseHeaderHierarchy;

		if (folders && headers) {
			folders = false;
			headers = true;
		}

		// Initialize components
		this.settingsSection = new ExportSettingsSection({
			plugin: this.plugin,
			currentLinkDepth: plugin.settings.linkDepth,
			defaultZipSetting: zip,
			defaultkeepFolderStructureSetting: folders,
			defaultUseHeaderHierarchy: headers,
			defaultIncludeBacklinks: plugin.settings.includeBacklinks,
			filesToExport: this.filesToExport,
			parentMap: this.parentMap,
			depthMap: this.depthMap,
			sourceFile: this.sourceFile,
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
		const container = this.contentEl.createDiv({ cls: "export-source-info" });

		const details = container.createDiv({ cls: "source-details" });
		details.createSpan({ cls: "source-label", text: "Exporting Note:" });
		details.createSpan({ cls: "source-name", text: this.sourceFile.basename });

		this.statsEl = container.createDiv({ cls: "source-stats" });
		this.updateSourceInfo();
	}

	private createFileList() {
		const fileListHeader = this.contentEl.createDiv({ cls: "file-list-header" });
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
				`Failed to open directory picker: ${error instanceof Error ? error.message : String(error)}`,
				5000,
			);
			return; // Don't close modal on error
		}

		if (!target) {
			// User cancelled directory selection, keep modal open
			return;
		}

		this.resolve({
			createZip: this.settingsSection.zipToggle.checked,
			keepFolderStructure:
				this.settingsSection.keepFolderStructureToggle.checked,
			useHeaderHierarchy:
				this.settingsSection.useHeaderHierarchyToggle.checked,
			selectedFiles: this.getSelectedFiles(),
			headerMap: this.settingsSection.headerMap,
			target,
		});
		this.close();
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
		return FilterUtils.parseList(this.settingsSection?.ignoreFoldersInput?.value);
	}

	private getIgnoreTags(): string[] {
		return FilterUtils.parseList(this.settingsSection?.ignoreTagsInput?.value);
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

	private async recalculateFiles() {
		this.filesToExport.clear();
		this.filteredFiles.clear();
		this.fileCheckboxes.clear();

		const ignoreFolders = this.getIgnoreFolders();
		const ignoreTags = this.getIgnoreTags();

		const allFilesToCopy = new Map<string, TFile>();
		const visited = new Set<string>();
		this.childrenMap.clear();
		this.parentMap.clear();
		this.depthMap.clear();

		const processFile = async (
			f: TFile,
			level = 0,
			parentPath?: string,
		) => {
			if (
				visited.has(f.path) ||
				level > this.settingsSection.currentLinkDepth
			)
				return;
			visited.add(f.path);

			// Header grouping passes a parent's section down to the files it
			// links, so record each file's depth and the parent that reached it
			this.depthMap.set(f.path, level);

			if (parentPath) {
				this.parentMap.set(f.path, new Set([parentPath]));
				if (!this.childrenMap.has(parentPath))
					this.childrenMap.set(parentPath, new Set());
				this.childrenMap.get(parentPath)!.add(f.path);
			}

			const shouldExclude = FilterUtils.shouldExcludeFile(
				f,
				this.plugin.app,
				ignoreFolders,
				ignoreTags,
			);

			if (shouldExclude) {
				this.filteredFiles.set(f.path, {
					file: f,
					reason: shouldExclude,
				});
				return;
			}

			allFilesToCopy.set(f.path, f);

			if (f.extension !== "md" && f.extension !== "canvas") return;

			const content = await this.plugin.app.vault.read(f);
			let linkedPaths: string[] = [];

			if (f.extension === "md") {
				linkedPaths = LinkExtractor.getLinkedPaths(content);
			} else if (f.extension === "canvas") {
				linkedPaths = LinkExtractor.extractCanvasLinks(content);
			}

			for (const path of linkedPaths) {
				const linkedFile =
					this.plugin.app.metadataCache.getFirstLinkpathDest(
						path,
						f.path,
					);
				if (linkedFile instanceof TFile) {
					await processFile(linkedFile, level + 1, f.path);
				}
			}
		};

		await processFile(this.sourceFile);

		// Process backlinks if enabled (1 level only)
		this.backlinksSet.clear();
		if (this.settingsSection.includeBacklinksToggle?.checked) {
			const backlinks = LinkExtractor.getBacklinks(
				this.sourceFile,
				this.plugin.app,
			);
			for (const backlink of backlinks) {
				if (!visited.has(backlink.path)) {
					visited.add(backlink.path);

					const shouldExclude = FilterUtils.shouldExcludeFile(
						backlink,
						this.plugin.app,
						ignoreFolders,
						ignoreTags,
					);
					if (shouldExclude) {
						this.filteredFiles.set(backlink.path, {
							file: backlink,
							reason: shouldExclude,
						});
					} else {
						allFilesToCopy.set(backlink.path, backlink);
						this.backlinksSet.add(backlink.path);
						// Add backlinks as children of the source file so they appear in the tree
						if (!this.childrenMap.has(this.sourceFile.path)) {
							this.childrenMap.set(
								this.sourceFile.path,
								new Set(),
							);
						}
						this.childrenMap
							.get(this.sourceFile.path)!
							.add(backlink.path);
					}
				}
			}
		}

		// Populate existing maps instead of reassigning them to maintain references
		this.filesToExport.clear();
		allFilesToCopy.forEach((value, key) =>
			this.filesToExport.set(key, value),
		);

		if (this.settingsSection.useHeaderHierarchyToggle?.checked) {
			this.settingsSection.headerMap =
				await HeaderHierarchy.buildHeaderHierarchyAsync(
					this.sourceFile,
					this.plugin.app,
					Array.from(this.filesToExport.values()),
					this.parentMap,
					this.depthMap,
				);
		} else {
			this.settingsSection.headerMap = new Map();
		}
	}
}
