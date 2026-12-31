import ExportPlugin from "../../ExportPlugin";

export interface ExportSettingsContext {
	plugin: ExportPlugin;
	currentLinkDepth: number;
	defaultZipSetting: boolean;
	defaultkeepFolderStructureSetting: boolean;
	defaultUseHeaderHierarchy: boolean;
	defaultIncludeBacklinks: boolean;
	/** Called after a setting that changes which files are listed */
	onSettingsChanged: () => Promise<void>;
}

export class ExportSettingsSection {
	public zipToggle: HTMLInputElement;
	public keepFolderStructureToggle: HTMLInputElement;
	public useHeaderHierarchyToggle: HTMLInputElement;
	public includeBacklinksToggle: HTMLInputElement;
	public ignoreFoldersInput: HTMLInputElement;
	public ignoreTagsInput: HTMLInputElement;

	private context: ExportSettingsContext;

	constructor(context: ExportSettingsContext) {
		this.context = context;
	}

	render(container: HTMLElement) {
		const section = container.createDiv({ cls: "collapsible-section" });

		// --- Header ---
		const header = section.createDiv({ cls: "collapsible-header" });
		const icon = header.createSpan({ cls: "collapsible-icon", text: "▶" });
		header.createSpan({ text: "Configure Export" });

		// --- Content ---
		const content = section.createDiv({ cls: "collapsible-content" });
		const settingsGroup = content.createDiv({
			cls: "settings-group settings-group-layout",
		});

		this.createLinkDepthControl(settingsGroup);
		this.createIgnoreSettings(settingsGroup);
		this.createToggleButtons(settingsGroup);

		// --- Toggle behavior ---
		header.addEventListener("click", () => {
			content.toggleClass("open", !content.hasClass("open"));
			icon.textContent = content.hasClass("open") ? "▼" : "▶";
		});
	}

	private createLinkDepthControl(container: HTMLElement) {
		const item = container.createDiv({ cls: "setting-item" });

		const info = item.createDiv({ cls: "setting-info" });
		info.createSpan({ cls: "setting-label", text: "Linked Notes Depth" });
		info.createSpan({
			cls: "setting-desc",
			text: "Includes notes linked by this note",
		});

		const rangeContainer = item.createDiv({ cls: "range-container" });

		const linkDepthSlider = rangeContainer.createEl("input", {
			type: "range",
		});
		linkDepthSlider.min = "0";
		linkDepthSlider.max = "10";
		linkDepthSlider.step = "1";
		linkDepthSlider.value = this.context.currentLinkDepth.toString();

		const linkDepthValue = rangeContainer.createSpan();
		linkDepthValue.textContent = this.context.currentLinkDepth.toString();

		linkDepthSlider.oninput = (e) => {
			const newDepth = parseInt((e.target as HTMLInputElement).value);
			linkDepthValue.textContent = newDepth.toString();

			if (newDepth !== this.context.currentLinkDepth) {
				this.context.currentLinkDepth = newDepth;
				void this.context.onSettingsChanged();
			}
		};
	}

	private createIgnoreSettings(container: HTMLElement) {
		const item = container.createDiv({
			cls: "setting-item ignore-setting-item",
		});

		const info = item.createDiv({ cls: "setting-info" });
		info.createSpan({ cls: "setting-label", text: "Skip Content" });

		const inputsRow = item.createDiv({ cls: "ignore-inputs-row" });

		this.ignoreFoldersInput = inputsRow.createEl("input", {
			type: "text",
			cls: "ignore-input-flex",
		});
		this.ignoreFoldersInput.placeholder = "Folders (e.g. Templates)";
		this.ignoreFoldersInput.value =
			this.context.plugin.settings.ignoreFolders.join(", ");

		this.ignoreTagsInput = inputsRow.createEl("input", {
			type: "text",
			cls: "ignore-input-flex",
		});
		this.ignoreTagsInput.placeholder = "Tags (e.g. #private)";
		this.ignoreTagsInput.value =
			this.context.plugin.settings.ignoreTags.join(", ");

		const handleInput = () => {
			void this.context.onSettingsChanged();
		};

		this.ignoreFoldersInput.addEventListener("input", handleInput);
		this.ignoreTagsInput.addEventListener("input", handleInput);
	}

	private createToggleButtons(container: HTMLElement) {
		const grid = container.createDiv({ cls: "toggle-grid" });

		const createToggleItem = (
			label: string,
			title: string,
			defaultChecked: boolean,
		) => {
			const item = grid.createDiv({ cls: "setting-item" });
			item.createSpan({ cls: "setting-label", text: label }).title =
				title;

			const toggleWrapper = item.createDiv({ cls: "toggle-switch" });
			if (defaultChecked) toggleWrapper.addClass("active");
			toggleWrapper.createDiv({ cls: "toggle-knob" });

			const input = toggleWrapper.createEl("input", {
				type: "checkbox",
				cls: "toggle-switch-input",
			});
			input.checked = defaultChecked;

			// Sets the state without firing "change" (a click does that)
			const setChecked = (checked: boolean) => {
				input.checked = checked;
				toggleWrapper.toggleClass("active", checked);
			};

			toggleWrapper.addEventListener("click", () => {
				setChecked(!input.checked);
				input.dispatchEvent(new Event("change"));
			});

			return { input, setChecked };
		};

		const zip = createToggleItem(
			"Create ZIP",
			"Compress all exported files into export.zip",
			this.context.defaultZipSetting,
		);
		const folders = createToggleItem(
			"Maintain Folders",
			"Preserve the original folder hierarchy in the export",
			this.context.defaultkeepFolderStructureSetting,
		);
		const headers = createToggleItem(
			"Header Groups",
			"Organize exported files by the header structure in the source note",
			this.context.defaultUseHeaderHierarchy,
		);
		const backlinks = createToggleItem(
			"Backlinks ↩️",
			"Include notes that link TO this note (1 level)",
			this.context.defaultIncludeBacklinks,
		);
		this.zipToggle = zip.input;
		this.keepFolderStructureToggle = folders.input;
		this.useHeaderHierarchyToggle = headers.input;
		this.includeBacklinksToggle = backlinks.input;

		// Folders and header groups exclude each other: switching one on switches the other off
		folders.input.addEventListener("change", () => {
			if (folders.input.checked) headers.setChecked(false);
		});
		headers.input.addEventListener("change", () => {
			if (headers.input.checked) folders.setChecked(false);
		});

		// Recalculate files when backlinks toggle changes
		this.includeBacklinksToggle.addEventListener("change", () => {
			void this.context.onSettingsChanged();
		});
	}

	public get currentLinkDepth(): number {
		return this.context.currentLinkDepth;
	}
}
