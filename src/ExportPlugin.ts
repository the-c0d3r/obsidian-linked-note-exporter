import { Plugin, TFile, Menu, Notice } from "obsidian";
import { ExportPluginSettings, ExportModalResult } from "./types";
import { DEFAULT_SETTINGS } from "./utils/constants";
import { ExportConfirmationModal } from "./ui/ExportConfirmationModal";
import { ExportSettingsTab } from "./ui/ExportSettingsTab";
import { ExportService } from "./utils/export-service";

export default class ExportPlugin extends Plugin {
	settings: ExportPluginSettings;
	exportService: ExportService;

	async onload() {
		// Plugin loaded successfully

		// Load settings
		this.settings = Object.assign(
			{},
			DEFAULT_SETTINGS,
			(await this.loadData()) as Partial<ExportPluginSettings> | null,
		);

		// Initialize export service
		this.exportService = new ExportService(this.app);

		// Add settings tab
		this.addSettingTab(new ExportSettingsTab(this.app, this));

		// Add file menu item
		this.registerEvent(
			this.app.workspace.on("file-menu", (menu: Menu, file: TFile) => {
				if (file.extension === "md" || file.extension === "canvas") {
					menu.addItem((item) => {
						item.setTitle("Export note & related files")
							.setIcon("download")
							.onClick(async () => {
								await this.handleExportRequest(file);
							});
					});
				}
			}),
		);

		// Add command palette command
		this.addCommand({
			id: "export-current-file-with-links",
			name: "Export note & related files",
			callback: async () => {
				const activeFile = this.app.workspace.getActiveFile();
				if (
					activeFile &&
					(activeFile.extension === "md" ||
						activeFile.extension === "canvas")
				) {
					await this.handleExportRequest(activeFile);
				} else {
					new Notice("Please open a markdown file first.");
				}
			},
		});
	}

	async saveSettings() {
		await this.saveData(this.settings);
	}

	/**
	 * Handle export request for a specific file
	 */
	private async handleExportRequest(sourceFile: TFile): Promise<void> {
		try {
			// Show export confirmation modal
			// Note: The directory picker is called inside the modal's export button click handler
			// to preserve the transient user activation context required by the File System Access API.
			const result = await this.showExportModal(sourceFile);

			if (!result) {
				return; // User cancelled
			}

			// Perform the export
			await this.exportService.exportFiles(
				result.selectedFiles,
				result.target,
				{
					createZip: result.createZip,
					keepFolderStructure: result.keepFolderStructure,
					useHeaderHierarchy: result.useHeaderHierarchy,
					headerMap: result.headerMap,
					sourceFileName: sourceFile.basename,
				},
			);
		} catch (error) {
			console.error("Export request failed:", error);
			new Notice(
				`Export failed: ${
					error instanceof Error ? error.message : String(error)
				}`,
				5000,
			);
		}
	}

	/**
	 * Show the export confirmation modal
	 */
	private async showExportModal(
		sourceFile: TFile,
	): Promise<ExportModalResult | null> {
		return new Promise((resolve) => {
			const modal = new ExportConfirmationModal(
				this.app,
				sourceFile,
				this.settings.zipOutput,
				this.settings.keepFolderStructure,
				this.settings.useHeaderHierarchy,
				resolve,
				this,
				this.exportService,
			);
			modal.open();
		});
	}
}
