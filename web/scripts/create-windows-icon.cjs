/* Creates a clean Windows icon from the chef-mark source supplied for Counter. */
const fs = require("node:fs");
const path = require("node:path");
const { PNG } = require("pngjs");
const pngToIco = require("png-to-ico");

const source = process.env.COUNTER_ICON_SOURCE || path.join(process.env.TEMP || "", "codex-clipboard-2da21fb5-a914-492e-8669-3dfc212c1936.png");
const assets = path.join(__dirname, "..", "assets");
const pngTarget = path.join(assets, "counter-chef.png");
const icoTarget = path.join(assets, "counter-chef.ico");

if (!fs.existsSync(source)) throw new Error(`Icon source was not found: ${source}`);
fs.mkdirSync(assets, { recursive: true });

const image = PNG.sync.read(fs.readFileSync(source));
for (let offset = 0; offset < image.data.length; offset += 4) {
  const red = image.data[offset];
  const green = image.data[offset + 1];
  const blue = image.data[offset + 2];
  // The supplied artwork has an almost-white solid background.  Preserve the
  // anti-aliased orange edges while making only neutral near-white pixels clear.
  if (red > 245 && green > 245 && blue > 245 && Math.max(red, green, blue) - Math.min(red, green, blue) < 8) image.data[offset + 3] = 0;
}
fs.writeFileSync(pngTarget, PNG.sync.write(image));
pngToIco(pngTarget).then((ico) => fs.writeFileSync(icoTarget, ico));
