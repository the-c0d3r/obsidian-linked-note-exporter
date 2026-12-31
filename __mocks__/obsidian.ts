export class TFile {
    basename: string;
    extension: string;
    name: string;
    path: string;
    stat: any;
    vault: any;

    constructor() {
        this.basename = '';
        this.extension = '';
        this.name = '';
        this.path = '';
        this.stat = {};
        this.vault = {};
    }
}

export class TFolder {
    name: string;
    path: string;
    children: any[];

    constructor() {
        this.name = '';
        this.path = '';
        this.children = [];
    }
}

export const Notice = jest.fn();
export const Modal = jest.fn();
export const Plugin = class { };
export class PluginSettingTab {
    app: any;
    plugin: any;
    containerEl: any = { empty: jest.fn() };

    constructor(app: any, plugin: any) {
        this.app = app;
        this.plugin = plugin;
    }
}

/** A setting control (toggle, slider, text, button) that records how it was configured */
export class MockControl {
    value: any;
    onChangeHandler?: (value: any) => unknown;
    onClickHandler?: () => unknown;
    [key: string]: any;

    setValue(value: any) { this.value = value; return this; }
    onChange(handler: (value: any) => unknown) { this.onChangeHandler = handler; return this; }
    onClick(handler: () => unknown) { this.onClickHandler = handler; return this; }
    setLimits(min: number, max: number, step: number) { this.limits = [min, max, step]; return this; }
    setDynamicTooltip() { return this; }
    setPlaceholder(text: string) { this.placeholder = text; return this; }
    setButtonText(text: string) { this.buttonText = text; return this; }
    setWarning() { return this; }
    setDestructive() { return this; }
}

/** Records every Setting a tab creates so tests can drive its controls */
export class Setting {
    static instances: Setting[] = [];
    static reset() { Setting.instances = []; }

    name = "";
    desc = "";
    controls: MockControl[] = [];

    constructor(public containerEl: any) {
        Setting.instances.push(this);
    }

    setName(name: string) { this.name = name; return this; }
    setDesc(desc: string) { this.desc = desc; return this; }

    private addControl(callback: (control: MockControl) => unknown) {
        const control = new MockControl();
        callback(control);
        this.controls.push(control);
        return this;
    }

    addSlider(callback: (control: MockControl) => unknown) { return this.addControl(callback); }
    addToggle(callback: (control: MockControl) => unknown) { return this.addControl(callback); }
    addText(callback: (control: MockControl) => unknown) { return this.addControl(callback); }
    addButton(callback: (control: MockControl) => unknown) { return this.addControl(callback); }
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
