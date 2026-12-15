// A renamed Electron binary still has a linker signature. Seal the entire bundle
// even for local previews, where there is no Developer ID certificate.
const developerId = Boolean(process.env.CSC_LINK || process.env.CSC_NAME);

module.exports = {
  appId: 'com.iriiv.slopstudio',
  productName: 'Slop Studio',
  electronVersion: require('./package.json').devDependencies.electron,
  directories: { app: 'app', output: '../release' },
  artifactName: 'SlopStudio-${version}-${os}-${arch}.${ext}',
  icon: 'icon.png',
  npmRebuild: false,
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
