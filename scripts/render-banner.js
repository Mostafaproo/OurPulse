// Draws the Home tab pictures from slack/banner.html with headless Edge (or Chrome): npm run banner
// banner.png = all 3 cards in one picture; card-1.png … card-3.png = one card each (for the carousel)
import { spawnSync } from "node:child_process";
import { existsSync, rmSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const BROWSERS = [
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
];
const browser = process.env.BROWSER_PATH || BROWSERS.find((p) => existsSync(p));
if (!browser) {
  console.error("No Edge or Chrome found. Set BROWSER_PATH to the browser's full path and try again");
  process.exit(1);
}

const dir = path.resolve("slack");
const page = pathToFileURL(path.join(dir, "banner.html")).href;
// size = the page in CSS pixels; scale 2 = a sharper picture (1200x900 for a card)
const PICTURES = [
  { file: "banner.png", query: "", size: "1600,460", scale: 1 },
  { file: "card-1.png", query: "?card=1", size: "600,450", scale: 2 },
  { file: "card-2.png", query: "?card=2", size: "600,450", scale: 2 },
  { file: "card-3.png", query: "?card=3", size: "600,450", scale: 2 },
];

for (const { file, query, size, scale } of PICTURES) {
  const out = path.join(dir, file);
  rmSync(out, { force: true }); // so an old picture can't pass for a new one
  spawnSync(browser, [
    "--headless=new",
    "--hide-scrollbars",
    "--default-background-color=00000000",
    `--window-size=${size}`,
    `--force-device-scale-factor=${scale}`,
    `--screenshot=${out}`,
    page + query,
  ], { stdio: "ignore" });
  if (!existsSync(out)) {
    console.error(`❌ Could not draw slack/${file}`);
    process.exit(1);
  }
  console.log(`✅ slack/${file}`);
}
