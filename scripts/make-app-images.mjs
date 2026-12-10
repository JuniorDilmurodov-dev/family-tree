// Makes the app icons and the iPhone/iPad splash screens from public/icons/icon.svg.
// Run after changing the icon:  node scripts/make-app-images.mjs
// Needs Playwright with Chromium installed globally (preinstalled in Claude cloud sessions).
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

// Playwright is not a project dependency: it is found globally (NODE_PATH="$(npm root -g)").
const { chromium } = createRequire(import.meta.url)("playwright");
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const svg = fs.readFileSync(path.join(root, "public/icons/icon.svg"), "utf8");
const svgUrl = `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;

const CREAM = "#fbf7f0";
const GREEN = "#2f6b4f";

// The tree drawn without the rounded corners, for icons the phone rounds itself.
const square = svg.replace('rx="112"', 'rx="0"');
const squareUrl = `data:image/svg+xml;base64,${Buffer.from(square).toString("base64")}`;
// Maskable: Android may cut it to a circle, so shrink the tree into the safe zone.
const maskable = square.replace(/(<ellipse[\s\S]*<\/svg>)/, (m) =>
  `<g transform="translate(256 256) scale(0.8) translate(-256 -256)">${m.replace("</svg>", "")}</g></svg>`,
);
const maskableUrl = `data:image/svg+xml;base64,${Buffer.from(maskable).toString("base64")}`;

// Portrait screens: CSS width, height, pixel ratio.
const screens = [
  [440, 956, 3], // iPhone 16/17 Pro Max
  [402, 874, 3], // iPhone 16/17 Pro, 17
  [420, 912, 3], // iPhone Air
  [430, 932, 3], // iPhone 14/15 Pro Max, 15/16 Plus
  [393, 852, 3], // iPhone 14 Pro, 15, 15 Pro, 16
  [428, 926, 3], // iPhone 12/13 Pro Max, 14 Plus
  [390, 844, 3], // iPhone 12, 13, 14, 16e
  [375, 812, 3], // iPhone X, XS, 11 Pro, 12/13 mini
  [414, 896, 3], // iPhone XS Max, 11 Pro Max
  [414, 896, 2], // iPhone XR, 11
  [414, 736, 3], // iPhone 8 Plus
  [375, 667, 2], // iPhone 8, SE 2/3
  [320, 568, 2], // iPhone SE 1
  [1024, 1366, 2], // iPad Pro 12.9/13
  [834, 1194, 2], // iPad Pro 11
  [820, 1180, 2], // iPad Air
  [768, 1024, 2], // iPad mini, older iPads
];

function splashHtml() {
  return `<!doctype html><html><body style="margin:0;height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:20px;background:${CREAM};font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif">
  <img src="${svgUrl}" style="width:128px;height:128px;border-radius:28px;box-shadow:0 10px 30px rgba(36,83,61,.25)">
  <div style="font-size:30px;font-weight:700;color:${GREEN}">Oila Daraxti</div>
  <div style="font-size:16px;color:#6f655a;margin-top:-12px">Family Tree · Семейное древо</div>
  </body></html>`;
}

{
  const browser = await chromium.launch();
  const icon = async (url, size, file) => {
    const page = await browser.newPage({ viewport: { width: size, height: size } });
    await page.setContent(`<body style="margin:0"><img src="${url}" style="width:${size}px;height:${size}px;display:block"></body>`);
    await page.screenshot({ path: path.join(root, "public/icons", file), omitBackground: true });
    await page.close();
  };
  await icon(svgUrl, 192, "icon-192.png");
  await icon(svgUrl, 512, "icon-512.png");
  await icon(maskableUrl, 512, "icon-maskable-512.png");
  await icon(squareUrl, 180, "apple-touch-icon.png");

  fs.mkdirSync(path.join(root, "public/splash"), { recursive: true });
  const list = [];
  for (const [w, h, r] of screens) {
    const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: r });
    await page.setContent(splashHtml());
    const file = `splash-${w * r}x${h * r}.png`;
    await page.screenshot({ path: path.join(root, "public/splash", file) });
    await page.close();
    list.push({ url: `/splash/${file}`, media: `(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${r}) and (orientation: portrait)` });
  }
  await browser.close();
  fs.writeFileSync(path.join(root, "src/lib/splash-screens.json"), JSON.stringify(list, null, 2) + "\n");
  console.log(`Made 4 icons and ${list.length} splash screens.`);
}
