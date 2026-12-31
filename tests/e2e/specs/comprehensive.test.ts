import { browser, expect } from "@wdio/globals";

describe("Linked Note Exporter - Comprehensive Tests", () => {
	let currentScenario = 0;

	before(async () => {
		// Wait until Obsidian is fully loaded and plugin is enabled
		await browser.waitUntil(
			async () => {
				return await browser.execute(() => {
					const app = (window as any).app;
					return (
						app &&
						app.plugins &&
						app.plugins.enabledPlugins.has("linked-note-exporter")
					);
				});
			},
			{
				timeout: 30000,
				timeoutMsg: "Plugin linked-note-exporter not loaded",
			},
		);

		// Build Test Vault in the browser
		await browser.execute(async () => {
			const app = (window as any).app;
			async function createFile(path: string, content: string) {
				if (await app.vault.adapter.exists(path)) {
					await app.vault.adapter.remove(path);
				}

				const parts = path.split("/");
				if (parts.length > 1) {
					const dirPath = parts.slice(0, -1).join("/");
					if (!app.vault.getAbstractFileByPath(dirPath)) {
						await app.vault.createFolder(dirPath);
					}
				}
				await app.vault.create(path, content);
			}

			// Clean vault
			const files = app.vault.getFiles();
			for (const f of files) {
				if (!f.path.includes(".obsidian")) {
					await app.vault.adapter.remove(f.path);
				}
			}

			await createFile(
				"Source.md",
				"# Section A\n[[Link1]]\n# Section B\n[[Sub/Link2]]\n![[Images/img.png]]",
			);
			await createFile(
				"Link1.md",
				"# Head 1\n[[Link3]]\nThis is Link 1.",
			);
			await createFile("Sub/Link2.md", "[[Link1]]\n#ignore-me");
			await createFile("Link3.md", "This is Link 3");
			await createFile("Images/img.png", "fake image data");
			await createFile("Backlinker.md", "This links back to [[Source]]");
			await createFile("Templates/Template1.md", "Template content");
			await createFile(
				"Canvas.canvas",
				JSON.stringify({
					nodes: [
						{
							id: "node1",
							type: "file",
							file: "Link1.md",
							x: 0,
							y: 0,
							width: 400,
							height: 400,
						},
					],
					edges: [],
				}),
			);
		});

		// Mock the plugin directory picker so desktop e2e tests do not open a
		// native OS dialog.
		await browser.execute(() => {
			const app = (window as any).app;
			const plugin = app.plugins.plugins["linked-note-exporter"];

			async function createMockDirHandle(dirPath: string): Promise<any> {
				return {
					kind: "directory",
					name: dirPath.split("/").pop(),
					getDirectoryHandle: async (name: string, opts: any) => {
						const newPath = `${dirPath}/${name}`;
						if (opts?.create) {
							if (!(await app.vault.adapter.exists(newPath))) {
								await app.vault.adapter.mkdir(newPath);
							}
						}
						return createMockDirHandle(newPath);
					},
					getFileHandle: async (name: string, opts: any) => {
						const filePath = `${dirPath}/${name}`;
						return {
							kind: "file",
							name: name,
							createWritable: async () => {
								let data: any[] = [];
								return {
									write: async (chunk: any) => {
										data.push(chunk);
									},
									close: async () => {
										const blob = new Blob(data);
										const arrayBuffer =
											await blob.arrayBuffer();
										await app.vault.adapter.writeBinary(
											filePath,
											arrayBuffer,
										);
									},
								};
							},
						};
					},
				};
			}

			(window as any).setScenario = (id: number) => {
				(window as any).currentScenarioDir = `test-output-${id}`;
			};

			plugin.exportService.showDirectoryPicker = async () => {
				const dirName =
					(window as any).currentScenarioDir || "test-output-default";
				if (!(await app.vault.adapter.exists(dirName))) {
					await app.vault.adapter.mkdir(dirName);
				}
				return {
					type: "file-system-access",
					handle: await createMockDirHandle(dirName),
				};
			};
		});
	});

	beforeEach(async () => {
		currentScenario++;

		// Close a modal left open by a failed scenario (its Cancel button,
		// or the close button for other modals)
		await browser.execute(() => {
			document
				.querySelectorAll(
					".modal-button-container button:not(.mod-cta), .modal-close-button",
				)
				.forEach((b: any) => b.click());
		});
		await $(".modal-container").waitForExist({
			reverse: true,
			timeout: 10000,
		});

		await browser.execute((id) => {
			(window as any).setScenario(id);
		}, currentScenario);

		// Open Source.md
		await browser.execute(async () => {
			const app = (window as any).app;
			const file = app.vault.getAbstractFileByPath("Source.md");
			if (file) await app.workspace.getLeaf(true).openFile(file);
		});

		await browser.waitUntil(
			async () => {
				return await browser.execute(() => {
					const app = (window as any).app;
					const activeFile = app.workspace.getActiveFile();
					return activeFile && activeFile.name === "Source.md";
				});
			},
			{ timeout: 10000 },
		);
	});

	async function waitForMetadata(
		filePath: string,
		type: "links" | "headings",
	) {
		await browser.waitUntil(
			async () => {
				return await browser.execute(
					(p: string, t: string) => {
						const app = (window as any).app;
						const file = app.vault.getAbstractFileByPath(p);
						if (!file) return false;
						const cache = app.metadataCache.getFileCache(file);
						if (!cache) return false;
						if (t === "links")
							return cache.links && cache.links.length > 0;
						if (t === "headings")
							return cache.headings && cache.headings.length > 0;
						return true;
					},
					filePath,
					type,
				);
			},
			{
				timeout: 20000,
				timeoutMsg: `Metadata for ${filePath} (${type}) not ready`,
			},
		);
	}

	async function openModalAndExpand() {
		await browser.executeObsidianCommand(
			"linked-note-exporter:export-current-file-with-links",
		);
		await $(".modal-container").waitForExist({ timeout: 10000 });
		await browser.execute(() => {
			const header = document.querySelector(".collapsible-header");
			const content = document.querySelector(".collapsible-content");
			if (header && content && !content.classList.contains("open")) {
				(header as HTMLElement).click();
			}
		});
		await browser.waitUntil(
			async () =>
				await browser.execute(
					() => !!document.querySelector(".file-tree-item"),
				),
			{ timeout: 10000, timeoutMsg: "File list never rendered" },
		);
		await waitForSettled();
	}

	/**
	 * Wait until the file list stops changing: the same rows, checkboxes and
	 * counters for 500 ms. The modal recalculates asynchronously after every
	 * settings change, and a finished run is only visible in the list.
	 */
	async function waitForSettled() {
		let last = "";
		let stableSince = 0;
		await browser.waitUntil(
			async () => {
				const snapshot = await browser.execute(() =>
					Array.from(
						document.querySelectorAll(
							".file-tree-item, .stat-item, .file-meta",
						),
					)
						.map(
							(el) =>
								el.className +
								el.textContent +
								(el.querySelector("input") as HTMLInputElement)
									?.checked,
						)
						.join("|"),
				);
				const now = Date.now();
				if (snapshot !== last) {
					last = snapshot;
					stableSince = now;
					return false;
				}
				return now - stableSince >= 500;
			},
			{
				timeout: 15000,
				interval: 100,
				timeoutMsg: "File list never settled",
			},
		);
	}

	type SettingChange = [
		type: "toggle" | "slider" | "input",
		labelText: string,
		value: any,
	];

	/** Apply settings changes in the modal, then wait for the list to settle */
	async function applySettings(changes: SettingChange[]) {
		await browser.execute(
			((list: SettingChange[]) => {
				for (const [t, label, val] of list) {
					if (t === "toggle") {
						const spans = Array.from(
							document.querySelectorAll(".setting-item span"),
						);
						const span = spans.find((s) => s.textContent === label);
						const toggle =
							span?.parentElement?.querySelector(
								".toggle-switch",
							);
						if (toggle) {
							const isActive =
								toggle.classList.contains("active");
							if (isActive !== val)
								(toggle as HTMLElement).click();
						}
					} else if (t === "slider") {
						const slider = document.querySelector(
							'input[type="range"]',
						) as HTMLInputElement;
						if (slider) {
							slider.value = val.toString();
							slider.dispatchEvent(
								new Event("input", { bubbles: true }),
							);
							slider.dispatchEvent(
								new Event("change", { bubbles: true }),
							);
						}
					} else if (t === "input") {
						const inputs = Array.from(
							document.querySelectorAll('input[type="text"]'),
						) as HTMLInputElement[];
						const input = inputs.find((i) =>
							i.placeholder.includes(label),
						);
						if (input) {
							input.value = val;
							input.dispatchEvent(
								new Event("input", { bubbles: true }),
							);
							input.dispatchEvent(
								new Event("change", { bubbles: true }),
							);
						}
					}
				}
			}) as any,
			changes,
		);
		await waitForSettled();
	}

	async function setSetting(
		type: SettingChange[0],
		labelText: string,
		value: any,
	) {
		await applySettings([[type, labelText, value]]);
	}

	async function isToggleActive(label: string): Promise<boolean> {
		return await browser.execute((text: string) => {
			const span = Array.from(
				document.querySelectorAll(".setting-item span"),
			).find((s) => s.textContent === text);
			return !!span?.parentElement?.querySelector(
				".toggle-switch.active",
			);
		}, label);
	}

	async function closeModal() {
		// The modal's own Cancel button
		await browser.execute(() => {
			const cancel = document.querySelector(
				".modal-button-container button:not(.mod-cta)",
			) as HTMLElement;
			if (cancel) cancel.click();
		});
		await $(".modal-container").waitForExist({
			reverse: true,
			timeout: 10000,
		});
	}

	async function resetAll() {
		await applySettings([
			["toggle", "Create ZIP", false],
			["toggle", "Maintain Folders", false],
			["toggle", "Header Groups", false],
			["toggle", "Backlinks ↩️", false],
			["slider", "", 0],
			["input", "Tags", ""],
			["input", "Folders", ""],
		]);
	}

	async function getUIFileList(): Promise<string[]> {
		return await browser.execute(() => {
			const items = Array.from(document.querySelectorAll(".file-name"));
			return items.map((i) => i.textContent || "");
		});
	}

	async function waitForUIUpdate(
		predicate: (files: string[]) => boolean,
		msg: string,
	) {
		let lastFiles: string[] = [];
		try {
			await browser.waitUntil(
				async () => {
					lastFiles = await getUIFileList();
					return predicate(lastFiles);
				},
				{ timeout: 15000, timeoutMsg: msg },
			);
		} catch (e) {
			throw new Error(`${msg}. Last UI Files: ${lastFiles.join(", ")}`);
		}
		await waitForSettled();
	}

	async function getExportedFiles(scenarioId: number): Promise<string[]> {
		return await browser.execute(async (id: number) => {
			const app = (window as any).app;
			const dir = `test-output-${id}`;
			async function listRecursive(d: string): Promise<string[]> {
				let results: string[] = [];
				const list = await app.vault.adapter.list(d);
				for (const file of list.files)
					results.push(file.replace(`${dir}/`, ""));
				for (const folder of list.folders)
					results = results.concat(await listRecursive(folder));
				return results;
			}
			if (!(await app.vault.adapter.exists(dir))) return [];
			return await listRecursive(dir);
		}, scenarioId);
	}

	async function clickExport() {
		// Clear notices from earlier steps so only this export's result counts
		await browser.execute(() => {
			document.querySelectorAll(".notice").forEach((n) => n.remove());
		});
		await browser.execute(() => {
			const btn = document.querySelector("button.mod-cta") as HTMLElement;
			if (btn) btn.click();
		});
		await $(".modal-container").waitForExist({
			reverse: true,
			timeout: 40000,
		});
		// The modal closes as soon as the export starts, before the files are
		// written. The plugin shows a notice when it is done.
		let result = "";
		await browser.waitUntil(
			async () => {
				result = await browser.execute(() => {
					const notice = Array.from(
						document.querySelectorAll(".notice"),
					).find((n) =>
						/Successfully exported|Export failed/.test(
							n.textContent || "",
						),
					);
					return notice?.textContent || "";
				});
				return result !== "";
			},
			{
				timeout: 40000,
				timeoutMsg: "Export never reported that it finished",
			},
		);
		if (result.includes("Export failed")) throw new Error(result);
	}

	async function openFile(filePath: string) {
		await browser.execute(async (p: string) => {
			const app = (window as any).app;
			const file = app.vault.getAbstractFileByPath(p);
			if (file) await app.workspace.getLeaf(true).openFile(file);
		}, filePath);
		const fileName = filePath.split("/").pop()!;
		await browser.waitUntil(
			async () => {
				return await browser.execute((name: string) => {
					const app = (window as any).app;
					const activeFile = app.workspace.getActiveFile();
					return activeFile && activeFile.name === name;
				}, fileName);
			},
			{ timeout: 10000 },
		);
	}

	it("Scenario 1: Default Export (Depth 0) - Only Source.md", async () => {
		await openModalAndExpand();
		await resetAll();
		await clickExport();
		const files = await getExportedFiles(currentScenario);
		expect(files).toContain("Source.md");
		expect(files.length).toBe(1);
	});

	it("Scenario 2: Depth 1 + Subfolders - Linked files included", async () => {
		await waitForMetadata("Source.md", "links");
		await openModalAndExpand();
		await resetAll();
		await setSetting("slider", "", 1);
		await waitForUIUpdate(
			(f) => f.includes("Link1.md"),
			"UI never updated to Depth 1",
		);
		await setSetting("toggle", "Maintain Folders", true);
		await clickExport();
		const files = await getExportedFiles(currentScenario);
		expect(files).toContain("Source.md");
		expect(files).toContain("Link1.md");
	});

	it("Scenario 3: Depth 2 - Includes deep links", async () => {
		await waitForMetadata("Source.md", "links");
		await waitForMetadata("Link1.md", "links");
		await openModalAndExpand();
		await resetAll();
		await setSetting("slider", "", 2);
		await waitForUIUpdate(
			(f) => f.includes("Link3.md"),
			"UI never updated to Depth 2",
		);
		await clickExport();
		const files = await getExportedFiles(currentScenario);
		expect(files).toContain("Link3.md");
	});

	it("Scenario 4: Ignore Tag - Excludes matching files", async () => {
		await openModalAndExpand();
		await resetAll();
		await setSetting("slider", "", 1);
		await waitForUIUpdate(
			(f) => f.includes("Link1.md"),
			"UI never updated to Depth 1",
		);
		await setSetting("input", "Tags", "#ignore-me");
		await clickExport();
		const files = await getExportedFiles(currentScenario);
		expect(files.some((f) => f.includes("Link2.md"))).toBe(false);
	});

	it("Scenario 5: Header Hierarchy - Files grouped by headers", async () => {
		await waitForMetadata("Source.md", "headings");
		await openModalAndExpand();
		await resetAll();
		await setSetting("slider", "", 1);
		await setSetting("toggle", "Header Groups", true);
		await clickExport();
		const files = await getExportedFiles(currentScenario);
		expect(files.some((f) => f.includes("Section A"))).toBe(true);
	});

	it("Scenario 6: ZIP Export - Creates export.zip", async () => {
		await openModalAndExpand();
		await resetAll();
		await setSetting("toggle", "Create ZIP", true);
		await clickExport();
		const files = await getExportedFiles(currentScenario);
		expect(files).toContain("export.zip");
	});

	it("Scenario 7: Backlinks Toggle - Includes files that link TO source", async () => {
		await openModalAndExpand();
		await resetAll();
		await setSetting("toggle", "Backlinks ↩️", true);
		await waitForUIUpdate(
			(f) => f.includes("Backlinker.md"),
			"UI never showed Backlinker.md",
		);
		await clickExport();
		const files = await getExportedFiles(currentScenario);
		expect(files).toContain("Source.md");
		expect(files).toContain("Backlinker.md");
	});

	it("Scenario 8: Ignore Folders - Excludes files in ignored folders", async () => {
		await waitForMetadata("Source.md", "links");
		await openModalAndExpand();
		await resetAll();
		await setSetting("slider", "", 1);
		await waitForUIUpdate(
			(f) => f.includes("Link1.md"),
			"UI never updated to Depth 1",
		);
		await setSetting("input", "Folders", "Sub");
		await clickExport();
		const files = await getExportedFiles(currentScenario);
		expect(files).toContain("Source.md");
		expect(files).toContain("Link1.md");
		expect(files.some((f) => f.includes("Link2.md"))).toBe(false);
	});

	it("Scenario 9: File Deselection - Unchecked files excluded", async () => {
		await waitForMetadata("Source.md", "links");
		await openModalAndExpand();
		await resetAll();
		await setSetting("slider", "", 1);
		await waitForUIUpdate(
			(f) => f.includes("Link1.md"),
			"UI never updated to Depth 1",
		);
		// Uncheck Link1.md
		await browser.execute(() => {
			const fileNames = Array.from(
				document.querySelectorAll(".file-name"),
			);
			const link1Name = fileNames.find(
				(el) => el.textContent === "Link1.md",
			);
			if (link1Name) {
				const wrapper =
					link1Name.closest(".file-content-wrapper") ||
					link1Name.closest(".file-tree-item");
				const checkbox = wrapper?.querySelector(
					'input[type="checkbox"]',
				) as HTMLInputElement;
				if (checkbox && checkbox.checked) {
					checkbox.checked = false;
					checkbox.dispatchEvent(
						new Event("change", { bubbles: true }),
					);
				}
			}
		});
		await clickExport();
		const files = await getExportedFiles(currentScenario);
		expect(files).toContain("Source.md");
		expect(files.some((f) => f.includes("Link1.md"))).toBe(false);
	});

	it("Scenario 10: Canvas File Export - Canvas links followed", async () => {
		await openFile("Canvas.canvas");
		await browser.executeObsidianCommand(
			"linked-note-exporter:export-current-file-with-links",
		);
		await $(".modal-container").waitForExist({ timeout: 10000 });
		await browser.execute(() => {
			const header = document.querySelector(".collapsible-header");
			const content = document.querySelector(".collapsible-content");
			if (header && content && !content.classList.contains("open")) {
				(header as HTMLElement).click();
			}
		});
		await browser.waitUntil(
			async () =>
				await browser.execute(
					() => !!document.querySelector(".file-tree-item"),
				),
			{ timeout: 10000, timeoutMsg: "File list never rendered" },
		);
		await resetAll();
		await setSetting("slider", "", 1);
		await waitForUIUpdate(
			(f) => f.includes("Link1.md"),
			"Canvas export UI never showed Link1.md",
		);
		await clickExport();
		const files = await getExportedFiles(currentScenario);
		expect(files).toContain("Canvas.canvas");
		expect(files).toContain("Link1.md");
	});

	it("Scenario 11: Maintain Folders - Subdirectory paths preserved", async () => {
		await waitForMetadata("Source.md", "links");
		await openModalAndExpand();
		await resetAll();
		await setSetting("slider", "", 1);
		await waitForUIUpdate(
			(f) => f.includes("Link1.md"),
			"UI never updated to Depth 1",
		);
		await setSetting("toggle", "Maintain Folders", true);
		await clickExport();
		const files = await getExportedFiles(currentScenario);
		expect(files).toContain("Source.md");
		// Verify subfolder structure is preserved
		expect(
			files.some((f) => f.includes("Sub/") && f.includes("Link2.md")),
		).toBe(true);
	});

	it("Scenario 12: Embedded Images - Binary attachments exported", async () => {
		await waitForMetadata("Source.md", "links");
		await openModalAndExpand();
		await resetAll();
		await setSetting("slider", "", 1);
		await waitForUIUpdate(
			(f) => f.includes("img.png"),
			"UI never showed img.png",
		);
		await clickExport();
		const files = await getExportedFiles(currentScenario);
		expect(files).toContain("img.png");
	});

	it("Scenario 13: Export Cancellation - No files exported", async () => {
		await openModalAndExpand();
		// Click Cancel button (non mod-cta button)
		await browser.execute(() => {
			const buttons = Array.from(
				document.querySelectorAll(
					".modal-button-container button:not(.mod-cta)",
				),
			);
			const cancelBtn = buttons.find(
				(b) => b.textContent === "Cancel",
			) as HTMLElement;
			if (cancelBtn) cancelBtn.click();
		});
		await $(".modal-container").waitForExist({
			reverse: true,
			timeout: 10000,
		});
		const files = await getExportedFiles(currentScenario);
		expect(files.length).toBe(0);
	});

	it("Scenario 14: No File Open - Notice shown, no modal", async () => {
		// Close all workspace leaves (beforeEach already opened Source.md)
		await browser.execute(async () => {
			const app = (window as any).app;
			const leaves = app.workspace.getLeavesOfType("markdown");
			for (const leaf of leaves) {
				leaf.detach();
			}
			// Also close canvas leaves
			const canvasLeaves = app.workspace.getLeavesOfType("canvas");
			for (const leaf of canvasLeaves) {
				leaf.detach();
			}
		});
		// Verify no active file
		await browser.waitUntil(
			async () =>
				await browser.execute(
					() => !(window as any).app.workspace.getActiveFile(),
				),
			{ timeout: 10000, timeoutMsg: "A file is still active" },
		);
		// Run export command — should show Notice, not modal
		await browser.executeObsidianCommand(
			"linked-note-exporter:export-current-file-with-links",
		);
		await browser.waitUntil(
			async () =>
				await browser.execute(() =>
					Array.from(document.querySelectorAll(".notice")).some(
						(n) =>
							n.textContent?.includes(
								"Please open a markdown file first",
							),
					),
				),
			{ timeout: 10000, timeoutMsg: "No-file notice never appeared" },
		);
		// Verify no modal appeared
		const modalExists = await browser.execute(() => {
			return !!document.querySelector(".modal-container");
		});
		expect(modalExists).toBe(false);
	});

	it("Scenario 15: Header Hierarchy Depth 2 - Deep notes inherit the parent's section", async () => {
		await waitForMetadata("Source.md", "headings");
		await waitForMetadata("Link1.md", "links");
		await openModalAndExpand();
		await resetAll();
		await setSetting("slider", "", 2);
		await waitForUIUpdate(
			(f) => f.includes("Link3.md"),
			"UI never updated to Depth 2",
		);
		await setSetting("toggle", "Header Groups", true);
		await clickExport();
		const files = await getExportedFiles(currentScenario);
		// Linked directly from Source.md under Section A / Section B
		expect(files).toContain("Source/Section A/Link1.md");
		expect(files).toContain("Source/Section B/Link2.md");
		// Link3 is only linked from Link1, so it follows Link1 into Section A
		expect(files).toContain("Source/Section A/Link3.md");
		expect(files).not.toContain("Source/Link3.md");
	});

	it("Scenario 16: Maintain Folders and Header Groups switch each other off", async () => {
		await openModalAndExpand();
		await resetAll();
		await setSetting("toggle", "Header Groups", true);
		expect(await isToggleActive("Header Groups")).toBe(true);
		expect(await isToggleActive("Maintain Folders")).toBe(false);

		await setSetting("toggle", "Maintain Folders", true);
		expect(await isToggleActive("Maintain Folders")).toBe(true);
		expect(await isToggleActive("Header Groups")).toBe(false);

		await setSetting("toggle", "Header Groups", true);
		expect(await isToggleActive("Header Groups")).toBe(true);
		expect(await isToggleActive("Maintain Folders")).toBe(false);
		await closeModal();
	});

	it("Scenario 17: File list shows counts, icons and backlinks", async () => {
		await waitForMetadata("Source.md", "links");
		await openModalAndExpand();
		await resetAll();
		await setSetting("slider", "", 1);
		await setSetting("toggle", "Backlinks ↩️", true);
		await waitForUIUpdate(
			(f) => f.includes("Backlinker.md") && f.includes("Link2.md"),
			"UI never showed the depth 1 files and the backlink",
		);
		const ui = await browser.execute(() => {
			const icons: Record<string, string> = {};
			document.querySelectorAll(".file-tree-item").forEach((item) => {
				const name =
					item.querySelector(".file-name")?.textContent || "";
				icons[name] =
					item.querySelector(".file-icon")?.textContent || "";
			});
			return {
				icons,
				rows: document.querySelectorAll(".file-tree-item").length,
				included: document.querySelector(".stat-item")?.textContent,
				selected: document.querySelector(".file-meta")?.textContent,
			};
		});
		// Files exported by earlier scenarios live in the vault too (an exported
		// Backlinker.md is a second backlink), so check the expected files are
		// listed and that the counters match the rows shown, not a fixed number
		expect(Object.keys(ui.icons).sort()).toEqual(
			expect.arrayContaining([
				"Backlinker.md",
				"Link1.md",
				"Link2.md",
				"Source.md",
				"img.png",
			]),
		);
		expect(ui.icons["Source.md"]).toBe("📄");
		expect(ui.icons["img.png"]).toBe("🖼️");
		expect(ui.icons["Backlinker.md"]).toBe("↩️");
		expect(ui.rows).toBeGreaterThanOrEqual(5);
		expect(ui.included).toBe(`${ui.rows} included`);
		expect(ui.selected).toBe(`${ui.rows} selected`);
		await closeModal();
	});

	it("Scenario 18: Settings tab shows, saves and resets the settings", async () => {
		// Drive the plugin's tab through Obsidian's own settings screen
		await browser.execute(async () => {
			const app = (window as any).app;
			app.setting.open();
			app.setting.openTabById("linked-note-exporter");
		});
		await browser.waitUntil(
			async () =>
				await browser.execute(
					() =>
						!!(window as any).app.setting.contentEl.querySelector(
							".vertical-tab-content .setting-item",
						),
				),
			{ timeout: 10000, timeoutMsg: "Settings tab never rendered" },
		);

		/** Run a step inside the open tab: row(name) finds a setting row by its name */
		async function inTab<T>(step: string, arg?: unknown): Promise<T> {
			return await browser.execute(
				(code: string, a: unknown) => {
					const app = (window as any).app;
					const plugin = app.plugins.plugins["linked-note-exporter"];
					const row = (name: string) =>
						Array.from(
							app.setting.contentEl.querySelectorAll(
								".vertical-tab-content .setting-item",
							),
						).find(
							(r: any) =>
								r.querySelector(".setting-item-name")
									?.textContent === name,
						) as HTMLElement;
					return new Function("app", "plugin", "row", "arg", code)(
						app,
						plugin,
						row,
						a,
					);
				},
				step,
				arg,
			);
		}

		const names = await inTab<string[]>(
			`return Array.from(app.setting.contentEl.querySelectorAll(
				".vertical-tab-content .setting-item-name")).map((n) => n.textContent);`,
		);
		expect(names).toEqual([
			"Linked Notes Depth",
			"Create ZIP Archive",
			"Maintain Vault Folders",
			"Organize by Headers",
			"Include Backlinks",
			"Folders to skip",
			"Tags to skip",
			"Reset to Defaults",
		]);
		expect(
			await inTab<string>(
				`return row("Linked Notes Depth").querySelector("input.slider").max;`,
			),
		).toBe("10");

		// Toggles save, and folders and header groups switch each other off
		const checked = (name: string) =>
			inTab<boolean>(
				`return row(arg).querySelector(".checkbox-container").classList.contains("is-enabled");`,
				name,
			);
		const flip = (name: string) =>
			inTab(
				`row(arg).querySelector("input[type=checkbox]").click();`,
				name,
			);
		const settings = () =>
			inTab<Record<string, unknown>>(`return { ...plugin.settings };`);

		/** Wait until the stored settings and the toggles show the expected state */
		async function expectState(
			stored: Record<string, unknown>,
			toggles: Record<string, boolean> = {},
		) {
			let last = "";
			await browser
				.waitUntil(
					async () => {
						const current = await settings();
						const shown: Record<string, boolean> = {};
						for (const name of Object.keys(toggles))
							shown[name] = await checked(name);
						last = JSON.stringify({ current, shown });
						return (
							Object.entries(stored).every(
								([k, v]) =>
									JSON.stringify(current[k]) ===
									JSON.stringify(v),
							) &&
							Object.entries(toggles).every(
								([n, v]) => shown[n] === v,
							)
						);
					},
					{
						timeout: 10000,
						timeoutMsg: "Settings tab state never matched",
					},
				)
				.catch(() => {
					throw new Error(
						`Expected ${JSON.stringify({
							stored,
							toggles,
						})}, last ${last}`,
					);
				});
		}

		await flip("Create ZIP Archive");
		await flip("Maintain Vault Folders");
		await expectState(
			{ zipOutput: true, keepFolderStructure: true },
			{ "Create ZIP Archive": true, "Maintain Vault Folders": true },
		);

		await flip("Organize by Headers");
		await expectState(
			{ useHeaderHierarchy: true, keepFolderStructure: false },
			{ "Organize by Headers": true, "Maintain Vault Folders": false },
		);

		await flip("Maintain Vault Folders");
		await expectState(
			{ keepFolderStructure: true, useHeaderHierarchy: false },
			{ "Organize by Headers": false },
		);

		// Skip lists are saved as trimmed entries
		await inTab(
			`const input = row(arg).querySelector("input[type=text]");
			input.value = " Templates, Archive ,, ";
			input.dispatchEvent(new Event("input", { bubbles: true }));
			input.dispatchEvent(new Event("change", { bubbles: true }));`,
			"Folders to skip",
		);
		await expectState({ ignoreFolders: ["Templates", "Archive"] });

		// Reset restores the defaults and the controls show them
		await inTab(
			`row("Reset to Defaults").querySelector("button").click();`,
		);
		await expectState(
			{
				linkDepth: 1,
				zipOutput: false,
				keepFolderStructure: false,
				useHeaderHierarchy: false,
				includeBacklinks: false,
				ignoreFolders: [],
				ignoreTags: [],
			},
			{ "Create ZIP Archive": false, "Maintain Vault Folders": false },
		);
		expect(await settings()).toEqual({
			linkDepth: 1,
			zipOutput: false,
			keepFolderStructure: false,
			useHeaderHierarchy: false,
			includeBacklinks: false,
			ignoreFolders: [],
			ignoreTags: [],
		});
		expect(
			await inTab<string>(
				`return row("Folders to skip").querySelector("input[type=text]").value;`,
			),
		).toBe("");

		await browser.execute(() => (window as any).app.setting.close());
	});

	it("Scenario 19: Desktop folder picker - Electron dialog is available", async () => {
		// The other scenarios mock the picker, so check the real dialog lookup
		const hasDialog = await browser.execute(async () => {
			const service = (window as any).app.plugins.plugins[
				"linked-note-exporter"
			].exportService;
			const dialog = await service.getElectronDialog();
			return typeof dialog?.showOpenDialog === "function";
		});
		expect(hasDialog).toBe(true);
	});
});
