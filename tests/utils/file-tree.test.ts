import { getFileIcon } from "../../src/ui/components/FileTreeComponent";

describe("getFileIcon", () => {
	const NOTE = "📄"; // 📄
	const PICTURE = "🖼️"; // 🖼️
	const CLIP = "📎"; // 📎
	const BACKLINK = "↩️";

	it("shows a page for notes and PDFs", () => {
		expect(getFileIcon("md", false)).toBe(NOTE);
		expect(getFileIcon("pdf", false)).toBe(NOTE);
	});

	it("shows a picture for canvases and images", () => {
		expect(getFileIcon("canvas", false)).toBe(PICTURE);
		for (const ext of ["png", "jpg", "jpeg", "gif", "svg", "webp"]) {
			expect(getFileIcon(ext, false)).toBe(PICTURE);
		}
	});

	it("shows a paperclip for every other attachment", () => {
		expect(getFileIcon("zip", false)).toBe(CLIP);
		expect(getFileIcon("mp3", false)).toBe(CLIP);
		expect(getFileIcon("", false)).toBe(CLIP);
	});

	it("ignores the case of the extension", () => {
		expect(getFileIcon("PNG", false)).toBe(PICTURE);
		expect(getFileIcon("MD", false)).toBe(NOTE);
	});

	it("shows the backlink arrow whatever the file type", () => {
		expect(getFileIcon("md", true)).toBe(BACKLINK);
		expect(getFileIcon("png", true)).toBe(BACKLINK);
	});
});
