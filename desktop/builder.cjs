// A renamed Electron binary still has a linker signature. Seal the entire bundle
// even for local previews, where there is no Developer ID certificate.
const developerId = Boolean(process.env.CSC_LINK || process.env.CSC_NAME);
const { rm, rmdir } = require('node:fs/promises');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const staging = new Set();

module.exports = {
  appId: 'com.iriiv.slopstudio',
  productName: 'Slop Studio',
  electronVersion: require('./package.json').devDependencies.electron,
  directories: { app: 'app', output: '../release' },
  artifactName: 'SlopStudio-${version}-${os}-${arch}.${ext}',
  icon: 'icon.png',
  npmRebuild: false,
  // Finder indexes unpacked Electron apps inside the checkout too. Remember
  // only this build's DMG staging directories, leaving explicit --dir builds alone.
  afterPack({ electronPlatformName, targets, appOutDir }) {
    if (electronPlatformName === 'darwin' && targets.some(t => t.name === 'dmg')) {
      staging.add(path.resolve(appOutDir));
    }
  },
  async afterAllArtifactBuild({ outDir, artifactPaths }) {
    if (!artifactPaths.some(file => file.endsWith('.dmg'))) return [];
    for (const dir of staging) {
      if (path.dirname(dir) !== path.resolve(outDir) || !/^mac(?:-arm64|-x64|-universal)?$/.test(path.basename(dir))) continue;
      const bundle = path.join(dir, 'Slop Studio.app');
      // Some macOS versions retain an Open With entry after a bundle disappears.
      if (process.platform === 'darwin') {
        spawnSync('/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister',
          ['-u', bundle], { timeout: 5000 });
      }
      await rm(bundle, { recursive: true, force: true });
      await rmdir(dir).catch(error => {
        if (error.code !== 'ENOTEMPTY' && error.code !== 'ENOENT') throw error;
      });
    }
    staging.clear();
    return [];
  },
  win: { target: ['nsis', 'portable'] },
  nsis: { oneClick: false, perMachine: false, allowToChangeInstallationDirectory: true,
    artifactName: 'SlopStudio-${version}-win-${arch}-Setup.exe' },
  portable: { artifactName: 'SlopStudio-${version}-win-${arch}-Portable.exe' },
  mac: {
    icon: 'icon-mac.png',
    target: ['dmg'], category: 'public.app-category.developer-tools',
    type: 'distribution', forceCodeSigning: true,
    ...(developerId ? {} : { identity: '-', notarize: false }),
  },
  linux: { target: ['AppImage', 'deb'], category: 'Development', executableName: 'slop-studio' },
};
