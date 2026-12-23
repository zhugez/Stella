const COMMON = `#version 300 es
precision highp float;
`;

export const LIT_VS = `${COMMON}
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor; layout(location=2) in vec2 aUv;
uniform mat4 uVP, uModel, uSunVP;
uniform float uLeaf, uBend; // a page being turned: 0 lies right, 1 lies left, below 0 is not a leaf
vec3 leaf(vec3 p){
  if (uLeaf < 0.0) return p;
  float t = p.x / 1.5, a = clamp(3.14159 * uLeaf - uBend * sin(3.14159 * uLeaf) * t * t, 0.0, 3.14159), y = p.y * (1.0 - 2.0 * uLeaf);
  return vec3(cos(a) * p.x - sin(a) * y, sin(a) * p.x + cos(a) * y + 0.004, p.z);
}
uniform float uShells;   // sheets stacked behind a card to give it thickness
out vec3 vPos, vNor; out vec2 vUv; out vec4 vSun; flat out float vShell;
void main(){
  vShell = uShells - 1.0 - float(gl_InstanceID);
  vec4 w = uModel * vec4(leaf(aPos), 1.0);
  vNor = normalize(mat3(uModel) * aNor);
  w.xyz -= vNor * vShell * 0.0035;
  vPos = w.xyz; vUv = aUv;
  vSun = uSunVP * vec4(w.xyz + vNor * 0.012, 1.0);
  gl_Position = uVP * w;
}`;

/* uMode: 0 page, 1 paper block, 2 solid, 3 card, 4 table shadow, 5 brass, 6 dial */
export const LIT_FS = `${COMMON}
in vec3 vPos, vNor; in vec2 vUv; in vec4 vSun; flat in float vShell;
uniform int uMode; uniform bool uBoth, uMirror; uniform float uLeaf, uSheet; // uSheet: where the map gives way to squared paper
uniform sampler2D uTex;
uniform highp sampler2DShadow uShadow;
uniform vec3 uColor, uEye, uSunDir, uSun, uSky, uBounce, uShade, uLamp, uLampPos;
uniform float uNight, uDark, uSoft, uFade; // uNight also rises when the lamps flare; uDark is the hour alone
uniform vec3 uBeam;      // lighthouse beam: direction on the page (x, z) and strength
uniform vec4 uFeet[14];  // x, z, half width, strength of each card's contact shadow
uniform float uSnow;      // on a page how much snow lies, on a card how deep it lies on its top edges (share of its height)
uniform vec4 uGlow;      // lit window in texture space: x, y, radius, strength
out vec4 o;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
float shadow(){
  vec3 p = vSun.xyz * 0.5 + 0.5;
  if (p.x < 0.0 || p.y < 0.0 || p.x > 1.0 || p.y > 1.0) return 1.0;
  float a = h(gl_FragCoord.xy) * 6.283, s = 0.0; mat2 r = mat2(cos(a), sin(a), -sin(a), cos(a));
  const vec2 K[8] = vec2[8](vec2(-.33,-.94), vec2(.94,-.18), vec2(-.77,.29), vec2(.25,.93), vec2(.38,-.45), vec2(-.35,-.28), vec2(.46,.36), vec2(-.12,.52));
  for (int i = 0; i < 8; i++) s += texture(uShadow, vec3(p.xy + r * K[i] * uSoft, p.z - (uMode == 1 ? 0.006 : 0.0022)));
  return s / 8.0;
}
float contact(){
  float s = 1.0;
  for (int i = 0; i < 14; i++){ vec4 f = uFeet[i]; if (f.w <= 0.0) continue;
    vec2 d = vec2(max(0.0, abs(vPos.x - f.x) - f.z), (vPos.z - f.y) * (vPos.z > f.y ? 1.5 : 0.8));
    s *= 1.0 - f.w * 0.62 * exp(-dot(d, d) * 420.0) - f.w * 0.2 * exp(-dot(d, d) * 45.0); }
  return s;
}
vec3 tone(vec3 c){ c = max(c, 0.0); vec3 s = c / (1.0 + max(c - 0.72, 0.0) * 0.85); return pow(clamp(s, 0.0, 1.0), vec3(1.0 / 2.2)); }
vec3 lin(vec3 c){ return pow(c, vec3(2.2)); }
void main(){
  vec3 N = normalize(vNor), V = normalize(uEye - vPos), base = uColor; float a = 1.0, wrap = 0.12, spec = 0.0; vec3 glow = vec3(0.0);
  if (uMode == 4) {
    float sh = 1.0 - shadow();
    vec2 e = max(abs(vPos.xz) - vec2(1.55, 1.04), 0.0); float d = length(e);
    float ao = exp(-d * d * 60.0) * 0.55 + exp(-d * 3.2) * 0.16;
    float k = clamp(sh * 0.34 * exp(-d * 2.4) + ao * 0.7, 0.0, 0.62) * smoothstep(3.4, 1.6, length(vPos.xz * vec2(0.8, 1.0))) * uFade;
    o = vec4(uShade * k, k); return;
  }
  if (uMode == 0) {
    vec2 uv = uMirror ? vec2(1.0 - vUv.x, vUv.y) : vUv; vec2 at = vec2((uv.x - 0.5) * 3.0, uv.y * 2.0 - 1.0);
    if (uLeaf >= 0.0) { N = normalize(cross(dFdx(vPos), dFdy(vPos))); if (dot(N, V) < 0.0) N = -N; }
    vec3 art = texture(uTex, uv).rgb;
    // Squared school paper; the painted sea runs into it.
    vec2 g = at / 0.05; vec2 w = fwidth(g); vec2 q = abs(fract(g - 0.5) - 0.5) / w; float line = 1.0 - min(min(q.x, q.y), 1.0);
    vec2 g4 = g / 4.0; vec2 q4 = abs(fract(g4 - 0.5) - 0.5) / fwidth(g4); float bold = 1.0 - min(min(q4.x, q4.y), 1.0);
    vec3 sheet = mix(lin(vec3(1.0, 0.975, 0.92)), lin(vec3(0.42, 0.56, 0.78)), line * 0.16 + bold * 0.3);
    float edge = at.y + (n(at * 5.0) - 0.5) * 0.34 + (n(at * 23.0) - 0.5) * 0.09 - at.x * 0.1;
    base = mix(art, sheet, smoothstep(uSheet, uSheet + 0.05, edge));
    base *= 0.965 + 0.06 * n(at * 160.0);
    // Drifts gather toward the back of the book.
    float drift = n(at * 2.3 + 7.0) * 0.6 + n(at * 6.0) * 0.28 + n(at * 19.0) * 0.12 - at.y * 0.2;
    base = mix(base, lin(vec3(0.95, 0.97, 1.0)) * (0.93 + 0.07 * n(at * 90.0)), min(uSnow, 1.0) * smoothstep(0.4, 0.56, drift + (uSnow - 1.0) * 0.5) * 0.94);
    if (uLeaf < 0.0) base *= contact();
    wrap = 0.2;
    base *= mix(0.42, 1.0, smoothstep(0.0, 0.2, abs(at.x)));
  } else if (uMode == 1) {
    float sheets = vUv.y * 34.0; float f = fwidth(sheets);
    base = lin(vec3(0.93, 0.87, 0.76)) * mix(0.62 + 0.38 * smoothstep(0.0, 0.5, abs(fract(sheets) - 0.5) * 2.0), 0.84, clamp(f, 0.0, 1.0));
    base *= 0.86 + 0.2 * n(vec2(vUv.x * 5.0, floor(sheets) * 3.7)); base *= mix(0.55, 1.0, smoothstep(0.0, 0.35, vUv.y)); wrap = 0.35;
  } else if (uMode == 3) {
    vec4 t = texture(uTex, vUv); a = t.a; if (a < 0.02) discard;
    base = t.rgb; wrap = 0.55;
    if (vShell > 0.5) base = lin(vec3(0.9, 0.85, 0.75)) * 0.8;
    if (!gl_FrontFacing && !uBoth) base = lin(vec3(0.93, 0.89, 0.8));
    base *= 0.97 + 0.05 * n(vUv * 420.0);
    if (uSnow > 0.0 && vShell < 0.5) {
      float up = vUv.y - uSnow * (0.35 + 0.9 * n(vec2(vUv.x * 13.0, 3.0)));
      base = mix(base, lin(vec3(0.95, 0.97, 1.0)), 1.0 - smoothstep(0.3, 0.7, up < 0.0 ? 0.0 : texture(uTex, vec2(vUv.x, up)).a));
    }
    float d = length((vUv - uGlow.xy) * vec2(1.0, 0.8)) / max(uGlow.z, 0.001);
    glow = t.rgb * uLamp * uGlow.w * smoothstep(1.0, 0.3, d) * smoothstep(0.25, 0.7, t.r) * step(vShell, 0.5);
  } else if (uMode == 5) { spec = 1.0; }
  else if (uMode == 6) { base = texture(uTex, vUv).rgb; spec = 0.12; }
  if (uMode == 0 || uMode == 1) base *= mix(vec3(1.0), vec3(0.13, 0.21, 0.36), uDark); // pages and snow are night-blue after dark
  float sh = shadow();
  float ndl = clamp((dot(N, uSunDir) + wrap) / (1.0 + wrap), 0.0, 1.0);
  vec3 amb = mix(uBounce, uSky, N.y * 0.5 + 0.5);
  vec3 L = uLampPos - vPos; float ld = dot(L, L); L /= sqrt(ld);
  vec3 lamp = uLamp * uNight * (0.35 + 0.65 * max(dot(N, L), 0.0)) / (1.5 + ld * 1.7);
  vec2 away = vPos.xz - uLampPos.xz;
  lamp += uLamp * uBeam.z * smoothstep(0.93, 0.992, dot(away / max(length(away), 0.001), uBeam.xy)) * smoothstep(0.1, 0.5, length(away)) / (1.0 + ld * 0.18);
  vec3 c = base * (amb + uSun * ndl * sh + lamp) + glow * uNight;
  if (spec > 0.0) {
    vec3 H = normalize(uSunDir + V); vec3 R = reflect(-V, N);
    float env = 0.5 + 0.5 * R.y + 0.35 * sin(R.x * 5.0 + R.z * 3.0);
    c += spec * mix(vec3(1.0), uColor * 1.6, 0.7) * (pow(max(dot(N, H), 0.0), 60.0) * uSun * 1.4 * sh + env * amb * 0.55);
  }
  c = tone(c) + (h(gl_FragCoord.xy) - 0.5) * 0.016;
  o = vec4(c * a, a);
}`;

export const DEPTH_VS = `${COMMON}
layout(location=0) in vec3 aPos; layout(location=2) in vec2 aUv;
uniform mat4 uVP, uModel; out vec2 vUv;
uniform float uLeaf, uBend; // a page being turned: 0 lies right, 1 lies left, below 0 is not a leaf
vec3 leaf(vec3 p){
  if (uLeaf < 0.0) return p;
  float t = p.x / 1.5, a = clamp(3.14159 * uLeaf - uBend * sin(3.14159 * uLeaf) * t * t, 0.0, 3.14159), y = p.y * (1.0 - 2.0 * uLeaf);
  return vec3(cos(a) * p.x - sin(a) * y, sin(a) * p.x + cos(a) * y + 0.004, p.z);
}
void main(){ vUv = aUv; gl_Position = uVP * uModel * vec4(leaf(aPos), 1.0); }`;
export const DEPTH_FS = `${COMMON}
in vec2 vUv; uniform sampler2D uTex; uniform bool uCut;
void main(){ if (uCut && texture(uTex, vUv).a < 0.5) discard; }`;

export const SKY_VS = `${COMMON}
const vec2 P[3] = vec2[3](vec2(-1.0,-1.0), vec2(3.0,-1.0), vec2(-1.0,3.0));
out vec2 vUv; void main(){ vUv = P[gl_VertexID] * 0.5 + 0.5; gl_Position = vec4(P[gl_VertexID], 0.0, 1.0); }`;
/** The page itself: flat where the text sits, opening into sky behind the book. */
export const SKY_FS = `${COMMON}
in vec2 vUv; out vec4 o; uniform vec3 uPage, uAir, uHorizon; uniform vec2 uCentre; uniform float uAspect;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main(){
  vec2 d = (vUv - uCentre) * vec2(uAspect, 1.15);
  float k = exp(-dot(d, d) * 2.3), low = exp(-pow((vUv.y - uCentre.y + 0.06) * 3.4, 2.0));
  vec3 c = mix(uPage, uAir, k * 0.92); c = mix(c, uHorizon, k * low * 0.8);
  o = vec4(c + (h(gl_FragCoord.xy) - 0.5) * 0.014, 1.0);
}`;

export const STAR_VS = `${COMMON}
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aColor; layout(location=2) in float aSeed;
uniform mat4 uVP, uModel; uniform float uSize, uTime, uTop; out vec3 vColor; out float vA;
void main(){ vec4 w = uModel * vec4(aPos, 1.0); gl_Position = uVP * w;
  vA = 0.45 + 0.55 * fract(aSeed * 7.3); vA *= 0.75 + 0.25 * sin(uTime * (0.6 + aSeed) + aSeed * 60.0);
  vA *= 1.0 - 0.88 * smoothstep(uTop - 0.12, uTop, gl_Position.y / gl_Position.w); // dim behind the navigation
  gl_PointSize = uSize * (0.7 + 1.5 * pow(aSeed, 6.0) * 2.0); vColor = mix(aColor, vec3(1.0, 0.9, 0.7), 0.5); }`;
export const STAR_FS = `${COMMON}
in vec3 vColor; in float vA; uniform float uAlpha; out vec4 o;
void main(){ vec2 c = gl_PointCoord * 2.0 - 1.0; float d = dot(c, c); if (d > 1.0) discard; float a = exp(-d * 3.5) * vA * uAlpha;
  o = vec4(vColor * a, 0.0); }`;

/** Lighthouse beam and lantern halo, drawn as additive quads. */
export const BEAM_FS = `${COMMON}
in vec2 vUv; uniform vec3 uColor; uniform float uAlpha; uniform int uKind; out vec4 o;
void main(){
  float a;
  if (uKind == 0) { float t = vUv.x, y = abs(vUv.y - 0.5) * 2.0 / mix(0.1, 1.0, t); a = exp(-y * y * 3.0) * pow(1.0 - t, 1.6) * smoothstep(0.0, 0.03, t); }
  else { float d = length(vUv - 0.5) * 2.0; a = pow(max(0.0, 1.0 - d), 2.6); }
  o = vec4(uColor * a * uAlpha, 0.0);
}`;
export const BEAM_VS = `${COMMON}
layout(location=0) in vec3 aPos; layout(location=2) in vec2 aUv; uniform mat4 uVP, uModel; out vec2 vUv;
void main(){ vUv = aUv; gl_Position = uVP * uModel * vec4(aPos, 1.0); }`;
