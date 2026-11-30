const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { createRequire } = require("node:module");
const { Arch, Platform, build } = require("electron-builder");
const config = require("../package.json");

async function main() {
  let nativeDirectory;
  try {
    if (process.platform === "win32" && !process.env.ELECTRON_BUILDER_NSIS_DIR) {
      const requireBuilder = createRequire(require.resolve("electron-builder"));
      const { getMakeNsisPath } = requireBuilder("app-builder-lib/out/toolsets/windows");
      const { path: entrypoint } = await getMakeNsisPath(config.build.toolsets.nsis);
      const bundle = path.dirname(entrypoint);
      const windows = path.join(bundle, "windows");

      // Use the binary from the verified NSIS toolset directly. The .cmd wrapper
      // reparses NSIS switches containing quotes, including OutFile.
      nativeDirectory = await fs.mkdtemp(path.join(os.tmpdir(), "apollo-nsis-"));
      await fs.cp(windows, nativeDirectory, { recursive: true });
      // Bin already contains the real compiler. The executable at the root is
      // a launcher that expects Bin beside it, so keep the layout supplied by NSIS.
      await fs.access(path.join(nativeDirectory, "Bin", "makensis.exe"));
      await fs.copyFile(path.join(bundle, "elevate.exe"), path.join(nativeDirectory, "elevate.exe"));
      process.env.ELECTRON_BUILDER_NSIS_DIR = nativeDirectory;
    }
    const artifacts = await build({ targets: Platform.WINDOWS.createTarget(["nsis"], Arch.x64), publish: "never" });
    const installer = artifacts.find(file => path.basename(file) === "Apollo-PDV-Setup.exe");
    if (!installer || !(await fs.stat(installer)).size) {
      throw new Error("O empacotador não gerou Apollo-PDV-Setup.exe.");
    }
  } finally {
    if (nativeDirectory) await fs.rm(nativeDirectory, { recursive: true, force: true });
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
