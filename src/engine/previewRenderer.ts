import type { Clip, Keyframe, KeyframeProperty } from '../types/timeline';
import { COLOR_PRESETS, FRAG_SRC, VERT_SRC, compileShader, hexToRgb } from './webglShaders';

export { COLOR_PRESETS };

export interface TransformState {
  x: number;
  y: number;
  scale: number;
  rotation: number;
  opacity: number;
}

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

export interface PreviewRenderer {
  renderFrame: (video: HTMLVideoElement, clip: Clip, localTime: number) => void;
  clear: () => void;
  dispose: () => void;
}

function create2DFallbackRenderer(canvas: HTMLCanvasElement): PreviewRenderer {
  const ctx2d = canvas.getContext('2d');
  return {
    renderFrame: (video) => {
      try {
        if (!ctx2d || video.readyState < 2) return;
        ctx2d.clearRect(0, 0, canvas.width, canvas.height);
        const va = (video.videoWidth || canvas.width) / Math.max(1, video.videoHeight || canvas.height);
        const ca = canvas.width / Math.max(1, canvas.height);
        const dw = va > ca ? canvas.width : canvas.height * va;
        const dh = va > ca ? canvas.width / va : canvas.height;
        ctx2d.drawImage(video, (canvas.width - dw) / 2, (canvas.height - dh) / 2, dw, dh);
      } catch (err) {
        console.error('[previewRenderer:2d]', err);
      }
    },
    clear: () => {
      try {
        ctx2d?.clearRect(0, 0, canvas.width, canvas.height);
      } catch (err) {
        console.error('[previewRenderer:2d:clear]', err);
      }
    },
    dispose: () => {},
  };
}

export function createPreviewRenderer(canvas: HTMLCanvasElement): PreviewRenderer {
  let gl: WebGLRenderingContext | null = null;
  try {
    gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: false });
  } catch (err) {
    console.error('[previewRenderer] WebGL init failed, falling back to 2D:', err);
  }
  if (!gl) {
    return create2DFallbackRenderer(canvas);
  }

  const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
  const prog = gl.createProgram();
  if (!vs || !fs || !prog) {
    console.error('[previewRenderer] Shader/program creation failed, falling back to 2D');
    return create2DFallbackRenderer(canvas);
  }
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    console.error('[previewRenderer] Program link failed:', gl.getProgramInfoLog(prog));
    return create2DFallbackRenderer(canvas);
  }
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
  let contextLost = false;

  const onContextLost = (e: Event) => {
    e.preventDefault();
    contextLost = true;
    console.warn('[previewRenderer] WebGL context lost');
  };
  const onContextRestored = () => {
    contextLost = false;
  };
  canvas.addEventListener('webglcontextlost', onContextLost);
  canvas.addEventListener('webglcontextrestored', onContextRestored);

  return {
    clear: () => {
      if (contextLost || gl.isContextLost()) return;
      try {
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.clearColor(0, 0, 0, 1);
        gl.clear(gl.COLOR_BUFFER_BIT);
      } catch (err) {
        console.error('[previewRenderer:clear]', err);
      }
    },
    renderFrame: (video, clip, localTime) => {
      if (contextLost || gl.isContextLost() || video.readyState < 2) return;
      try {
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.clearColor(0, 0, 0, 1);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);

        const tr = interpolateKeyframes(clip.keyframes, localTime);
        let { scale, x: offX, y: offY } = tr;
        if (clip.crop) {
          scale *= Math.max(1, Math.min(3, clip.crop.scale));
          offX += clip.crop.x * 2;
          offY -= clip.crop.y * 2;
        }
        if (clip.stabilized) {
          scale *= 1.12;
          stabX += (Math.sin(localTime * 3.1) * 0.015 - stabX) * 0.15;
          stabY += (Math.cos(localTime * 2.7) * 0.015 - stabY) * 0.15;
          offX -= stabX;
          offY -= stabY;
        }

        const color = clip.colorAdjust ?? COLOR_PRESETS.Original;
        const ck = clip.chromaKey;
        const [cr, cg, cb] = hexToRgb(ck?.color ?? '#00ff00');
        const va = (video.videoWidth || canvas.width) / Math.max(1, video.videoHeight || canvas.height);
        const ca = canvas.width / Math.max(1, canvas.height);
        const fitX = va > ca ? 1 : va / ca;
        const fitY = va > ca ? ca / va : 1;

        gl.uniform2f(u('u_fit'), fitX, fitY);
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
      } catch (err) {
        console.error('[previewRenderer:renderFrame]', err);
      }
    },
    dispose: () => {
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);
      try {
        gl.deleteTexture(tex);
        gl.deleteBuffer(buf);
        gl.deleteShader(vs);
        gl.deleteShader(fs);
        gl.deleteProgram(prog);
      } catch (err) {
        console.error('[previewRenderer:dispose]', err);
      }
    },
  };
}
