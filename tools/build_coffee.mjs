import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadShaders, prepare, swap, unit } from "./field.mjs";
import { loadType } from "./type.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const [site, mode] = process.argv.slice(2);
if (!site) throw new Error("Usage: node tools/build_coffee.mjs <portfolio folder> [still]");
const settings = JSON.parse(readFileSync(join(here, "settings.json"), "utf8"));
const card = settings.coffee;
const colors = settings.themes.dark;
const { seconds, fps, turns } = card.loop;
const count = seconds * fps;
const outline = await loadType(site);
const { chromium } = createRequire(join(site, "package.json"))("playwright");

const mug = swap(readFileSync(join(site, "logo/happy_logo.js"), "utf8"), [
  ["const float VIEW = 0.2333;", `const float VIEW = ${card.mug.view};\nconst vec2 TALL = vec2(1.0, ${card.mug.tall});`],
  ["vec2 q = abs(p) + 1e-5;", "vec2 q = abs(p / TALL) + 1e-5;"],
  ["vec2 q = abs(p.xy) + 1e-4;", "vec2 q = abs(p.xy / TALL) + 1e-4;"],
  ["float surface(vec2 p) {", `float handle(vec3 p) {
  vec2 ring = vec2(length((p.xy - vec2(0.98, -0.04)) * vec2(1.0, 0.80)) - 0.40, p.z);
  return (length(ring * vec2(1.0, 0.85)) - 0.125) * 0.80;
}

float surface(vec2 p) {`],
  ["float body = tile(p);", "float body = smin(tile(p), handle(p), 0.10);"],
  ["uStretch * vec3(1.02, 1.02, DEPTH + 0.16)", "uStretch * vec3(1.58, 1.02 * TALL.y, DEPTH + 0.16)"],
], "Website mascot");

function dress({ card, pill, count }) {
  const { Character, Painter, linear } = HappyLogoParts;
  const { seconds, fps } = card.loop;
  const { size, x, y } = card.mug;
  const pen = window.pen;
  const glass = document.createElement("canvas");
  glass.width = glass.height = size * 2;
  const painter = new Painter(glass);
  const actor = new Character();
  const look = { rise: 0, field: linear(card.mug.field), shadow: 1 };
  let playing;
  const act = (frame) => {
    const time = (frame / fps + card.acting.start) % seconds, turn = 2 * Math.PI * time / seconds;
    const scene = card.acting.scenes.find(({ until }) => time < until);
    actor.pose(scene.face, { wink: scene.wink });
    actor.springs.squash.target = scene.squash ?? 0;
    if (scene !== playing) actor.springs.pop.speed = scene.pop ?? 0;
    playing = scene;
    const shake = (scene.shake ?? 0) * Math.sin(time * 19);
    actor.aim(Math.sin(turn * 2) * 0.05 + (scene.pitch ?? 0), -0.16 + Math.sin(turn) * 0.12, (scene.roll ?? 0) + shake);
    actor.advance(1 / fps);
    look.rise = Math.sin(turn * 2) * 0.018;
  };
  for (let frame = 0; frame < count; frame += 1) act(frame);
  const steam = (phase) => {
    const { cell, rise, puffs, sway } = card.steam;
    const reach = size / 2;
    const top = y - size * card.steam.start, wide = Math.ceil(reach / cell), tall = Math.ceil(rise / cell);
    for (let row = 0; row < tall; row += 1) for (let column = -wide; column < wide; column += 1) {
      const up = row / tall, across = (column + 0.5) * cell;
      let mist = 0;
      for (const puff of puffs) {
        const bend = Math.sin(up * 5.2 - phase * puff.turns + puff.start) * sway * (0.25 + up);
        const gap = (across - puff.x - bend) / (puff.width * (0.7 + up * 0.7));
        const pulse = 0.84 + 0.16 * Math.sin(up * 6.0 - phase * puff.turns * 2 + puff.start * 1.7);
        mist += Math.exp(-gap * gap) * pulse;
      }
      const fade = Math.min(1, up * 5) * (1 - up) ** 0.9;
      const step = Math.round(Math.min(1, mist * fade) * 7) / 7;
      if (!step) continue;
      pen.fillStyle = `rgb(255 244 236 / ${step * 0.92})`;
      pen.fillRect(Math.round(x + card.steam.shift + across), Math.round(top - row * cell), cell, cell);
    }
  };
  const label = new Path2D(pill.d);
  window.layers.push((phase) => {
    act(Math.round(phase / (2 * Math.PI) * count));
    steam(phase);
    painter.draw(actor.state(), look);
    pen.imageSmoothingQuality = "high";
    pen.drawImage(glass, x - size / 2, y - size / 2, size, size);
    pen.fillStyle = pill.fill;
    pen.beginPath();
    pen.roundRect(pill.x, pill.y, pill.width, pill.height, pill.height / 2);
    pen.fill();
    pen.fillStyle = pill.ink;
    pen.fill(label);
  });
}

const { pill } = card;
const label = outline(pill.text, { x: pill.x + pill.pad, y: pill.y + pill.height / 2 + pill.size * 0.35, size: pill.size, weight: 700 });
const lines = card.lines.map((line) => ({ d: outline(line.text, line).d, color: colors[line.color] }));
const work = mkdtempSync(join(tmpdir(), "profile_coffee_"));
try {
  const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--enable-gpu", "--use-angle=d3d11"] });
  try {
    const page = await browser.newPage();
    page.on("pageerror", (error) => { throw error; });
    await page.addScriptTag({ content: mug });
    await page.evaluate(prepare, { ...loadShaders(site), banner: card, turns, light: 0, dark: unit(card.background.dark), pale: unit(card.background.light), lines });
    await page.evaluate(dress, { card, count, pill: { ...pill, d: label.d, width: label.width + pill.pad * 2 } });
    for (let frame = 0; frame < (mode === "still" ? 1 : count); frame += 1) {
      const data = await page.evaluate((phase) => window.paint(phase), (2 * Math.PI * frame) / count);
      writeFileSync(join(work, `${String(frame).padStart(5, "0")}.png`), Buffer.from(data, "base64"));
    }
  } finally {
    await browser.close();
  }
  execFileSync("python", ["-I", join(here, "pack_frames.py"), work, join(here, "..", "assets", "coffee"), String(fps), JSON.stringify(card.encoding)], { stdio: "inherit" });
} finally {
  rmSync(work, { recursive: true, force: true });
}
