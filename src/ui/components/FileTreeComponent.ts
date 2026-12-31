import { TFile, App } from "obsidian";
import { FilterUtils } from "../../utils/filter-utils";
import { FilteredFile } from "../../types";

const IMAGE_EXTENSIONS = ["png", "jpg", "jpeg", "gif", "svg", "webp"];

/**
 * Icon shown next to a file in the export list
 */
export function getFileIcon(extension: string, isBacklink: boolean): string {
	const ext = extension.toLowerCase();
	if (isBacklink) return "↩️";
	if (ext === "md" || ext === "pdf") return "\uD83D\uDCC4"; // 📄
	if (ext === "canvas" || IMAGE_EXTENSIONS.includes(ext)) {
		return "\uD83D\uDDBC\uFE0F"; // 🖼️
	}
	return "\uD83D\uDCCE"; // 📎
}

export interface FileTreeContext {
	app: App;
	filesToExport: Map<string, TFile>;
	filteredFiles: Map<string, FilteredFile>;
	fileCheckboxes: Map<string, HTMLInputElement>;
	childrenMap: Map<string, Set<string>>;
	backlinksSet: Set<string>;
	// Read on every render because the inputs are created after this component
	getIgnoreFolders: () => string[];
	getIgnoreTags: () => string[];
	updateSelectedCount: () => void;
	updateSourceInfo: () => void;
}

export class FileTreeComponent {
	private visitedPaths = new Set<string>();
	private ignoreFolders: string[] = [];
	private ignoreTags: string[] = [];

	constructor(private context: FileTreeContext) {}

	render(container: HTMLElement, sourceFile: TFile) {
		this.visitedPaths.clear();
		this.ignoreFolders = this.context.getIgnoreFolders();
		this.ignoreTags = this.context.getIgnoreTags();
		this.renderTreeRecursive(container, sourceFile.path, 0);
		this.context.updateSourceInfo();
	}

	/**
	 * Sort files: markdown files first, then by name
	 */
	private sortFiles(files: TFile[]): TFile[] {
		return files.sort((a, b) => {
			if (a.extension === "md" && b.extension !== "md") return -1;
			if (a.extension !== "md" && b.extension === "md") return 1;
			return a.name.localeCompare(b.name);
		});
	}

	private renderTreeRecursive(
		container: HTMLElement,
		filePath: string,
		depth: number,
	) {
		if (this.visitedPaths.has(filePath)) return;
		this.visitedPaths.add(filePath);

		let file = this.context.filesToExport.get(filePath);
		let isFiltered = false;
		let filteredItem: FilteredFile | undefined;

		// If not in export list, check filtered list
		if (!file) {
			filteredItem = this.context.filteredFiles.get(filePath);
			if (filteredItem) {
				file = filteredItem.file;
				isFiltered = true;
			}
		}
		if (!file) return;

		this.createTreeNode(container, file, depth, isFiltered);

		const children = this.context.childrenMap.get(filePath);
		if (children && children.size > 0) {
			const sortedChildren = this.sortFiles(
				Array.from(children)
					.map((childPath) => {
						return (
							this.context.filesToExport.get(childPath) ||
							this.context.filteredFiles.get(childPath)?.file
						);
					})
					.filter(Boolean) as TFile[],
			);

			sortedChildren.forEach((child) => {
				this.renderTreeRecursive(container, child.path, depth + 1);
			});
		}
	}

	private createTreeNode(
		container: HTMLElement,
		file: TFile,
		depth: number,
		isFiltered: boolean,
	) {
		const item = container.createDiv({
			cls: `file-tree-item${isFiltered ? " filtered" : ""}`,
		});

		// Tree Indent - one invisible spacer per level (none for the root node)
		const treeIndent = item.createDiv({ cls: "tree-indent" });
		for (let i = 0; i < depth; i++) {
			treeIndent.createDiv({ cls: "tree-line tree-spacer", text: "  " });
		}

		const wrapper = item.createDiv({ cls: "file-content-wrapper" });
		// Root node has no additional margin (default is 0)

		const checkbox = wrapper.createEl("input", { type: "checkbox" });
		checkbox.checked = !isFiltered;
		checkbox.disabled = isFiltered;
		if (!isFiltered) {
			this.context.fileCheckboxes.set(file.path, checkbox);
			// Update selected count when checkbox changes
			checkbox.addEventListener("change", () => {
				this.context.updateSelectedCount();
			});
		}

		// Icon - choose based on file extension or backlink status
		const icon = wrapper.createSpan({
			cls: "file-icon",
			text: getFileIcon(
				file.extension,
				this.context.backlinksSet.has(file.path),
			),
		});
		if (isFiltered) icon.addClass("icon-filtered");

		// Details
		const details = wrapper.createDiv({ cls: "file-details" });
		details.createDiv({ cls: "file-name", text: file.name });

		// File path - highlight matching folder in red if filtered
		const pathEl = details.createDiv({ cls: "file-path" });
		const matchingFolder = this.ignoreFolders.find(
			(folder) =>
				file.path === folder || file.path.startsWith(folder + "/"),
		);

		if (isFiltered && matchingFolder) {
			const escapedFolder = matchingFolder.replace(
				/[.*+?^${}()|[\]\\]/g,
				"\\$&",
			);
			const regex = new RegExp(`(${escapedFolder})`, "i");
			const parts = file.path.split(regex);
			pathEl.empty();
			parts.forEach((part) => {
				if (regex.test(part)) {
					pathEl.createSpan({
						text: part,
						cls: "tag-ignored",
					});
				} else {
					pathEl.createSpan({ text: part });
				}
			});
		} else {
			pathEl.textContent = file.path;
		}

		// Tags - highlight matching tag in red if filtered by tag
		const tags = FilterUtils.getFileTags(file, this.context.app);
		if (tags.length > 0) {
			const tagContainer = wrapper.createDiv({ cls: "file-tags" });
			tags.forEach((tag) => {
				const tagEl = tagContainer.createSpan({
					cls: "tag",
					text: tag,
				});
				// Use FileUtils for reliable matching (handles wildcards like /*)
				if (
					isFiltered &&
					FilterUtils.matchesIgnore(tag, this.ignoreTags)
				) {
					tagEl.addClass("tag-ignored");
				}
			});
		}
	}
}
