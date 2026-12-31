import { PluginSettingTab, App, SettingDefinitionItem } from "obsidian";
import { DEFAULT_SETTINGS } from "../utils/constants";
import { FilterUtils } from "../utils/filter-utils";
import ExportPlugin from "../ExportPlugin";

type BooleanSetting =
	| "zipOutput"
	| "keepFolderStructure"
	| "useHeaderHierarchy"
	| "includeBacklinks";

// Folders and header groups exclude each other: enabling one disables the other
const EXCLUDES: Partial<Record<string, BooleanSetting>> = {
	keepFolderStructure: "useHeaderHierarchy",
	useHeaderHierarchy: "keepFolderStructure",
};

export class ExportSettingsTab extends PluginSettingTab {
	plugin: ExportPlugin;

	constructor(app: App, plugin: ExportPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	getSettingDefinitions(): SettingDefinitionItem[] {
		return [
			{
				name: "Linked Notes Depth",
				desc: "How deep should we follow links? 0 = only the note + dependencies. 1 = immediate linked notes. 2 = links of links.",
				control: {
					type: "slider",
					key: "linkDepth",
					min: 0,
					max: 10,
					step: 1,
				},
			},
			{
				name: "Create ZIP Archive",
				desc: "Automatically compress the exported files into a single .zip file?",
				control: { type: "toggle", key: "zipOutput" },
			},
			{
				name: "Maintain Vault Folders",
				desc: "Preserve the original folder structure from your vault. (e.g. 'Project/Notes/Note.md' stays in that folder).",
				control: { type: "toggle", key: "keepFolderStructure" },
			},
			{
				name: "Organize by Headers",
				desc: "Create folders based on your note's headers (H1, H2, etc.) and place linked notes inside them. Useful for structured exports.",
				control: { type: "toggle", key: "useHeaderHierarchy" },
			},
			{
				name: "Include Backlinks",
				desc: "Include notes that link TO this note (1 level only). These appear with a ↩️ icon in the export list.",
				control: { type: "toggle", key: "includeBacklinks" },
			},
			{
				name: "Folders to skip",
				desc: "Notes in these folders will be skipped (comma separated, e.g., 'Templates, Archive').",
				control: {
					type: "text",
					key: "ignoreFolders",
					placeholder: "e.g., Templates, Archive",
				},
			},
			{
				name: "Tags to skip",
				desc: "Notes with these tags will be skipped (comma separated). Use 'tag/*' for subtags.",
				control: {
					type: "text",
					key: "ignoreTags",
					placeholder: "e.g., #draft, #personal/*",
				},
			},
			{
				name: "Reset to Defaults",
				desc: "Restore original settings.",
				render: (setting) => {
					setting.addButton((button) =>
						button
							.setButtonText("Reset")
							.setDestructive()
							.onClick(async () => {
								this.plugin.settings = { ...DEFAULT_SETTINGS };
								await this.plugin.saveSettings();
								this.update(); // Show the restored values
							}),
					);
				},
			},
		];
	}

	getControlValue(key: string): unknown {
		const value =
			this.plugin.settings[key as keyof typeof DEFAULT_SETTINGS];
		return Array.isArray(value) ? value.join(", ") : value;
	}

	async setControlValue(key: string, value: unknown): Promise<void> {
		const settings = this.plugin.settings;
		if (key === "ignoreFolders" || key === "ignoreTags") {
			settings[key] = FilterUtils.parseList(String(value));
		} else {
			Object.assign(settings, { [key]: value });
		}

		const excluded = EXCLUDES[key];
		if (value === true && excluded) {
			settings[excluded] = false;
		}
		await this.plugin.saveSettings();
		if (excluded) this.update(); // Refresh to show updated toggle states
	}
}
