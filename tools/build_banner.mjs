import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadShaders, prepare, unit } from "./field.mjs";
import { loadType } from "./type.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const site = process.argv[2];
if (!site) throw new Error("Usage: node tools/build_banner.mjs <portfolio folder> [still]");
const flags = process.argv.slice(3);
const settings = JSON.parse(readFileSync(join(here, "settings.json"), "utf8"));
const banner = settings.banner;
const { seconds, backgroundFps, turns } = banner.loop;
const count = flags.includes("still") ? 1 : Math.round(seconds * backgroundFps);
const outline = await loadType(site);
const { chromium } = createRequire(join(site, "package.json"))("playwright");

const { field, dither } = loadShaders(site);
const work = mkdtempSync(join(tmpdir(), "profile_banner_"));
try {
  const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--enable-gpu", "--use-angle=d3d11"] });
  try {
    for (const [theme, colors] of Object.entries(settings.themes)) {
      const page = await browser.newPage();
      const lines = banner.lines.map((line) => ({ d: outline(line.text, line).d, color: colors[line.color] }));
      await page.evaluate(prepare, { field, dither, banner, turns, light: theme === "light" ? 1 : 0, dark: unit(banner.background.dark), pale: unit(banner.background.light), lines });
      mkdirSync(join(work, theme));
      for (let frame = 0; frame < count; frame += 1) {
        const data = await page.evaluate((phase) => window.paint(phase), (2 * Math.PI * frame) / count);
        writeFileSync(join(work, theme, `${String(frame).padStart(5, "0")}.png`), Buffer.from(data, "base64"));
      }
      await page.close();
    }
  } finally {
    await browser.close();
  }
  for (const theme of Object.keys(settings.themes)) {
    execFileSync("python", ["-I", join(here, "pack_frames.py"), join(work, theme), join(here, "..", "assets", `banner_${theme}`), String(backgroundFps), JSON.stringify(banner.encoding)], { stdio: "inherit" });
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
