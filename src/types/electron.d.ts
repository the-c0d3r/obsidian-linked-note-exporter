// Electron is provided by Obsidian's desktop runtime and is not installed as a dependency
declare module "electron" {
	export const remote:
		| {
				dialog?: {
					showOpenDialog(options: {
						properties: string[];
					}): Promise<{ canceled: boolean; filePaths: string[] }>;
				};
		  }
		| undefined;
}
