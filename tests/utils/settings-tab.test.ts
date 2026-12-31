// The recording mock itself: same module jest serves for "obsidian", with its typings
import { Setting } from "../../__mocks__/obsidian";
import { ExportSettingsTab } from "../../src/ui/ExportSettingsTab";
import { DEFAULT_SETTINGS } from "../../src/utils/constants";

/** Settings the tab created in its latest render, by display name */
function currentSettings(): Map<string, Setting> {
	const latest = new Map<string, Setting>();
	for (const setting of Setting.instances) latest.set(setting.name, setting);
	return latest;
}

describe("ExportSettingsTab", () => {
	let plugin: any;
	let tab: ExportSettingsTab;

	beforeEach(() => {
		Setting.reset();
		plugin = {
			settings: { ...DEFAULT_SETTINGS },
			saveSettings: jest.fn(async () => undefined),
		};
		tab = new ExportSettingsTab({} as any, plugin);
		tab.display();
	});

	function control(name: string) {
		return currentSettings().get(name)!.controls[0];
	}

	it("lists the settings in order", () => {
		expect(Setting.instances.map((s) => s.name)).toEqual([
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
		Setting.reset();
		tab.display();

		expect(control("Linked Notes Depth").value).toBe(4);
		expect(control("Linked Notes Depth").limits).toEqual([0, 10, 1]);
		expect(control("Create ZIP Archive").value).toBe(true);
		expect(control("Maintain Vault Folders").value).toBe(false);
		expect(control("Organize by Headers").value).toBe(true);
		expect(control("Include Backlinks").value).toBe(true);
		expect(control("Folders to skip").value).toBe("Templates, Archive");
		expect(control("Tags to skip").value).toBe("#draft");
	});

	it("saves the link depth", async () => {
		await control("Linked Notes Depth").onChangeHandler!(3);

		expect(plugin.settings.linkDepth).toBe(3);
		expect(plugin.saveSettings).toHaveBeenCalledTimes(1);
	});

	it.each([
		["Create ZIP Archive", "zipOutput"],
		["Include Backlinks", "includeBacklinks"],
	])("saves the %s toggle", async (name, key) => {
		await control(name).onChangeHandler!(true);
		expect((plugin.settings as any)[key]).toBe(true);

		await control(name).onChangeHandler!(false);
		expect((plugin.settings as any)[key]).toBe(false);
		expect(plugin.saveSettings).toHaveBeenCalledTimes(2);
	});

	describe("Maintain Vault Folders and Organize by Headers", () => {
		it("turning folders on turns headers off and redraws", async () => {
			plugin.settings.useHeaderHierarchy = true;
			const before = Setting.instances.length;

			await control("Maintain Vault Folders").onChangeHandler!(true);

			expect(plugin.settings.keepFolderStructure).toBe(true);
			expect(plugin.settings.useHeaderHierarchy).toBe(false);
			expect(plugin.saveSettings).toHaveBeenCalledTimes(1);
			expect(Setting.instances.length).toBeGreaterThan(before);
		});

		it("turning headers on turns folders off and redraws", async () => {
			plugin.settings.keepFolderStructure = true;
			const before = Setting.instances.length;

			await control("Organize by Headers").onChangeHandler!(true);

			expect(plugin.settings.useHeaderHierarchy).toBe(true);
			expect(plugin.settings.keepFolderStructure).toBe(false);
			expect(plugin.saveSettings).toHaveBeenCalledTimes(1);
			expect(Setting.instances.length).toBeGreaterThan(before);
		});

		it("turning one off leaves the other alone", async () => {
			plugin.settings.keepFolderStructure = true;
			plugin.settings.useHeaderHierarchy = true;

			await control("Maintain Vault Folders").onChangeHandler!(false);
			expect(plugin.settings.useHeaderHierarchy).toBe(true);

			plugin.settings.keepFolderStructure = true;
			await control("Organize by Headers").onChangeHandler!(false);
			expect(plugin.settings.keepFolderStructure).toBe(true);
		});
	});

	it("saves the skip lists as trimmed, non-empty entries", async () => {
		await control("Folders to skip").onChangeHandler!(
			" Templates, Archive ,, ",
		);
		await control("Tags to skip").onChangeHandler!("#draft,  #personal/* ");

		expect(plugin.settings.ignoreFolders).toEqual(["Templates", "Archive"]);
		expect(plugin.settings.ignoreTags).toEqual(["#draft", "#personal/*"]);
		expect(plugin.saveSettings).toHaveBeenCalledTimes(2);
	});

	it("restores the defaults and redraws on reset", async () => {
		plugin.settings.linkDepth = 9;
		plugin.settings.zipOutput = true;
		const before = Setting.instances.length;

		await currentSettings().get("Reset to Defaults")!.controls[0]
			.onClickHandler!();

		expect(plugin.settings).toEqual(DEFAULT_SETTINGS);
		expect(plugin.settings).not.toBe(DEFAULT_SETTINGS);
		expect(plugin.saveSettings).toHaveBeenCalledTimes(1);
		expect(Setting.instances.length).toBeGreaterThan(before);
	});
});
