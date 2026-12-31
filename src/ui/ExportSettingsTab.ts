import { PluginSettingTab, Setting, App } from "obsidian";
import { DEFAULT_SETTINGS } from "../utils/constants";
import { FilterUtils } from "../utils/filter-utils";
import ExportPlugin from "../ExportPlugin";

type BooleanSetting =
	| "zipOutput"
	| "keepFolderStructure"
	| "useHeaderHierarchy"
	| "includeBacklinks";

export class ExportSettingsTab extends PluginSettingTab {
	plugin: ExportPlugin;

	constructor(app: App, plugin: ExportPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();

		// Link Depth Setting
		new Setting(containerEl)
			.setName("Linked Notes Depth")
			.setDesc(
				"How deep should we follow links? 0 = only the note + dependencies. 1 = immediate linked notes. 2 = links of links.",
			)
			.addSlider((slider) =>
				slider
					.setLimits(0, 10, 1)
					.setValue(this.plugin.settings.linkDepth)
					.setDynamicTooltip()
					.onChange(async (value) => {
						this.plugin.settings.linkDepth = value;
						await this.plugin.saveSettings();
					}),
			);

		this.addToggle(
			containerEl,
			"Create ZIP Archive",
			"Automatically compress the exported files into a single .zip file?",
			"zipOutput",
		);

		// Folders and header groups exclude each other: enabling one disables the other
		this.addToggle(
			containerEl,
			"Maintain Vault Folders",
			"Preserve the original folder structure from your vault. (e.g. 'Project/Notes/Note.md' stays in that folder).",
			"keepFolderStructure",
			"useHeaderHierarchy",
		);

		this.addToggle(
			containerEl,
			"Organize by Headers",
			"Create folders based on your note's headers (H1, H2, etc.) and place linked notes inside them. Useful for structured exports.",
			"useHeaderHierarchy",
			"keepFolderStructure",
		);

		this.addToggle(
			containerEl,
			"Include Backlinks",
			"Include notes that link TO this note (1 level only). These appear with a ↩️ icon in the export list.",
			"includeBacklinks",
		);

		// Ignore Folders Setting
		new Setting(containerEl)
			.setName("Folders to skip")
			.setDesc(
				"Notes in these folders will be skipped (comma separated, e.g., 'Templates, Archive').",
			)
			.addText((text) =>
				text
					.setPlaceholder("e.g., Templates, Archive")
					.setValue(this.plugin.settings.ignoreFolders.join(", "))
					.onChange(async (value) => {
						this.plugin.settings.ignoreFolders =
							FilterUtils.parseList(value);
						await this.plugin.saveSettings();
					}),
			);

		// Ignore Tags Setting
		new Setting(containerEl)
			.setName("Tags to skip")
			.setDesc(
				"Notes with these tags will be skipped (comma separated). Use 'tag/*' for subtags.",
			)
			.addText((text) =>
				text
					.setPlaceholder("e.g., #draft, #personal/*")
					.setValue(this.plugin.settings.ignoreTags.join(", "))
					.onChange(async (value) => {
						this.plugin.settings.ignoreTags =
							FilterUtils.parseList(value);
						await this.plugin.saveSettings();
					}),
			);

		// Reset to Defaults Button
		new Setting(containerEl)
			.setName("Reset to Defaults")
			.setDesc("Restore original settings.")
			.addButton((button) =>
				button
					.setButtonText("Reset")
					.setWarning()
					.onClick(async () => {
						this.plugin.settings = { ...DEFAULT_SETTINGS };
						await this.plugin.saveSettings();
						this.display(); // Refresh the settings display
					}),
			);
	}

	/**
	 * Add a toggle bound to a boolean setting. Turning it on also turns off
	 * `turnsOff` and redraws the tab so both toggles show their new state.
	 */
	private addToggle(
		containerEl: HTMLElement,
		name: string,
		desc: string,
		key: BooleanSetting,
		turnsOff?: BooleanSetting,
	) {
		new Setting(containerEl)
			.setName(name)
			.setDesc(desc)
			.addToggle((toggle) =>
				toggle
					.setValue(this.plugin.settings[key])
					.onChange(async (value) => {
						this.plugin.settings[key] = value;
						if (value && turnsOff) {
							this.plugin.settings[turnsOff] = false;
						}
						await this.plugin.saveSettings();
						if (turnsOff) this.display(); // Refresh to show updated toggle states
					}),
			);
	}
}
