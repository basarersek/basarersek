import { readFileSync } from "node:fs";
import { join } from "node:path";

export const unit = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

export function swap(source, swaps, origin) {
  return swaps.reduce((text, [find, put]) => {
    if (text.split(find).length !== 2) throw new Error(`${origin} changed, expected exactly one: ${find}`);
    return text.replace(find, put);
  }, source);
}

export function loadShaders(site) {
  const shader = (name) => readFileSync(join(site, "src/shaders", name), "utf8");
  const field = swap(shader("home-field.frag"), [
    ["uniform float iTime;", "uniform float iTime;\nuniform float uLoop;\nuniform vec4 uTurns;"],
    ["FLOW_DIRECTION + PHASE;", "FLOW_DIRECTION + PHASE + uLoop * FLOW_DIRECTION * uTurns.x;"],
    ["t * 1.2", "(iTime * FLOW_SPEED * FLOW_DIRECTION + PHASE) * 1.2 + uLoop * FLOW_DIRECTION * uTurns.y"],
    ["BREATH_RATE * 1.5)", "BREATH_RATE * 1.5 + uLoop * uTurns.z)"],
    ["BREATH_RATE + 1.0)", "BREATH_RATE + 1.0 + uLoop * uTurns.w)"],
  ], "Website shader");
  return { field, dither: shader("home-dither.frag") };
}

export function prepare({ field, dither, banner, turns, light, dark, pale, lines }) {
  const { width, height, radius } = banner;
  const glass = document.createElement("canvas");
  glass.width = width;
  glass.height = height;
  const gl = glass.getContext("webgl2", { preserveDrawingBuffer: true });
  const build = (fragment) => {
    const program = gl.createProgram();
    const vertex = "#version 300 es\nvoid main(){vec2 c=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(c*2.0-1.0,0.0,1.0);}";
    for (const [kind, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const part = gl.createShader(kind);
      gl.shaderSource(part, source);
      gl.compileShader(part);
      if (!gl.getShaderParameter(part, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(part));
      gl.attachShader(program, part);
    }
    gl.linkProgram(program);
    return program;
  };
  const draw = (program, phase) => {
    gl.useProgram(program);
    const at = (name) => gl.getUniformLocation(program, name);
    gl.uniform2f(at("iResolution"), width, height);
    gl.uniform1f(at("iTime"), banner.moment);
    gl.uniform1f(at("uLoop"), phase);
    gl.uniform4f(at("uTurns"), turns.flow, turns.color, ...turns.breath);
    gl.uniform1f(at("uLightMode"), light);
    gl.uniform3f(at("uDarkBackground"), ...dark);
    gl.uniform3f(at("uLightBackground"), ...pale);
    gl.uniform1f(at("uPixelRatio"), banner.ratio);
    gl.uniform1i(at("tScene"), 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  const scene = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, scene);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  const buffer = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, scene, 0);
  gl.viewport(0, 0, width, height);
  const programs = { field: build(field), dither: build(dither) };
  const sheet = document.createElement("canvas");
  sheet.width = width;
  sheet.height = height;
  const pen = sheet.getContext("2d");
  pen.beginPath();
  pen.roundRect(0, 0, width, height, radius);
  pen.clip();
  const tone = (light ? pale : dark).map((part) => Math.round(part * 255)).join(" ");
  const { center, reach } = banner.veil;
  const veil = center === undefined ? pen.createLinearGradient(0, 0, reach, 0) : pen.createRadialGradient(center, height / 2, 0, center, height / 2, reach);
  veil.addColorStop(0, `rgb(${tone} / ${banner.veil.strength})`);
  veil.addColorStop(0.6, `rgb(${tone} / ${banner.veil.strength * 0.8})`);
  veil.addColorStop(1, `rgb(${tone} / 0)`);
  const paths = lines.map(({ d, color }) => ({ path: new Path2D(d), color }));
  window.pen = pen;
  window.layers = [];
  window.paint = (phase) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
    draw(programs.field, phase);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    draw(programs.dither, phase);
    pen.clearRect(0, 0, width, height);
    pen.save();
    pen.scale(-1, 1);
    pen.drawImage(glass, -width, 0);
    pen.restore();
    pen.fillStyle = veil;
    pen.fillRect(0, 0, width, height);
    for (const { path, color } of paths) {
      pen.fillStyle = color;
      pen.fill(path);
    }
    for (const layer of window.layers) layer(phase);
    return sheet.toDataURL("image/png").split(",")[1];
  };
}
