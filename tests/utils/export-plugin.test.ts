import { Notice, TFile } from "obsidian";
import ExportPlugin from "../../src/ExportPlugin";

describe("ExportPlugin export request", () => {
	const sourceFile = new TFile();
	sourceFile.basename = "Source";
	const target = { type: "local", path: "/tmp/out" };

	function createPlugin(modalResult: unknown) {
		const plugin: any = new (ExportPlugin as any)();
		plugin.exportService = { exportFiles: jest.fn(async () => undefined) };
		plugin.showExportModal = jest.fn(async () => modalResult);
		return plugin;
	}

	beforeEach(() => {
		(Notice as unknown as jest.Mock).mockClear();
	});

	it("does nothing when the modal was closed without exporting", async () => {
		const plugin = createPlugin(null);

		await plugin.handleExportRequest(sourceFile);

		expect(plugin.exportService.exportFiles).not.toHaveBeenCalled();
	});

	it("exports the selected files with the options chosen in the modal", async () => {
		const selected = [new TFile()];
		const headerMap = new Map([["a.md", [["Section A"]]]]);
		const plugin = createPlugin({
			createZip: true,
			keepFolderStructure: false,
			useHeaderHierarchy: true,
			selectedFiles: selected,
			headerMap,
			target,
		});

		await plugin.handleExportRequest(sourceFile);

		expect(plugin.exportService.exportFiles).toHaveBeenCalledTimes(1);
		expect(plugin.exportService.exportFiles).toHaveBeenCalledWith(
			selected,
			target,
			{
				createZip: true,
				keepFolderStructure: false,
				useHeaderHierarchy: true,
				headerMap,
				sourceFileName: "Source",
			},
		);
	});

	it("shows a notice when the export request fails", async () => {
		jest.spyOn(console, "error").mockImplementation(() => undefined);
		const plugin = createPlugin({
			createZip: false,
			keepFolderStructure: false,
			useHeaderHierarchy: false,
			selectedFiles: [],
			headerMap: new Map(),
			target,
		});
		plugin.exportService.exportFiles.mockRejectedValue(new Error("nope"));

		await plugin.handleExportRequest(sourceFile);

		expect(Notice).toHaveBeenCalledWith("Export failed: nope", 5000);
		jest.restoreAllMocks();
	});
});
