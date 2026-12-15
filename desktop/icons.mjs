import { Resvg } from '@resvg/resvg-js';
import { readFile, writeFile } from 'node:fs/promises';

const publicDir = new URL('../client/public/', import.meta.url);
const source = await readFile(new URL('slop-studio.svg', publicDir));

function render(size, svg = source) {
  return new Resvg(svg, { fitTo: { mode: 'width', value: size } }).render().asPng();
}

export async function buildDesktopIcons() {
  const icon = render(1024);
  // Match the footprint of other macOS Dock icons, keeping the web mark full bleed.
  const mac = render(1024, `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"
    width="1024" height="1024">
    <image x="100" y="100" width="824" height="824" xlink:href="data:image/svg+xml;base64,${source.toString('base64')}"/>
  </svg>`);
  await writeFile(new URL('icon.png', import.meta.url), icon);
  await writeFile(new URL('icon-mac.png', import.meta.url), mac);
  await writeFile(new URL('app/icon.png', import.meta.url), process.platform === 'darwin' ? mac : icon);
}

// Run `npm run icons --prefix desktop` after changing the SVG. Web-only builds
// can serve these checked-in fallbacks without installing Electron.
if (import.meta.main) {
  await writeFile(new URL('slop-studio-32.png', publicDir), render(32));
  await writeFile(new URL('apple-touch-icon.png', publicDir), render(180));
}
