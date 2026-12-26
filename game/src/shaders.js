// Hand-written WebGL2 shaders: dusk fog, warm light pools from the fourteen
// beacons (ten stone lamps, three towers, the traveller's own lantern) and a
// brightness floor so the cold half of the valley never falls to black.
export const VERT_SRC = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aColor;
layout(location=2) in float aGlow;
layout(location=3) in float aMat;
layout(location=4) in vec3 aNormal;
uniform mat4 uMVP;
uniform mat4 uModel;
out vec3 vWorld;
out vec3 vColor;
out float vGlow;
out float vMat;
out vec3 vNormal;
void main() {
  vec4 world = uModel * vec4(aPos, 1.0);
  vWorld = world.xyz;
  vColor = aColor;
  vGlow = aGlow;
  vMat = aMat;
  vNormal = normalize(mat3(uModel) * aNormal);
  gl_Position = uMVP * vec4(aPos, 1.0);
}`;

export const FRAG_SRC = `#version 300 es
precision highp float;
in vec3 vWorld;
in vec3 vColor;
in float vGlow;
in float vMat;
in vec3 vNormal;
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
uniform sampler2D uNrmPlaster;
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
  return vec3(1.0);
}
vec3 sampleNrm(int m, vec2 uv) {
  if (m == 1 || m == 9) return texture(uNrmTerrain, uv).rgb;
  if (m == 2) return texture(uNrmWater, uv).rgb;
  if (m == 4) return texture(uNrmRoof, uv).rgb;
  if (m == 5) return texture(uNrmStone, uv).rgb;
  if (m == 6) return texture(uNrmFoliage, uv).rgb;
  if (m == 3) return texture(uNrmPlaster, uv).rgb;
  if (m == 7) return texture(uNrmStone, uv).rgb;
  if (m == 9) return texture(uNrmTerrain, uv).rgb;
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
  float waterFoam = 0.0;
  float rockF = 0.0; // steep-rock coverage: grading must not re-blue it
  int mat = int(vMat + 0.5);
  vec3 N = normalize(vNormal);
  if (mat > 0) {
    float scale = mat == 1 ? 0.22 : mat == 2 ? 0.16 : mat == 8 ? 0.55
      : mat == 9 ? 0.50 : mat == 6 ? 1.05 : mat == 7 ? 0.85
      : mat == 3 ? 0.42 : mat == 4 ? 0.50 : mat == 5 ? 0.45 : 0.34;
    vec2 uv = vWorld.xz * scale;
    vec3 tex; vec3 nrm;
    if (mat == 3 || mat == 4 || mat == 5 || mat == 7 || mat == 9) {
      // Triplanar: walls/roof/stone/wood/rock keep true-scale detail on
      // every face instead of one stretched projection (透膜感来源).
      vec3 bw = pow(abs(N), vec3(4.0));
      bw /= (bw.x + bw.y + bw.z);
      tex = sampleMat(mat, vWorld.zy * scale) * bw.x
          + sampleMat(mat, vWorld.xz * scale) * bw.y
          + sampleMat(mat, vWorld.xy * scale) * bw.z;
      nrm = sampleNrm(mat, vWorld.zy * scale) * bw.x
          + sampleNrm(mat, vWorld.xz * scale) * bw.y
          + sampleNrm(mat, vWorld.xy * scale) * bw.z;
      uv = abs(N.y) > 0.6 ? vWorld.xz * scale
        : abs(N.x) > abs(N.z) ? vWorld.zy * scale : vWorld.xy * scale;
    } else {
      if (mat != 1 && mat != 2) {
        uv = vec2(vWorld.x + vWorld.z * 0.63, vWorld.y + vWorld.z * 0.41) * scale;
      }
      tex = sampleMat(mat, uv);
      nrm = sampleNrm(mat, uv);
    }
    // Near-field detail: a second finer octave + stronger contrast and
    // bump within ~28 m, fading out so distant frames keep the v5 look.
    float nearF = smoothstep(30.0, 9.0, distance(uCam, vWorld));
    vec3 texFine = sampleMat(mat, uv * 3.7 + 0.37);
    tex = mix(tex, tex * (0.62 + texFine * 0.85), nearF * 0.65);
    tex = mix(tex, (tex - 0.5) * 1.28 + 0.5, nearF * 0.55);
    float bump = 0.52 + nrm.g * (0.92 + nearF * 0.70)
      + (nrm.r - 0.5) * (0.34 + nearF * 0.42)
      + (nrm.b - 0.5) * (0.18 + nearF * 0.22);
    // Texture carries the surface; vertex colour keeps the dusk palette.
    if (mat == 5 || mat == 9) tex = mix(vec3(0.42), tex, 0.46); // soft: no grid print-through
    float texMix = (mat == 1 ? 0.40 : mat == 9 ? 0.48 : 0.72) + nearF * 0.20;
    base = mix(base, tex * (0.34 + base * 0.82), texMix) * bump;
    if (mat == 2) { // river v6.5: flow streaks + layered reflection/foam
      // vColor.r = normalised depth, vColor.g = shore distance (geometry).
      float depthN = vColor.r;
      float depth = depthN * 4.2;
      // Current runs along +x: anisotropic streak noise stretched with the
      // flow so the near field reads as moving water, never flat blue.
      float streak1 = vnoise(vec2(vWorld.x * 0.30 - uTime * 0.85,
        vWorld.z * 2.6));
      float streak2 = vnoise(vec2(vWorld.x * 0.85 - uTime * 1.9 + 7.0,
        vWorld.z * 5.2));
      float streak3 = vnoise(vec2(vWorld.x * 0.12 - uTime * 0.38 + 13.0,
        vWorld.z * 1.15));
      vec2 fuv1 = vWorld.xz * vec2(0.14, 0.20)
        + vec2(uTime * 0.055, uTime * 0.021);
      vec2 fuv2 = vWorld.xz * vec2(0.38, 0.30)
        - vec2(uTime * 0.034, uTime * 0.072);
      vec3 n1 = texture(uNrmWater, fuv1).rgb * 2.0 - 1.0;
      vec3 n2 = texture(uNrmWater, fuv2).rgb * 2.0 - 1.0;
      // Animated ripple rings from the current itself (third detail layer).
      float rip = sin(vWorld.x * 2.4 + vnoise(vWorld.xz * 1.4) * 9.0
        - uTime * 2.6) * 0.5 + 0.5;
      float nAmp = 0.55 + nearF * 0.55; // near ripples bite, far stays calm
      vec3 wN = normalize(vec3(n1.x * nAmp + n2.x * 0.42
          + (streak2 - 0.5) * 0.30,
        1.0, n1.y * nAmp + n2.y * 0.42 + (rip - 0.5) * 0.14
          + (streak1 - 0.5) * 0.22));
      vec3 V = normalize(uCam - vWorld);
      float fres = 0.03 + 0.97 * pow(1.0 - max(dot(V, wN), 0.0), 5.0);
      // Sky reflection: dusk gradient by reflected ray + ember tint, broken
      // by dark bank/tree reflection smears dragged along the current.
      vec3 R = reflect(-V, wN);
      vec3 skyRef = mix(vec3(0.090, 0.115, 0.150), vec3(0.30, 0.215, 0.185),
        pow(clamp(1.0 - R.y, 0.0, 1.0), 2.2));
      skyRef += vec3(0.20, 0.115, 0.05) * pow(clamp(R.x * -0.5 + 0.5, 0.0, 1.0), 3.0);
      float bankRef = smoothstep(0.45, 0.85,
        vnoise(vec2(vWorld.x * 1.6, vWorld.z * 0.22 - uTime * 0.06)));
      skyRef = mix(skyRef, vec3(0.022, 0.048, 0.052), bankRef * 0.70);
      skyRef *= 0.42 + streak3 * 0.55 + streak1 * 0.62 + streak2 * 0.34; // broken reflection, never flat
      // Depth absorption: teal-green shallows -> desaturated deep channel,
      // with refracted caustic light dancing on the pebble bed.
      vec3 shallow = vec3(0.030, 0.085, 0.100);
      vec3 deep = vec3(0.014, 0.042, 0.058);
      vec3 body = mix(shallow, deep, smoothstep(0.15, 2.6, depth));
      float ca = vnoise(vWorld.xz * 2.2 + vec2(uTime * 0.55, uTime * 0.2));
      float ca2 = vnoise(vWorld.xz * 4.6 - vec2(uTime * 0.8, uTime * 0.35));
      float caustic = pow(clamp(ca * ca2 * 2.6, 0.0, 1.0), 2.0);
      body += vec3(0.13, 0.18, 0.20) * caustic
        * (1.0 - smoothstep(0.4, 3.0, depth)) * 0.34;
      // Flow structure in the body itself: bright current threads and dark
      // troughs sliding downstream, strongest in the near field.
      float thread = smoothstep(0.58, 0.92, streak1 * 0.55 + streak2 * 0.45);
      body *= 0.62 + streak3 * 0.58 + streak1 * 0.42;
      body += vec3(0.085, 0.115, 0.125) * thread * (0.45 + nearF * 0.75);
      body *= 1.0 - smoothstep(0.75, 0.95, streak2) * 0.18 * nearF;
      base = mix(body, skyRef * 0.95, clamp(fres * 0.85 + 0.16, 0.0, 0.78));
      // Dusk glint: tight sparkle path + a broad sheen so foreground water
      // facing the camera still catches light instead of going flat.
      vec3 L = normalize(vec3(-0.45, 0.62, 0.64));
      float spec = pow(max(dot(reflect(-L, wN), V), 0.0), 160.0);
      float sheen = pow(max(dot(reflect(-L, wN), V), 0.0), 36.0);
      base += vec3(0.85, 0.62, 0.42) * spec * 0.42;
      base += vec3(0.30, 0.30, 0.33) * sheen * (0.10 + nearF * 0.14);
      float sparkle = pow(clamp(n1.z * 0.5 + n2.z * 0.5, 0.0, 1.0), 6.0);
      base += vec3(0.18, 0.22, 0.28) * sparkle * 0.10;
      // Foam, three layers: shore lace washing with a phase, mid-channel
      // flecks riding the current threads, fine bubble grain near camera.
      float foamBand = 1.0 - smoothstep(0.04, 0.42, depth);
      float wash = 0.5 + 0.5 * sin(depth * 14.0 - uTime * 1.8
        + vnoise(vWorld.xz * 1.8) * 6.0);
      float foamN = vnoise(vWorld.xz * 2.6 + vec2(uTime * 0.35, -uTime * 0.15));
      float foamN2 = vnoise(vWorld.xz * 6.5 - vec2(uTime * 0.5, uTime * 0.2));
      float shoreFoam = foamBand
        * smoothstep(0.52, 0.92, foamN * 0.6 + foamN2 * 0.4 + wash * 0.16);
      float fleckFoam = smoothstep(0.78, 0.96, streak1 * 0.5 + streak2 * 0.5)
        * (1.0 - smoothstep(0.5, 2.4, depth)) * 0.55;
      float grainFoam = smoothstep(0.82, 0.98, foamN2) * nearF * foamBand;
      float foam = clamp(shoreFoam + fleckFoam + grainFoam * 0.6, 0.0, 1.0);
      base = mix(base, vec3(0.36, 0.41, 0.45), foam * 0.48);
      waterFoam = foam;
    }
    if (mat == 3) { // plaster: grain, hairline cracks, rain stains, moss foot
      float grain = vnoise(uv * 46.0);
      float crack = smoothstep(0.018, 0.0, abs(vnoise(uv * 6.5 + 9.0) - 0.5));
      float stain = vnoise(vec2(uv.x * 7.0, uv.y * 0.8));
      base *= 0.90 + grain * 0.20;
      base *= 1.0 - crack * 0.20 * nearF;
      base = mix(base, base * vec3(0.82, 0.78, 0.70),
        smoothstep(0.55, 0.9, stain) * 0.35);
      base = mix(base, base * vec3(0.55, 0.85, 0.55),
        smoothstep(0.62, 0.92, vnoise(uv * 5.0 + 3.0)) * 0.30);
      base *= vec3(0.96, 0.90, 0.82);
    }
    if (mat == 5 || mat == 9) { // stone/rock v6.5: pressed down, never white
      float moss = smoothstep(0.52, 0.88, vnoise(uv * 4.2 + 17.0));
      float lich = smoothstep(0.78, 0.96, vnoise(uv * 23.0 + 5.0));
      float crevice = vnoise(uv * 9.0 + 2.0);
      base *= mat == 9 ? 0.66 : 0.82; // boulders/bridge stone read mid-grey
      base *= 0.82 + crevice * 0.26;   // crevice AO breaks the smooth faces
      base = mix(base, base * vec3(0.45, 0.85, 0.45), moss * 0.42);
      base = mix(base, vec3(0.38, 0.44, 0.34), lich * 0.22 * nearF);
      if (mat == 9) rockF = 0.75;
    }
    if (mat == 7) { // wood: growth-ring contrast near camera
      float rings = 0.5 + 0.5 * sin(uv.x * 90.0 + vnoise(uv * 6.0) * 14.0);
      base *= 0.88 + rings * 0.24 * (0.4 + nearF * 0.6);
    }
    if (mat == 4) { // roof tiles: per-tile value variation + moss rows
      float tileVar = vhash(floor(vec2(uv.x * 7.0, uv.y * 5.0)));
      base *= 0.88 + tileVar * 0.24;
      base = mix(base, base * vec3(0.55, 0.85, 0.55),
        smoothstep(0.6, 0.92, vnoise(uv * 3.4 + 21.0)) * 0.28);
    }
    if (mat == 6) { // pine needles: fine two-octave speckle near camera
      float nd = vnoise(vWorld.xz * 6.0 + vWorld.y * 3.0);
      float nd2 = vnoise(vWorld.xz * 17.0 - vWorld.y * 5.0);
      base *= 0.88 + nd * 0.24 + (nd2 - 0.5) * 0.16 * nearF;
      base = mix(base, base * vec3(0.72, 1.12, 0.82), smoothstep(0.55, 0.9, nd) * 0.35);
    }
    if (mat == 1) { // steep faces v6.5: true rock strata, never smooth blue
      // Canyon walls here are 30-50 deg slopes (N.y 0.65-0.88): the ramp
      // gives full rock below N.y 0.76, ~0.6 at 0.85, none on meadow.
      float steep = 1.0 - smoothstep(0.76, 0.94, N.y);
      steep *= 1.0 - smoothstep(46.0, 60.0, vWorld.y) * 0.85; // keep snowline
      if (steep > 0.01) {
        // Wall-plane coordinates: horizontal run along the face + height.
        float run = abs(N.x) > abs(N.z) ? vWorld.z : vWorld.x;
        vec2 wallUv = vec2(run, vWorld.y);
        vec3 rockTex = texture(uTexRock, wallUv * vec2(0.30, 0.42)).rgb;
        vec3 rockFine = texture(uTexRock, wallUv * vec2(1.25, 1.7) + 0.37).rgb;
        // Sedimentary bands: warped horizontal strata with dark seams and
        // a lit ledge lip on each band, alternating warm/cool grey.
        float warp = vnoise(vec2(run * 0.16, vWorld.y * 0.10)) * 1.6;
        float bandPos = vWorld.y * 0.78 + warp;
        float bandId = floor(bandPos);
        float bandFrac = fract(bandPos);
        float bandTint = vhash(vec2(bandId, 3.7));
        float seam = 1.0 - smoothstep(0.0, 0.14, min(bandFrac, 1.0 - bandFrac));
        float ledge = smoothstep(0.55, 0.92, bandFrac)
          * (1.0 - smoothstep(0.92, 1.0, bandFrac));
        // Vertical fracture streaks + blocky jointing across the face.
        float frac1 = vnoise(vec2(run * 3.6, vWorld.y * 0.28));
        float fracture = smoothstep(0.72, 0.94, frac1);
        float joint = vnoise(vec2(run * 0.55 + bandId * 0.37, bandId * 0.9));
        float grain = vnoise(wallUv * vec2(9.0, 12.0));
        float ao = 0.62 + 0.38 * vnoise(wallUv * vec2(1.3, 1.8) + 5.0);
        vec3 coolBand = vec3(0.125, 0.135, 0.160);
        vec3 warmBand = vec3(0.205, 0.190, 0.180);
        vec3 rockCol = mix(coolBand, warmBand, bandTint * 0.38);
        rockCol *= 0.78 + rockTex.g * 0.44;
        rockCol *= 0.74 + rockFine.g * 0.55;
        rockCol *= 0.80 + grain * 0.40;
        rockCol *= ao;
        rockCol *= 1.0 - seam * 0.20;              // dark bedding seams
        rockCol *= 1.0 + ledge * 0.14;             // lit ledge lips
        rockCol *= 1.0 - fracture * 0.22;          // fracture streaks
        rockCol *= 0.90 + joint * 0.20;            // block jointing
        // Scree/moss only where the face eases off, not on the steep part.
        float ease = 1.0 - steep;
        rockCol = mix(rockCol, rockCol * vec3(0.55, 0.85, 0.55),
          smoothstep(0.6, 0.9, vnoise(vWorld.xz * 0.9 + 4.0)) * 0.35 * ease);
        base = mix(base, rockCol, steep * 0.96);
        rockF = steep;
      }
    }
    if (mat == 1) { // soft organic cloud-noise grass, never square mosaic
      float n1 = vnoise(vWorld.xz * 0.55);
      float n2 = vnoise(vWorld.xz * 0.16 + 31.7);
      float n3 = vnoise(vWorld.xz * 1.9 + 7.3);
      float grassF = 1.0 - rockF; // grass tint never washes the rock back
      base *= 1.0 + (n1 * 0.11 + (n3 - 0.5) * 0.05 - 0.06) * grassF;
      base = mix(base, base * vec3(0.74, 1.10, 0.87),
        smoothstep(0.52, 0.88, n2) * 0.42 * grassF);
      base = mix(base, base * vec3(1.13, 1.02, 0.68),
        smoothstep(0.68, 0.95, n1) * 0.26 * grassF);
      // Near-field meadow breakup: foreground slopes read as flat
      // periwinkle without speckle/patch contrast (v6.5 residual).
      float speck = vnoise(vWorld.xz * 3.2);
      float patch2 = vnoise(vWorld.xz * 0.85 + 11.0);
      base *= 1.0 + ((speck - 0.5) * 0.36 + (patch2 - 0.5) * 0.32)
        * nearF * grassF;
      float lum1 = dot(base, vec3(0.299, 0.587, 0.114));
      base = mix(base, vec3(lum1) * vec3(0.82, 1.06, 0.98),
        0.16 * grassF); // keep the meadow saturated, never washed to snow
    }
  }
  // Baked valley light map warms ground near the beacon route.
  if (mat == 1) {
    vec2 buv = vec2((vWorld.x + 200.0) / 400.0, (vWorld.z + 130.0) / 260.0);
    vec3 baked = texture(uBaked, buv).rgb;
    base += baked * vec3(0.07, 0.045, 0.012);
  }
  // Cold dusk ambient with a faint warm bounce from the ember horizon.
  // Rock keeps a near-neutral grade: the full cold grade re-blued the
  // canyon walls into smooth blue-grey (v6.4 residual defect).
  vec3 gradeMul = mix(vec3(0.94, 1.05, 1.08), vec3(1.04, 1.00, 1.08), rockF); // never royal blue
  vec3 coldAdd = mix(vec3(0.075, 0.115, 0.150) * 0.30,
    vec3(0.045, 0.052, 0.075), rockF);
  if (mat == 2) { // water: neutral grade, never saturated royal blue
    gradeMul = vec3(1.02, 1.04, 1.06);
    coldAdd = vec3(0.010, 0.016, 0.024);
  }
  vec3 color = base * gradeMul + coldAdd;
  // Dusk key light from the ember horizon + sky hemisphere by face normal:
  // solid modelled shading (shader-pack feel) instead of flat colour.
  vec3 L = normalize(vec3(-0.45, 0.62, 0.64));
  float diff = clamp(dot(N, L), 0.0, 1.0);
  color *= 0.88 + diff * 0.28 + max(N.y, 0.0) * 0.08;
  if (mat == 2) { // grazing mirror + foam stays bright through grading
    vec3 V = normalize(uCam - vWorld);
    float fres = pow(1.0 - max(dot(V, vec3(0.0, 1.0, 0.0)), 0.0), 3.0);
    color = mix(color, vec3(0.105, 0.135, 0.175), fres * 0.20);
    color = mix(color, vec3(0.42, 0.47, 0.51), waterFoam * 0.20);
  }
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
      color += warm * (wash * 0.13 + heart * 0.27) * 1.05 * (0.36 + 0.34 * base);
      // Gentle breathing of the firelight.
      color += warm * heart * 0.05 * sin(uTime * 2.3 + b.x * 0.7 + b.y * 1.3);
    }
  }
  if (mat == 2) { // lamp reflections: elongated glitter streaks toward viewer
    vec3 V = normalize(uCam - vWorld);
    vec2 viewDir = normalize(V.xz + vec2(0.0001));
    vec2 perpDir = vec2(-viewDir.y, viewDir.x);
    for (int i = 0; i < 14; i++) {
      vec4 b = uBeacons[i];
      if (b.w <= 0.001) continue;
      vec2 rel = vWorld.xz - b.xy;
      float along = dot(rel, viewDir);   // >0 between lamp and camera
      float perp = abs(dot(rel, perpDir));
      float width = 0.30 + max(along, 0.0) * 0.055;
      float streak = exp(-perp * perp / (width * width))
        * exp(-max(along, 0.0) * 0.055)
        * smoothstep(-6.0, 1.5, along) * b.w;
      float glitter = 0.35 + 0.65 * pow(vnoise(
        vWorld.xz * vec2(3.2, 7.5) + vec2(0.0, uTime * 1.7 + b.x)), 1.6);
      color += vec3(1.0, 0.62, 0.24) * streak * glitter * 0.85;
    }
  }
  // Emissive parts: lamp cores, tower fire, lit windows, the golden route.
  if (mat != 2) color += base * vGlow * 1.05;
  // Dusk fog toward a mauve-ember horizon, never to black.
  float dist = distance(uCam, vWorld);
  float fog = smoothstep(110.0, 380.0, dist);
  float litFog = clamp(uBeacons[10].w + uBeacons[11].w + uBeacons[12].w, 0.0, 1.0);
  color = mix(color, mix(vec3(0.24, 0.31, 0.44), vec3(0.48, 0.33, 0.28), litFog * 0.55), fog * 0.46); // cold fog #1f2e4d, lit #6b4a42
  // Brightness floor: cold ground keeps its indigo body; rock floor is
  // neutral so strata seams stay dark instead of lifting to blue.
  vec3 floorCol = mix(base * vec3(0.46, 0.56, 0.66) + vec3(0.070, 0.090, 0.115),
    base * vec3(0.52, 0.52, 0.58) + vec3(0.028, 0.034, 0.050), rockF);
  if (mat == 2) floorCol = base * vec3(0.55, 0.58, 0.62)
    + vec3(0.012, 0.020, 0.028);
  color = max(color, floorCol);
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
  vec3 graded = mat == 2 ? color * 1.10 + vec3(0.006, 0.009, 0.014)
    : color * 1.21 + vec3(0.012, 0.015, 0.022);
  float lum = dot(graded, vec3(0.299, 0.587, 0.114));
  graded = mix(vec3(lum), graded, mat == 2 ? 0.82 : 1.14); // saturated dusk
  graded += mix(vec3(-0.012, 0.004, 0.030), vec3(0.030, 0.012, -0.018),
    smoothstep(0.12, 0.75, lum));
  float wAlpha = mat == 2
    ? clamp(vGlow * (0.46 + 0.52 * smoothstep(0.0, 1.8, vColor.r * 4.2))
        + waterFoam * 0.26, 0.0, 0.93)
    : uAlpha;
  fragColor = vec4(graded, wAlpha);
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
