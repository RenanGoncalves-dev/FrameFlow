import type { ColorAdjust } from '../types/timeline';

export const COLOR_PRESETS: Record<string, ColorAdjust> = {
  Original: { brightness: 0, contrast: 1, saturation: 1, temperature: 0, preset: 'Original' },
  'P&B': { brightness: 0, contrast: 1.25, saturation: 0, temperature: 0, preset: 'P&B' },
  'Cinema/Frio': { brightness: -0.04, contrast: 1.2, saturation: 0.85, temperature: -0.15, preset: 'Cinema/Frio' },
  'Quente/Vintage': { brightness: 0.04, contrast: 1.08, saturation: 1.15, temperature: 0.2, preset: 'Quente/Vintage' },
  'Vívido': { brightness: 0.03, contrast: 1.15, saturation: 1.45, temperature: 0.05, preset: 'Vívido' },
};

export const VERT_SRC = `
attribute vec2 a_pos;
varying vec2 v_uv;
uniform vec2 u_fit;
uniform vec2 u_offset;
uniform float u_scale;
uniform float u_rotation;
void main() {
  float c = cos(u_rotation), s = sin(u_rotation);
  vec2 fitted = a_pos * u_fit;
  vec2 rotated = vec2(fitted.x * c - fitted.y * s, fitted.x * s + fitted.y * c);
  gl_Position = vec4(rotated * u_scale + u_offset, 0.0, 1.0);
  v_uv = vec2(a_pos.x * 0.5 + 0.5, 0.5 - a_pos.y * 0.5);
}`;

export const FRAG_SRC = `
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

export function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean, 16);
  if (Number.isNaN(n)) return [0, 1, 0];
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export function compileShader(gl: WebGLRenderingContext, type: number, src: string): WebGLShader | null {
  const s = gl.createShader(type);
  if (!s) return null;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
}
