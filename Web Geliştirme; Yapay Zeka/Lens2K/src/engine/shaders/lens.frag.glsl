#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform vec2 uResolution;
uniform vec2 uCamUv;
uniform vec2 uFocusUv;
uniform float uZoom;
uniform float uBulge;
uniform float uLensRadius;
uniform float uViewSpanX;
uniform float uAspectFixX;
uniform vec3 uBgColor;
uniform vec2 uFocusedCell;
uniform float uHasFocusedTex;
uniform float uFocusBlend;
uniform float uHoverDim;

uniform sampler2D uAtlas0;
uniform sampler2D uAtlas1;
uniform sampler2D uAtlas2;
uniform sampler2D uFocusedTex;

const float GRID_COLS = 80.0;
const float GRID_ROWS = 25.0;

const float ATLAS_SIZE = 2048.0;
const float TILE_W = 64.0;
const float TILE_H = 96.0;
const int SLOTS_PER_ATLAS = 672;

float sdRoundedBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
}

vec4 samplePosterAtlas(int slot, vec2 tileUv) {
  int atlasIdx = slot / SLOTS_PER_ATLAS;
  int local = slot - atlasIdx * SLOTS_PER_ATLAS;
  int tx = local - (local / 32) * 32;
  int ty = local / 32;

  float padX = 0.5 / ATLAS_SIZE;
  float padY = 0.5 / ATLAS_SIZE;
  float u0 = (float(tx) * TILE_W) / ATLAS_SIZE + padX;
  float v0 = (float(ty) * TILE_H) / ATLAS_SIZE + padY;
  float uw = TILE_W / ATLAS_SIZE - 2.0 * padX;
  float vh = TILE_H / ATLAS_SIZE - 2.0 * padY;

  vec2 atlasUv = vec2(u0 + tileUv.x * uw, v0 + tileUv.y * vh);
  if (atlasIdx == 0) return texture(uAtlas0, atlasUv);
  if (atlasIdx == 1) return texture(uAtlas1, atlasUv);
  return texture(uAtlas2, atlasUv);
}

void main() {
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  float spanX = max(uViewSpanX, 0.2);
  vec2 viewUv = vec2(
    uCamUv.x + ((vUv.x - 0.5) * spanX) / uZoom,
    uCamUv.y + (vUv.y - 0.5) / uZoom
  );

  vec2 diff = viewUv - uFocusUv;
  vec2 diffAspect = vec2((diff.x / spanX) * aspect * uZoom, diff.y * uZoom);
  float r2 = dot(diffAspect, diffAspect);
  float rad2 = max(uLensRadius * uLensRadius, 0.0001);

  float gauss = exp(-r2 / rad2);
  float scale = 1.0 + uBulge * gauss;
  float bulgeWeight = clamp(uBulge / 6.8, 0.0, 1.0);
  float aspectFixX = 1.0 - (1.0 - uAspectFixX) * gauss * bulgeWeight;

  vec2 gridUv = uFocusUv + vec2((diff.x * aspectFixX) / scale, diff.y / scale);
  vec2 gridPos = gridUv * vec2(GRID_COLS, GRID_ROWS);

  vec2 wrappedCell = mod(floor(gridPos), vec2(GRID_COLS, GRID_ROWS));
  int col = int(wrappedCell.x + 0.5);
  int row = int(wrappedCell.y + 0.5);
  int slot = row * 80 + col;

  vec2 cellUv = fract(gridPos);

  float dist = sdRoundedBox(cellUv - 0.5, vec2(0.475), 0.16);
  float aa = max(fwidth(dist), 0.0045);
  float mask = 1.0 - smoothstep(-aa, aa, dist);

  vec4 posterCol = samplePosterAtlas(slot, cellUv);

  // Only upgrade the single focused film under cursor / center zoom to w500 (zero multi-texture churn)
  bool isFocused = (abs(wrappedCell.x - uFocusedCell.x) < 0.25 && abs(wrappedCell.y - uFocusedCell.y) < 0.25);
  if (isFocused && uHasFocusedTex > 0.5 && uBulge > 0.3) {
    vec4 hd = texture(uFocusedTex, clamp(cellUv, 0.002, 0.998));
    posterCol = mix(posterCol, hd, uFocusBlend);
  }

  float lensDist = length(diffAspect);
  float flatBrightness = 0.85;
  float domeLight = mix(flatBrightness, clamp(1.0 - smoothstep(0.10, 0.58, lensDist), 0.22, 1.0), bulgeWeight);
  float dimFactor = isFocused ? 1.0 : mix(domeLight, max(0.55, domeLight * 0.88), uHoverDim);
  vec3 litPoster = posterCol.rgb * dimFactor;

  if (isFocused && mask > 0.05 && uBulge > 0.5) {
    float rim = smoothstep(-0.024, -0.004, dist) * (1.0 - smoothstep(-0.004, 0.005, dist));
    litPoster = mix(litPoster, vec3(1.0), rim * 0.28);
  }

  vec3 finalCol = mix(uBgColor, litPoster, mask);
  fragColor = vec4(finalCol, 1.0);
}
