// The mock itself: same module jest serves for "obsidian", with its typings
import { Setting } from "../../__mocks__/obsidian";
import { ExportSettingsTab } from "../../src/ui/ExportSettingsTab";
import { DEFAULT_SETTINGS } from "../../src/utils/constants";

describe("ExportSettingsTab", () => {
	let plugin: any;
	let tab: any;

	beforeEach(() => {
		plugin = {
			settings: { ...DEFAULT_SETTINGS },
			saveSettings: jest.fn(async () => undefined),
		};
		tab = new ExportSettingsTab({} as any, plugin);
	});

	function definition(name: string): any {
		return tab.getSettingDefinitions().find((d: any) => d.name === name);
	}

	it("lists the settings in order", () => {
		expect(tab.getSettingDefinitions().map((d: any) => d.name)).toEqual([
			"Linked Notes Depth",
			"Create ZIP Archive",
			"Maintain Vault Folders",
			"Organize by Headers",
			"Include Backlinks",
			"Folders to skip",
			"Tags to skip",
			"Reset to Defaults",
		]);
	});

	it("binds each setting to its key and control type", () => {
		expect(definition("Linked Notes Depth").control).toEqual({
			type: "slider",
			key: "linkDepth",
			min: 0,
			max: 10,
			step: 1,
		});
		for (const [name, key] of [
			["Create ZIP Archive", "zipOutput"],
			["Maintain Vault Folders", "keepFolderStructure"],
			["Organize by Headers", "useHeaderHierarchy"],
			["Include Backlinks", "includeBacklinks"],
		]) {
			expect(definition(name).control).toEqual({ type: "toggle", key });
		}
		expect(definition("Folders to skip").control).toMatchObject({
			type: "text",
			key: "ignoreFolders",
		});
		expect(definition("Tags to skip").control).toMatchObject({
			type: "text",
			key: "ignoreTags",
		});
	});

	it("shows the stored values", () => {
		plugin.settings = {
			linkDepth: 4,
			zipOutput: true,
			keepFolderStructure: false,
			useHeaderHierarchy: true,
			includeBacklinks: true,
			ignoreFolders: ["Templates", "Archive"],
			ignoreTags: ["#draft"],
		};

		expect(tab.getControlValue("linkDepth")).toBe(4);
		expect(tab.getControlValue("zipOutput")).toBe(true);
		expect(tab.getControlValue("keepFolderStructure")).toBe(false);
		expect(tab.getControlValue("useHeaderHierarchy")).toBe(true);
		expect(tab.getControlValue("includeBacklinks")).toBe(true);
		expect(tab.getControlValue("ignoreFolders")).toBe("Templates, Archive");
		expect(tab.getControlValue("ignoreTags")).toBe("#draft");
	});

	it("saves the link depth", async () => {
		await tab.setControlValue("linkDepth", 3);

		expect(plugin.settings.linkDepth).toBe(3);
		expect(plugin.saveSettings).toHaveBeenCalledTimes(1);
		expect(tab.update).not.toHaveBeenCalled();
	});

	it.each(["zipOutput", "includeBacklinks"])(
		"saves the %s toggle without a redraw",
		async (key) => {
			await tab.setControlValue(key, true);
			expect(plugin.settings[key]).toBe(true);

			await tab.setControlValue(key, false);
			expect(plugin.settings[key]).toBe(false);
			expect(plugin.saveSettings).toHaveBeenCalledTimes(2);
			expect(tab.update).not.toHaveBeenCalled();
		},
	);

	describe("Maintain Vault Folders and Organize by Headers", () => {
		it("turning folders on turns headers off and redraws", async () => {
			plugin.settings.useHeaderHierarchy = true;

			await tab.setControlValue("keepFolderStructure", true);

			expect(plugin.settings.keepFolderStructure).toBe(true);
			expect(plugin.settings.useHeaderHierarchy).toBe(false);
			expect(plugin.saveSettings).toHaveBeenCalledTimes(1);
			expect(tab.update).toHaveBeenCalledTimes(1);
		});

		it("turning headers on turns folders off and redraws", async () => {
			plugin.settings.keepFolderStructure = true;

			await tab.setControlValue("useHeaderHierarchy", true);

			expect(plugin.settings.useHeaderHierarchy).toBe(true);
			expect(plugin.settings.keepFolderStructure).toBe(false);
			expect(plugin.saveSettings).toHaveBeenCalledTimes(1);
			expect(tab.update).toHaveBeenCalledTimes(1);
		});

		it("turning one off leaves the other alone", async () => {
			plugin.settings.keepFolderStructure = true;
			plugin.settings.useHeaderHierarchy = true;

			await tab.setControlValue("keepFolderStructure", false);
			expect(plugin.settings.useHeaderHierarchy).toBe(true);

			plugin.settings.keepFolderStructure = true;
			await tab.setControlValue("useHeaderHierarchy", false);
			expect(plugin.settings.keepFolderStructure).toBe(true);
		});
	});

	it("saves the skip lists as trimmed, non-empty entries", async () => {
		await tab.setControlValue("ignoreFolders", " Templates, Archive ,, ");
		await tab.setControlValue("ignoreTags", "#draft,  #personal/* ");

		expect(plugin.settings.ignoreFolders).toEqual(["Templates", "Archive"]);
		expect(plugin.settings.ignoreTags).toEqual(["#draft", "#personal/*"]);
		expect(plugin.saveSettings).toHaveBeenCalledTimes(2);
	});

	it("restores the defaults and redraws on reset", async () => {
		plugin.settings.linkDepth = 9;
		plugin.settings.zipOutput = true;

		const row = new Setting({});
		definition("Reset to Defaults").render(row);
		expect(row.controls[0].buttonText).toBe("Reset");
		expect(row.controls[0].destructive).toBe(true);
		await row.controls[0].onClickHandler!();

		expect(plugin.settings).toEqual(DEFAULT_SETTINGS);
		expect(plugin.settings).not.toBe(DEFAULT_SETTINGS);
		expect(plugin.saveSettings).toHaveBeenCalledTimes(1);
		expect(tab.update).toHaveBeenCalledTimes(1);
	});
});
