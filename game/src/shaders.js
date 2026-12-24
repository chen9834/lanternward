// Hand-written WebGL2 shaders: dusk fog, warm light pools from the fourteen
// beacons (ten stone lamps, three towers, the traveller's own lantern) and a
// brightness floor so the cold half of the valley never falls to black.
export const VERT_SRC = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aColor;
layout(location=2) in float aGlow;
uniform mat4 uMVP;
uniform mat4 uModel;
out vec3 vWorld;
out vec3 vColor;
out float vGlow;
void main() {
  vec4 world = uModel * vec4(aPos, 1.0);
  vWorld = world.xyz;
  vColor = aColor;
  vGlow = aGlow;
  gl_Position = uMVP * vec4(aPos, 1.0);
}`;

export const FRAG_SRC = `#version 300 es
precision highp float;
in vec3 vWorld;
in vec3 vColor;
in float vGlow;
uniform vec3 uCam;
uniform vec4 uBeacons[14]; // xz = position, z = pool radius, w = strength
uniform float uTime;
uniform float uAlpha;
out vec4 fragColor;
void main() {
  vec3 base = vColor;
  vec3 color = base * vec3(0.88, 0.93, 1.08); // cold dusk ambient
  // Warm pools: stone lamps reach 11 m, towers 42 m (radii arrive per beacon).
  for (int i = 0; i < 14; i++) {
    vec4 b = uBeacons[i];
    if (b.w <= 0.001) continue;
    float d = distance(vWorld.xz, b.xy);
    if (d < b.z) {
      float pool = smoothstep(b.z, b.z * 0.18, d) * b.w;
      vec3 warm = mix(vec3(0.784, 0.478, 0.220), vec3(0.961, 0.690, 0.255), pool);
      color += warm * pool * (0.38 + 0.34 * base);
    }
  }
  // Emissive parts: lamp cores, tower fire, lit windows, the golden route.
  color += base * vGlow * 0.95;
  // Dusk fog toward a mauve horizon, never to black.
  float dist = distance(uCam, vWorld);
  float fog = smoothstep(90.0, 340.0, dist);
  color = mix(color, vec3(0.43, 0.41, 0.54), fog * 0.62);
  // Brightness floor: cold ground keeps its indigo body.
  color = max(color, base * vec3(0.34, 0.40, 0.54) + vec3(0.075, 0.085, 0.125));
  fragColor = vec4(color, uAlpha);
}`;

export const SKY_VERT = `#version 300 es
layout(location=0) in vec2 aXY;
out vec2 vXY;
void main() { vXY = aXY; gl_Position = vec4(aXY, 0.9999, 1.0); }`;

export const SKY_FRAG = `#version 300 es
precision highp float;
in vec2 vXY;
uniform float uWarmth; // 0 cold dusk .. 1 valley re-lit
out vec4 fragColor;
void main() {
  float t = clamp(vXY.y * 0.5 + 0.34, 0.0, 1.0);
  vec3 top = vec3(0.122, 0.169, 0.282);    // #1f2b48
  vec3 mid = vec3(0.290, 0.325, 0.459);    // #4a5375
  vec3 low = vec3(0.722, 0.486, 0.384);    // #b87c62 ember horizon
  vec3 sky = mix(low, mid, smoothstep(0.18, 0.55, t));
  sky = mix(sky, top, smoothstep(0.55, 1.0, t));
  sky += vec3(0.20, 0.10, 0.01) * uWarmth * (1.0 - t);
  fragColor = vec4(sky, 1.0);
}`;
