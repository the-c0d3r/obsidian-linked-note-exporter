export class TFile {
	basename: string;
	extension: string;
	name: string;
	path: string;
	stat: any;
	vault: any;

	constructor() {
		this.basename = "";
		this.extension = "";
		this.name = "";
		this.path = "";
		this.stat = {};
		this.vault = {};
	}
}

export class TFolder {
	name: string;
	path: string;
	children: any[];

	constructor() {
		this.name = "";
		this.path = "";
		this.children = [];
	}
}

export const Notice = jest.fn();
export const Modal = jest.fn();
export const Plugin = class {};
export class PluginSettingTab {
	app: any;
	plugin: any;
	containerEl: any = { empty: jest.fn() };
	update = jest.fn();

	constructor(app: any, plugin: any) {
		this.app = app;
		this.plugin = plugin;
	}
}

/** A setting control (button) that records how it was configured */
export class MockControl {
	buttonText?: string;
	destructive = false;
	onClickHandler?: () => unknown;

	onClick(handler: () => unknown) {
		this.onClickHandler = handler;
		return this;
	}
	setButtonText(text: string) {
		this.buttonText = text;
		return this;
	}
	setDestructive() {
		this.destructive = true;
		return this;
	}
}

/** A Setting row that records the controls added to it so tests can drive them */
export class Setting {
	controls: MockControl[] = [];

	constructor(public containerEl: any) {}

	addButton(callback: (control: MockControl) => unknown) {
		const control = new MockControl();
		callback(control);
		this.controls.push(control);
		return this;
	}
}
export const normalizePath = (path: string) => path;
export const Platform = {
	isDesktop: true,
	isMobile: false,
	isDesktopApp: false,
	isMobileApp: false,
	isIosApp: false,
	isAndroidApp: false,
	isPhone: false,
	isTablet: false,
};
