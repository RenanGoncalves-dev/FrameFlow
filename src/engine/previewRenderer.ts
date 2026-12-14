import type { Clip, ColorAdjust, Keyframe, KeyframeProperty } from '../types/timeline';

export interface TransformState {
  x: number;
  y: number;
  scale: number;
  rotation: number;
  opacity: number;
}

export const COLOR_PRESETS: Record<string, ColorAdjust> = {
  Neutro: { brightness: 0, contrast: 1, saturation: 1, temperature: 0, preset: 'Neutro' },
  Cinema: { brightness: -0.04, contrast: 1.2, saturation: 0.85, temperature: -0.08, preset: 'Cinema' },
  Quente: { brightness: 0.03, contrast: 1.08, saturation: 1.15, temperature: 0.16, preset: 'Quente' },
  'P&B': { brightness: 0, contrast: 1.25, saturation: 0, temperature: 0, preset: 'P&B' },
};

const DEFAULT_TRANSFORM: TransformState = { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 };

export function interpolateKeyframes(keyframes: Keyframe[], localTime: number): TransformState {
  const result: TransformState = { ...DEFAULT_TRANSFORM };
  const props: KeyframeProperty[] = ['x', 'y', 'scale', 'rotation', 'opacity'];
  for (const prop of props) {
    const list = keyframes.filter((k) => k.property === prop).sort((a, b) => a.time - b.time);
    if (list.length === 0) continue;
    if (localTime <= list[0].time) { result[prop] = list[0].value; continue; }
    if (localTime >= list[list.length - 1].time) { result[prop] = list[list.length - 1].value; continue; }
    for (let i = 0; i < list.length - 1; i++) {
      const a = list[i], b = list[i + 1];
      if (localTime >= a.time && localTime <= b.time) {
        const t = b.time === a.time ? 0 : (localTime - a.time) / (b.time - a.time);
        result[prop] = a.value + (b.value - a.value) * t;
        break;
      }
    }
  }
  return result;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean, 16);
  if (Number.isNaN(n)) return [0, 1, 0];
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

const VERT_SRC = `
attribute vec2 a_pos;
varying vec2 v_uv;
uniform vec2 u_offset;
uniform float u_scale;
uniform float u_rotation;
void main() {
  float c = cos(u_rotation), s = sin(u_rotation);
  vec2 rotated = vec2(a_pos.x * c - a_pos.y * s, a_pos.x * s + a_pos.y * c);
  gl_Position = vec4(rotated * u_scale + u_offset, 0.0, 1.0);
  v_uv = vec2(a_pos.x * 0.5 + 0.5, 0.5 - a_pos.y * 0.5);
}`;

const FRAG_SRC = `
precision mediump float;
varying vec2 v_uv;
uniform sampler2D u_tex;
uniform float u_opacity;
uniform float u_brightness;
uniform float u_contrast;
uniform float u_saturation;
uniform float u_temperature;
uniform float u_chromaEnabled;
uniform vec3 u_chromaColor;
uniform float u_similarity;
uniform float u_smoothness;
void main() {
  if (v_uv.x < 0.0 || v_uv.x > 1.0 || v_uv.y < 0.0 || v_uv.y > 1.0) discard;
  vec4 tex = texture2D(u_tex, v_uv);
  vec3 col = tex.rgb;
  if (u_chromaEnabled > 0.5) {
    float dist = distance(col, u_chromaColor);
    float alpha = smoothstep(u_similarity, u_similarity + max(0.01, u_smoothness), dist);
    tex.a *= alpha;
  }
  col = (col - 0.5) * u_contrast + 0.5 + u_brightness;
  float luma = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(vec3(luma), col, u_saturation);
  col.r += u_temperature * 0.25;
  col.b -= u_temperature * 0.25;
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), tex.a * u_opacity);
}`;

function compileShader(gl: WebGLRenderingContext, type: number, src: string): WebGLShader | null {
  const s = gl.createShader(type);
  if (!s) return null;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
}

export interface PreviewRenderer {
  renderFrame: (video: HTMLVideoElement, clip: Clip, localTime: number) => void;
  clear: () => void;
  dispose: () => void;
}

export function createPreviewRenderer(canvas: HTMLCanvasElement): PreviewRenderer {
  const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: false });
  if (!gl) {
    const ctx2d = canvas.getContext('2d');
    return {
      renderFrame: (video) => {
        if (ctx2d && video.readyState >= 2) ctx2d.drawImage(video, 0, 0, canvas.width, canvas.height);
      },
      clear: () => ctx2d?.clearRect(0, 0, canvas.width, canvas.height),
      dispose: () => {},
    };
  }

  const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
  const prog = gl.createProgram();
  if (!vs || !fs || !prog) return { renderFrame: () => {}, clear: () => {}, dispose: () => {} };
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.useProgram(prog);

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const posLoc = gl.getAttribLocation(prog, 'a_pos');
  gl.enableVertexAttribArray(posLoc);
  gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

  const u = (name: string) => gl.getUniformLocation(prog, name);
  let stabX = 0, stabY = 0;

  return {
    clear: () => {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
    },
    renderFrame: (video, clip, localTime) => {
      if (video.readyState < 2) return;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);

      const tr = interpolateKeyframes(clip.keyframes, localTime);
      let scale = tr.scale;
      let offX = tr.x;
      let offY = tr.y;
      if (clip.stabilized) {
        scale *= 1.12;
        const targetX = Math.sin(localTime * 3.1) * 0.015;
        const targetY = Math.cos(localTime * 2.7) * 0.015;
        stabX += (targetX - stabX) * 0.15;
        stabY += (targetY - stabY) * 0.15;
        offX -= stabX;
        offY -= stabY;
      }

      const color = clip.colorAdjust ?? COLOR_PRESETS.Neutro;
      const ck = clip.chromaKey;
      const [cr, cg, cb] = hexToRgb(ck?.color ?? '#00ff00');

      gl.uniform2f(u('u_offset'), offX, offY);
      gl.uniform1f(u('u_scale'), scale);
      gl.uniform1f(u('u_rotation'), (tr.rotation * Math.PI) / 180);
      gl.uniform1f(u('u_opacity'), tr.opacity);
      gl.uniform1f(u('u_brightness'), color.brightness);
      gl.uniform1f(u('u_contrast'), color.contrast);
      gl.uniform1f(u('u_saturation'), color.saturation);
      gl.uniform1f(u('u_temperature'), color.temperature);
      gl.uniform1f(u('u_chromaEnabled'), ck?.enabled ? 1 : 0);
      gl.uniform3f(u('u_chromaColor'), cr, cg, cb);
      gl.uniform1f(u('u_similarity'), ck?.similarity ?? 0.25);
      gl.uniform1f(u('u_smoothness'), ck?.smoothness ?? 0.1);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
    dispose: () => {
      gl.deleteTexture(tex);
      gl.deleteBuffer(buf);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      gl.deleteProgram(prog);
    },
  };
}
