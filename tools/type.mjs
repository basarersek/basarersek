import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

export async function loadType(site) {
  const need = createRequire(join(site, "package.json"));
  const { create } = await import(pathToFileURL(need.resolve("fontkitten")).href);
  const fonts = new Map();
  const open = (weight, subset) => {
    const key = `${subset}-${weight}`;
    if (!fonts.has(key)) fonts.set(key, create(readFileSync(join(site, `node_modules/@fontsource/montserrat/files/montserrat-${key}-normal.woff2`))));
    return fonts.get(key);
  };
  return function outline(text, { x = 0, y = 0, size, weight, spacing = 0, anchor = "start" }) {
    let pen = 0;
    const glyphs = [];
    for (const letter of text) {
      const code = letter.codePointAt(0);
      const font = [open(weight, "latin"), open(weight, "latin-ext")].find((one) => one.hasGlyphForCodePoint(code));
      if (!font) throw new Error(`No glyph for ${letter}`);
      const glyph = font.glyphForCodePoint(code), scale = size / font.unitsPerEm;
      glyphs.push({ glyph, scale, at: pen });
      pen += glyph.advanceWidth * scale + spacing;
    }
    const width = pen - spacing;
    const start = x - (anchor === "middle" ? width / 2 : anchor === "end" ? width : 0);
    const round = (value) => Number(value.toFixed(2));
    const d = glyphs.map(({ glyph, scale, at }) => glyph.path.commands.map(({ command, args }) => {
      const letter = { moveTo: "M", lineTo: "L", quadraticCurveTo: "Q", bezierCurveTo: "C", closePath: "Z" }[command];
      return letter + args.map((value, i) => round(i % 2 ? y - value * scale : start + at + value * scale)).join(" ");
    }).join("")).join("");
    return { d, width };
  };
}
