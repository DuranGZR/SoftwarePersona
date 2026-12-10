import type { CameraState, ThemeMode } from "../types/movie";
import { GRID_COLS, GRID_ROWS, wrappedCellFromGrid } from "./gridMath";
import fragSrc from "./shaders/lens.frag.glsl?raw";
import vertSrc from "./shaders/lens.vert.glsl?raw";

function compileShader(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error("Failed to allocate WebGL2 shader");
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader) ?? "Unknown shader error";
    gl.deleteShader(shader);
    throw new Error(info);
  }
  return shader;
}

function createLinearTexture(gl: WebGL2RenderingContext, image: HTMLImageElement | HTMLCanvasElement): WebGLTexture {
  const tex = gl.createTexture();
  if (!tex) throw new Error("Failed to allocate WebGL2 texture");
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
  return tex;
}

export class WebGL2LensRenderer {
  private readonly gl: WebGL2RenderingContext;
  private readonly program: WebGLProgram;
  private readonly vao: WebGLVertexArrayObject;
  private readonly atlasTextures: WebGLTexture[] = [];
  private focusedTex: WebGLTexture | null = null;
  private hasFocusedTex = false;

  private readonly uniforms: {
    uResolution: WebGLUniformLocation | null;
    uCamUv: WebGLUniformLocation | null;
    uFocusUv: WebGLUniformLocation | null;
    uZoom: WebGLUniformLocation | null;
    uBulge: WebGLUniformLocation | null;
    uLensRadius: WebGLUniformLocation | null;
    uViewSpanX: WebGLUniformLocation | null;
    uAspectFixX: WebGLUniformLocation | null;
    uBgColor: WebGLUniformLocation | null;
    uFocusedCell: WebGLUniformLocation | null;
    uHasFocusedTex: WebGLUniformLocation | null;
    uFocusBlend: WebGLUniformLocation | null;
    uHoverDim: WebGLUniformLocation | null;
    uAtlas0: WebGLUniformLocation | null;
    uAtlas1: WebGLUniformLocation | null;
    uAtlas2: WebGLUniformLocation | null;
    uFocusedTex: WebGLUniformLocation | null;
  };

  constructor(canvas: HTMLCanvasElement, atlases: HTMLImageElement[]) {
    const gl = canvas.getContext("webgl2", {
      alpha: false,
      antialias: false,
      powerPreference: "high-performance",
    });
    if (!gl) throw new Error("WebGL2 context unavailable");
    this.gl = gl;

    const vert = compileShader(gl, gl.VERTEX_SHADER, vertSrc);
    const frag = compileShader(gl, gl.FRAGMENT_SHADER, fragSrc);
    const program = gl.createProgram();
    if (!program) throw new Error("Failed to create WebGL2 program");
    gl.attachShader(program, vert);
    gl.attachShader(program, frag);
    gl.linkProgram(program);
    gl.deleteShader(vert);
    gl.deleteShader(frag);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(program) ?? "WebGL2 link failure");
    }
    this.program = program;

    const vao = gl.createVertexArray();
    if (!vao) throw new Error("Failed to create VAO");
    this.vao = vao;

    for (const img of atlases.slice(0, 3)) {
      this.atlasTextures.push(createLinearTexture(gl, img));
    }

    const blank = document.createElement("canvas");
    blank.width = 2;
    blank.height = 2;
    this.focusedTex = createLinearTexture(gl, blank);

    this.uniforms = {
      uResolution: gl.getUniformLocation(program, "uResolution"),
      uCamUv: gl.getUniformLocation(program, "uCamUv"),
      uFocusUv: gl.getUniformLocation(program, "uFocusUv"),
      uZoom: gl.getUniformLocation(program, "uZoom"),
      uBulge: gl.getUniformLocation(program, "uBulge"),
      uLensRadius: gl.getUniformLocation(program, "uLensRadius"),
      uViewSpanX: gl.getUniformLocation(program, "uViewSpanX"),
      uAspectFixX: gl.getUniformLocation(program, "uAspectFixX"),
      uBgColor: gl.getUniformLocation(program, "uBgColor"),
      uFocusedCell: gl.getUniformLocation(program, "uFocusedCell"),
      uHasFocusedTex: gl.getUniformLocation(program, "uHasFocusedTex"),
      uFocusBlend: gl.getUniformLocation(program, "uFocusBlend"),
      uHoverDim: gl.getUniformLocation(program, "uHoverDim"),
      uAtlas0: gl.getUniformLocation(program, "uAtlas0"),
      uAtlas1: gl.getUniformLocation(program, "uAtlas1"),
      uAtlas2: gl.getUniformLocation(program, "uAtlas2"),
      uFocusedTex: gl.getUniformLocation(program, "uFocusedTex"),
    };
  }

  public setFocusedTexture(image: HTMLImageElement | null): void {
    const gl = this.gl;
    if (!image) {
      this.hasFocusedTex = false;
      return;
    }
    if (this.focusedTex) gl.deleteTexture(this.focusedTex);
    try {
      this.focusedTex = createLinearTexture(gl, image);
      this.hasFocusedTex = true;
    } catch {
      this.hasFocusedTex = false;
    }
  }

  public render(
    widthPx: number,
    heightPx: number,
    camera: CameraState,
    theme: ThemeMode,
    focusBlend: number,
    detailDim: number,
  ): void {
    const gl = this.gl;
    gl.viewport(0, 0, widthPx, heightPx);
    gl.useProgram(this.program);
    gl.bindVertexArray(this.vao);

    for (let i = 0; i < 3; i++) {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, this.atlasTextures[i] ?? this.atlasTextures[0] ?? null);
    }
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, this.focusedTex);

    const focused = wrappedCellFromGrid(camera.focusX * GRID_COLS, camera.focusY * GRID_ROWS);
    const bg: [number, number, number] = theme === "dark" ? [0.015, 0.015, 0.02] : [0.92, 0.91, 0.89];

    gl.uniform2f(this.uniforms.uResolution, widthPx, heightPx);
    gl.uniform2f(this.uniforms.uCamUv, camera.camX, camera.camY);
    gl.uniform2f(this.uniforms.uFocusUv, camera.focusX, camera.focusY);
    gl.uniform1f(this.uniforms.uZoom, camera.zoom);
    gl.uniform1f(this.uniforms.uBulge, camera.bulge);
    gl.uniform1f(this.uniforms.uLensRadius, camera.lensRadius);
    gl.uniform1f(this.uniforms.uViewSpanX, camera.viewSpanX);
    gl.uniform1f(this.uniforms.uAspectFixX, camera.aspectFixX);
    gl.uniform3f(this.uniforms.uBgColor, bg[0], bg[1], bg[2]);
    gl.uniform2f(this.uniforms.uFocusedCell, focused.col, focused.row);
    gl.uniform1f(this.uniforms.uHasFocusedTex, this.hasFocusedTex ? 1.0 : 0.0);
    gl.uniform1f(this.uniforms.uFocusBlend, focusBlend);
    gl.uniform1f(this.uniforms.uHoverDim, detailDim);
    gl.uniform1i(this.uniforms.uAtlas0, 0);
    gl.uniform1i(this.uniforms.uAtlas1, 1);
    gl.uniform1i(this.uniforms.uAtlas2, 2);
    gl.uniform1i(this.uniforms.uFocusedTex, 3);

    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  public dispose(): void {
    const gl = this.gl;
    for (const tex of this.atlasTextures) gl.deleteTexture(tex);
    if (this.focusedTex) gl.deleteTexture(this.focusedTex);
    gl.deleteVertexArray(this.vao);
    gl.deleteProgram(this.program);
  }
}
