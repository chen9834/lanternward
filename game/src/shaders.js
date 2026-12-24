// Hand-written WebGL2 shaders: dusk fog, warm light pools from the fourteen
// beacons (ten stone lamps, three towers, the traveller's own lantern) and a
// brightness floor so the cold half of the valley never falls to black.
export const VERT_SRC = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aColor;
layout(location=2) in float aGlow;
layout(location=3) in float aMat;
uniform mat4 uMVP;
uniform mat4 uModel;
out vec3 vWorld;
out vec3 vColor;
out float vGlow;
out float vMat;
void main() {
  vec4 world = uModel * vec4(aPos, 1.0);
  vWorld = world.xyz;
  vColor = aColor;
  vGlow = aGlow;
  vMat = aMat;
  gl_Position = uMVP * vec4(aPos, 1.0);
}`;

export const FRAG_SRC = `#version 300 es
precision highp float;
in vec3 vWorld;
in vec3 vColor;
in float vGlow;
in float vMat;
uniform vec3 uCam;
uniform sampler2D uTexTerrain;
uniform sampler2D uTexWater;
uniform sampler2D uTexPlaster;
uniform sampler2D uTexRoof;
uniform sampler2D uTexStone;
uniform sampler2D uTexFoliage;
uniform sampler2D uTexWood;
uniform sampler2D uTexSail;
uniform sampler2D uTexRock;
uniform sampler2D uNrmTerrain;
uniform sampler2D uNrmRoof;
uniform sampler2D uNrmStone;
uniform sampler2D uNrmFoliage;
uniform sampler2D uNrmWater;
uniform sampler2D uBaked;
uniform sampler2D uParticle;
uniform vec4 uBeacons[14]; // xz = position, z = pool radius, w = strength
uniform float uTime;
uniform float uAlpha;
uniform float uFxMode; // 0 opaque, 1 additive gradient, 2 per-vertex alpha (glow = alpha)
out vec4 fragColor;
vec3 sampleMat(int m, vec2 uv) {
  if (m == 1) return texture(uTexTerrain, uv).rgb;
  if (m == 2) return texture(uTexWater, uv).rgb;
  if (m == 3) return texture(uTexPlaster, uv).rgb;
  if (m == 4) return texture(uTexRoof, uv).rgb;
  if (m == 5) return texture(uTexStone, uv).rgb;
  if (m == 6) return texture(uTexFoliage, uv).rgb;
  if (m == 7) return texture(uTexWood, uv).rgb;
  if (m == 8) return texture(uTexSail, uv).rgb;
  if (m == 9) return texture(uTexRock, uv).rgb;
  if (m == 10) return texture(uParticle, uv).rgb;
  return vec3(1.0);
}
vec3 sampleNrm(int m, vec2 uv) {
  if (m == 1 || m == 9) return texture(uNrmTerrain, uv).rgb;
  if (m == 2) return texture(uNrmWater, uv).rgb;
  if (m == 4) return texture(uNrmRoof, uv).rgb;
  if (m == 5) return texture(uNrmStone, uv).rgb;
  if (m == 6) return texture(uNrmFoliage, uv).rgb;
  return vec3(0.5, 0.5, 1.0);
}
float vhash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(vhash(i), vhash(i + vec2(1, 0)), u.x),
             mix(vhash(i + vec2(0, 1)), vhash(i + vec2(1, 1)), u.x), u.y);
}
void main() {
  vec3 base = vColor;
  int mat = int(vMat + 0.5);
  if (mat > 0) {
    float scale = mat == 1 ? 0.30 : mat == 2 ? 0.30 : mat == 8 ? 0.55 : mat == 9 ? 0.38 : mat == 6 ? 0.85 : mat == 7 ? 0.65 : 0.34;
    vec2 uv = vec2(vWorld.x + vWorld.z * 0.63, vWorld.y + vWorld.z * 0.41) * scale;
    if (mat == 1 || mat == 2) uv = vWorld.xz * scale;
    vec3 tex = sampleMat(mat, uv);
    vec3 nrm = sampleNrm(mat, uv);
    // Near-field detail: a second finer octave + stronger contrast and
    // bump within ~28 m, fading out so distant frames keep the v5 look.
    float nearF = smoothstep(30.0, 9.0, distance(uCam, vWorld));
    vec3 texFine = sampleMat(mat, uv * 3.7 + 0.37);
    tex = mix(tex, tex * (0.62 + texFine * 0.85), nearF * 0.65);
    tex = mix(tex, (tex - 0.5) * 1.28 + 0.5, nearF * 0.55);
    float bump = 0.60 + nrm.g * (0.80 + nearF * 0.55)
      + (nrm.r - 0.5) * (0.22 + nearF * 0.30);
    // Texture carries the surface; vertex colour keeps the dusk palette.
    float texMix = (mat == 1 ? 0.60 : 0.72) + nearF * 0.20;
    base = mix(base, tex * (0.34 + base * 0.82), texMix) * bump;
    if (mat == 2) { // river: deep indigo, flowing normals, shore foam
      vec2 flowUv = vWorld.xz * 0.16 + vec2(uTime * 0.045, uTime * 0.018);
      vec2 flowUv2 = vWorld.xz * 0.42 - vec2(uTime * 0.03, uTime * 0.055);
      float wn = texture(uNrmWater, flowUv).g * 0.6
        + texture(uNrmWater, flowUv2).g * 0.4;
      float sparkle = pow(clamp(wn, 0.0, 1.0), 3.0);
      vec3 deep = vec3(0.035, 0.09, 0.19);
      vec3 skyRef = vec3(0.16, 0.24, 0.42);
      base = mix(deep, skyRef, 0.35 + sparkle * 0.55);
      base += vec3(0.55, 0.62, 0.78) * sparkle * 0.35;
      float riverC = 34.0 * sin(vWorld.x * 0.011 + 0.6)
        + 12.0 * sin(vWorld.x * 0.027);
      float shore = smoothstep(4.6, 6.3, abs(vWorld.z - riverC));
      float foamN = vnoise(vWorld.xz * 2.6 + vec2(uTime * 0.7, 0.0));
      base = mix(base, vec3(0.62, 0.70, 0.82),
        shore * smoothstep(0.45, 0.85, foamN) * 0.55);
    }
    if (mat == 3) { // plaster walls: warm, grounded, fully opaque body
      base *= vec3(0.94, 0.88, 0.80);
    }
    if (mat == 6) { // pine needles: fine two-octave speckle near camera
      float nd = vnoise(vWorld.xz * 6.0 + vWorld.y * 3.0);
      float nd2 = vnoise(vWorld.xz * 17.0 - vWorld.y * 5.0);
      base *= 0.88 + nd * 0.24 + (nd2 - 0.5) * 0.16 * nearF;
      base = mix(base, base * vec3(0.72, 1.12, 0.82), smoothstep(0.55, 0.9, nd) * 0.35);
    }
    if (mat == 1) { // soft organic cloud-noise grass, never square mosaic
      float n1 = vnoise(vWorld.xz * 0.55);
      float n2 = vnoise(vWorld.xz * 0.16 + 31.7);
      float n3 = vnoise(vWorld.xz * 1.9 + 7.3);
      base *= 0.94 + n1 * 0.11 + (n3 - 0.5) * 0.05;
      base = mix(base, base * vec3(0.74, 1.10, 0.87), smoothstep(0.52, 0.88, n2) * 0.42);
      base = mix(base, base * vec3(1.13, 1.02, 0.68), smoothstep(0.68, 0.95, n1) * 0.26);
    }
  }
  // Baked valley light map warms ground near the beacon route.
  if (mat == 1) {
    vec2 buv = vec2((vWorld.x + 200.0) / 400.0, (vWorld.z + 130.0) / 260.0);
    vec3 baked = texture(uBaked, buv).rgb;
    base += baked * vec3(0.07, 0.045, 0.012);
  }
  // Cold dusk ambient with a faint warm bounce from the ember horizon.
  vec3 color = base * vec3(0.90, 1.04, 1.34) + vec3(0.122, 0.180, 0.302) * 0.30; // #1f2e4d cold floor, R pressed down
  // Warm pools: stone lamps reach 11 m, towers 42 m (radii arrive per beacon).
  // Two-layer falloff: a broad golden wash plus a bright heart, so lit ground
  // truly turns gold against the cold half instead of merely tinting.
  for (int i = 0; i < 14; i++) {
    vec4 b = uBeacons[i];
    if (b.w <= 0.001) continue;
    float d = distance(vWorld.xz, b.xy);
    if (d < b.z) {
      float wash = smoothstep(b.z, b.z * 0.22, d) * b.w;
      float heart = smoothstep(b.z * 0.55, b.z * 0.08, d) * b.w;
      vec3 warm = mix(vec3(0.831, 0.451, 0.141), vec3(1.0, 0.702, 0.220), heart); // #d47324 -> #ffb338 amber, no neon
      color += warm * (wash * 0.15 + heart * 0.34) * 1.05 * (0.36 + 0.34 * base);
      // Gentle breathing of the firelight.
      color += warm * heart * 0.05 * sin(uTime * 2.3 + b.x * 0.7 + b.y * 1.3);
    }
  }
  if (mat == 2) { // lamp/tower reflections shimmering on the river
    for (int i = 0; i < 14; i++) {
      vec4 b = uBeacons[i];
      if (b.w <= 0.001) continue;
      float d = distance(vWorld.xz, b.xy);
      float streak = smoothstep(b.z * 1.4, 0.0, d) * b.w;
      float shimmer = 0.6 + 0.4 * sin(vWorld.x * 7.0 + vWorld.z * 11.0
        + uTime * 3.2 + b.x);
      color += vec3(1.0, 0.66, 0.28) * streak * shimmer * 0.20;
    }
  }
  // Emissive parts: lamp cores, tower fire, lit windows, the golden route.
  color += base * vGlow * 1.05;
  // Dusk fog toward a mauve-ember horizon, never to black.
  float dist = distance(uCam, vWorld);
  float fog = smoothstep(110.0, 380.0, dist);
  float litFog = clamp(uBeacons[10].w + uBeacons[11].w + uBeacons[12].w, 0.0, 1.0);
  color = mix(color, mix(vec3(0.22, 0.30, 0.50), vec3(0.48, 0.33, 0.28), litFog * 0.55), fog * 0.58); // cold fog #1f2e4d, lit #6b4a42
  // Brightness floor: cold ground keeps its indigo body.
  color = max(color, base * vec3(0.42, 0.54, 0.76) + vec3(0.075, 0.095, 0.150));
  if (uFxMode > 1.5) { // trail / shockwave ribbon: glow carries per-vertex alpha
    fragColor = vec4(base, vGlow);
    return;
  }
  if (uFxMode > 0.5) { // additive soft-fx: pure gradient, no floor/fog wash
    fragColor = vec4(base * (0.55 + vGlow), uAlpha);
    return;
  }
  // Colour grade: gentle saturation + split-tone (cool shadows, warm
  // highlights) for a polished dusk look, then the brightness lift.
  vec3 graded = color * 1.16 + vec3(0.014, 0.018, 0.032);
  float lum = dot(graded, vec3(0.299, 0.587, 0.114));
  graded = mix(vec3(lum), graded, 1.14);
  graded += mix(vec3(-0.012, 0.004, 0.030), vec3(0.030, 0.012, -0.018),
    smoothstep(0.12, 0.75, lum));
  fragColor = vec4(graded, uAlpha);
}`;

export const SKY_VERT = `#version 300 es
layout(location=0) in vec2 aXY;
out vec2 vXY;
void main() { vXY = aXY; gl_Position = vec4(aXY, 0.9999, 1.0); }`;

export const SKY_FRAG = `#version 300 es
precision highp float;
in vec2 vXY;
uniform float uWarmth; // 0 cold dusk .. 1 valley re-lit
uniform sampler2D uSkyTex;
uniform float uSkyMix;
out vec4 fragColor;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main() {
  float t = clamp(vXY.y * 0.5 + 0.34, 0.0, 1.0);
  vec3 top = vec3(0.106, 0.149, 0.278);    // deep indigo zenith
  vec3 mid = vec3(0.310, 0.337, 0.498);    // #4f5680
  vec3 low = vec3(0.74, 0.42, 0.28);       // ember horizon, de-pinked
  vec3 sky = mix(low, mid, smoothstep(0.14, 0.52, t));
  sky = mix(sky, top, smoothstep(0.52, 1.0, t));
  // Re-lit valley warms the whole horizon band.
  sky += vec3(0.26, 0.13, 0.02) * uWarmth * pow(1.0 - t, 1.6);
  sky += vec3(0.831, 0.533, 0.329) * 0.20 * smoothstep(0.1, 1.0, vXY.x) * pow(1.0 - t, 2.0); // right golden glow #d48854
  // Layered dusk cloud bands, lit from below by the ember line.
  float band = sin(vXY.y * 9.0 + sin(vXY.x * 2.6) * 1.4) * 0.5 + 0.5;
  float band2 = sin(vXY.y * 17.0 - vXY.x * 3.4 + 1.7) * 0.5 + 0.5;
  float cloudMask = smoothstep(0.45, 0.95, band) * smoothstep(0.85, 0.45, t)
    * smoothstep(0.05, 0.30, t);
  vec3 cloudCol = mix(vec3(0.78, 0.46, 0.30), vec3(0.20, 0.24, 0.44), t);
  sky = mix(sky, cloudCol, cloudMask * 0.55);
  sky = mix(sky, cloudCol * 1.12, smoothstep(0.6, 1.0, band2) * cloudMask * 0.25);
  // Early stars pricking through the upper sky.
  vec2 cell = floor(vec2(vXY.x * 190.0, vXY.y * 120.0));
  float star = step(0.9975, hash(cell)) * smoothstep(0.45, 0.9, t);
  sky += vec3(0.85, 0.90, 1.0) * star * 0.75;
  // Restrained vignette to seat the frame.
  float vig = 1.0 - 0.16 * pow(length(vXY * vec2(0.72, 1.0)), 2.4);
  vec3 pano = texture(uSkyTex, vec2(vXY.x * 0.5 + 0.5, vXY.y * 0.5 + 0.5)).rgb;
  sky = mix(sky, pano * vec3(1.05, 0.98, 1.02), uSkyMix * smoothstep(-0.25, 0.35, vXY.y));
  fragColor = vec4(sky * vig, 1.0);
}`;

// Round soft point sprites for ignition sparks, chimney smoke and fireflies.
// Gemini v5: circular discard + soft falloff, never white cubes.
export const POINT_VERT = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec4 aColor;
layout(location=2) in float aSize;
uniform mat4 uMVP;
out vec4 vColor;
void main() {
  vColor = aColor;
  gl_Position = uMVP * vec4(aPos, 1.0);
  gl_PointSize = aSize;
}`;
export const POINT_FRAG = `#version 300 es
precision highp float;
in vec4 vColor;
uniform float uSmoke; // 1 = smoke smoothstep falloff, 0 = spark pow falloff
out vec4 fragColor;
void main() {
  vec2 uv = gl_PointCoord - vec2(0.5);
  float r = length(uv);
  if (r > 0.5) discard;
  float soft = uSmoke > 0.5
    ? smoothstep(0.5, 0.05, r)
    : pow(clamp(1.0 - r * 2.0, 0.0, 1.0), 2.2);
  fragColor = vec4(vColor.rgb, vColor.a * soft);
}`;
