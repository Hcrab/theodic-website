/* Theodic — Bilal Liquid Glass Optical Engine (Zero-Dependency Vanilla WebGL2 Port)
   Faithful single-context WebGL2 port of bilalgursen/liquid-glass (MIT) engineered
   for static HTML/CSS/JS with zero build step, 1 shared WebGL2 context across the
   entire site (reused by optical-motion.js), 0 idle rAF loops, and full accessibility:
   - Verbatim Bilal FRAGMENT shader (sdRoundBox/bodyRect SDF, radial/bezel/convex bend,
     32-tap golden-angle spiral frost, RGB dispersion, rim MIRROR reflection, cursor Fresnel,
     warm bottom caustic, GLOW/LIGHT press illumination, COHESION SDF melt bridges, uDrop metaball)
   - Verbatim Bilal physics constants (SPRINGS, PULL, GLOW, GLOW_BRIEF, LIGHT, COHESION, MIRROR)
   - Shared-context gather_lean shader (toast radial page-lean) + Architectural Edition Refocus
     3-tier trilingual typography choreography (zero neon wipes, zero idle loops)
   - Real-DOM-glyph GlassLens tracks (Top Nav, Language Switcher, 5-Stage Pipeline) with press-hold drag
   - GlassButton with gel PULL stretch + COHESION sibling bridges, single signature GlassActionButton
     metaball droplet on #contact, radial-bend GlassCard (.cta__inner & .outcomes .metric back-plane),
     and global GlassToaster with gatherPage radial page-lean ripple.
*/
(function () {
  "use strict";

  var TAU = Math.PI * 2;
  var reducedMotionMq =
    typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)")
      : null;
  var reducedTransMq =
    typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-transparency: reduce)")
      : null;
  var moreContrastMq =
    typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-contrast: more)")
      : null;
  var coarsePointerMq =
    typeof window.matchMedia === "function"
      ? window.matchMedia("(pointer: coarse)")
      : null;

  function prefersReducedMotion() {
    return Boolean(reducedMotionMq && reducedMotionMq.matches);
  }
  function prefersReducedTransparency() {
    return Boolean(
      (reducedTransMq && reducedTransMq.matches) ||
      (moreContrastMq && moreContrastMq.matches)
    );
  }
  function isCoarsePointer() {
    return Boolean(coarsePointerMq && coarsePointerMq.matches);
  }
  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }
  function lerp(a, b, t) {
    return a + (b - a) * t;
  }
  function getLang() {
    var lang = document.documentElement.lang || "en";
    return lang === "zh-HK" || lang === "zh-CN" ? lang : "en";
  }

  /* =========================================================================
     0. Unified Motion Telemetry Registry (shared with optical-motion.js)
     ========================================================================= */
  var activeLoopsMap = {};
  var motionStats = window.__THEODIC_MOTION__ || {
    activeLoops: 0,
    activeTransitions: 0,
    webgl2Contexts: 0,
    activeNames: [],
  };
  if (typeof motionStats.activeTransitions !== "number") {
    motionStats.activeTransitions = 0;
  }
  window.__THEODIC_MOTION__ = motionStats;

  function setLoopActive(name, on) {
    if (on) activeLoopsMap[name] = true;
    else delete activeLoopsMap[name];
    var keys = Object.keys(activeLoopsMap);
    motionStats.activeNames = keys;
    motionStats.activeLoops = keys.length;
  }
  motionStats._setLoop = setLoopActive;

  /* =========================================================================
     1. Verbatim bilalgursen/liquid-glass Physics Constants
     ========================================================================= */
  var SPRINGS = {
    press: { omega: 16, zeta: 0.6 },
    hoverX: { omega: 17, zeta: 0.42 },
    hoverY: { omega: 12, zeta: 0.34 },
    dropletOut: { omega: 5, zeta: 0.72 },
    dropletIn: { omega: 13, zeta: 0.7 },
    slide: { omega: 14, zeta: 0.75 },
    drag: { omega: 40, zeta: 0.999 },
  };

  var PULL = {
    smallUntil: 72,
    smallReach: 4,
    smallReachPerPx: 0.15,
    reach: 3,
    reachPerPx: 0.04,
    reachMax: 10,
    resistance: 0.55,
    stretch: 0.5,
    stretchPerSpeed: 7e-5,
    smallStretchMax: 0.2,
    stretchMax: 0.12,
  };

  var GLOW = {
    amount: 3.55,
    reach: 1.65,
    spread: 3,
    hold: 0.2,
    riseSpeed: 60,
    fadeSpeed: 5.5,
    spreadSpeed: 5,
  };

  var GLOW_BRIEF = {
    hold: 0.05,
    riseSpeed: 90,
    fadeSpeed: 11,
    spreadSpeed: 10,
  };

  var LIGHT = {
    strength: 0.3,
    strengthDark: 0.16,
    size: 0.9,
    sizeMin: 36,
    sizeMax: 180,
  };

  var COHESION = {
    reach: 1.2,
    reachMin: 2,
    reachMax: 6,
    light: 0.07,
    lightFade: 1,
  };

  var MIRROR = {
    line: 1,
    band: 0.7,
    depth: 0.58,
    fall: 1,
    soft: 1,
    gain: 1.8,
    dim: 0.65,
    under: 0.08,
    underFull: 0.24,
    reach: 0.55,
    reachMin: 24,
    reachMax: 96,
    near: 0.25,
    mid: 0.35,
    far: 0.4,
    bounce: 0.6,
    tint: 1,
  };

  function stepSpring(s, target, spec, dt) {
    var w = spec.omega;
    var z = spec.zeta;
    var steps = Math.max(1, Math.ceil(dt / 0.004));
    var h = dt / steps;
    for (var i = 0; i < steps; i++) {
      var disp = s.x - target;
      var acc = -w * w * disp - 2 * z * w * s.v;
      s.v += acc * h;
      s.x += s.v * h;
    }
    if (Math.abs(target - s.x) < 0.0025 && Math.abs(s.v) < 0.015) {
      s.x = target;
      s.v = 0;
      return false;
    }
    return true;
  }

  function rubberBand(offset, limit, c) {
    var a = Math.abs(offset);
    if (a < 1e-4 || limit <= 0) return 0;
    var sign = offset < 0 ? -1 : 1;
    return sign * ((a * c * limit) / (limit + c * a));
  }

  /* =========================================================================
     2. Single Shared Offscreen WebGL2 Context (window.__THEODIC_GL__)
     ========================================================================= */
  var DEFAULT_QUAD_VS =
    "#version 300 es\n" +
    "in vec2 a_pos;\n" +
    "out vec2 v_uv;\n" +
    "void main() {\n" +
    "  v_uv = a_pos * 0.5 + 0.5;\n" +
    "  gl_Position = vec4(a_pos, 0.0, 1.0);\n" +
    "}\n";

  var BILAL_VS =
    "#version 300 es\n" +
    "in vec2 a;\n" +
    "void main() { gl_Position = vec4(a, 0.0, 1.0); }\n";

  var GATHER_VS =
    "#version 300 es\n" +
    "in vec2 aPos;\n" +
    "out vec2 vUV;\n" +
    "void main() {\n" +
    "  vUV = aPos * 0.5 + 0.5;\n" +
    "  vUV.y = 1.0 - vUV.y;\n" +
    "  gl_Position = vec4(aPos, 0.0, 1.0);\n" +
    "}\n";

  // Verbatim bilalgursen/liquid-glass engine.ts FRAGMENT shader
  var BILAL_GLASS_FS = [
    "#version 300 es",
    "precision highp float;",
    "uniform vec2 uSize, uCenter, uHalf, uLightDir;",
    "uniform float uUnit, uDevicePx, uRadius, uBevel, uBodyX, uBand, uFieldRadius;",
    "uniform vec4 uCorners, uFieldCorners;",
    "uniform vec3 uDrop;",
    "uniform vec4 uDrops[4];",
    "uniform float uDropCount;",
    "uniform vec4 uBlob;",
    "uniform vec2 uBlobShape, uBlobNeck, uBlobFade;",
    "uniform float uRim, uCaustic, uInner, uTopRefl, uTopBase, uRimWidth, uFresnel;",
    "uniform float uShadow, uShadowSoft, uShadowOffset, uShadowFlush;",
    "uniform float uLightMix, uEdgeClear;",
    "uniform vec3 uSurface, uColor, uBorder;",
    "uniform float uBorderWidth, uBorderAlpha;",
    "uniform vec4 uOutline;",
    "uniform float uOutlineWidth;",
    "uniform sampler2D uBack, uFront;",
    "uniform float uTextured, uRefract, uMag, uDisp, uBlurCenter, uBlurEdge, uBlurShift, uFrost, uFrostBlur, uFrostMix;",
    "uniform float uFrostEdge, uSaturation, uBendCurve, uEdgeBand;",
    "uniform vec2 uRadial;",
    "uniform vec4 uBezel;",
    "uniform float uBezelShine;",
    "uniform vec4 uGlow;",
    "uniform vec2 uGlowHalo;",
    "uniform float uGlowBlob;",
    "uniform vec4 uLight;",
    "uniform vec4 uBlobMat;",
    "uniform vec4 uBlobLine;",
    "uniform vec4 uBlobLook;",
    "uniform sampler2D uFrostPic;",
    "uniform vec4 uFrostPass;",
    "uniform float uBackSkip;",
    "uniform float uCssPx;",
    "uniform sampler2D uAround;",
    "uniform vec4 uAroundBox;",
    "uniform float uAroundScale, uReach;",
    "uniform vec4 uMirror, uSeen;",
    "uniform vec2 uBounce;",
    "uniform float uFall, uSoft;",
    "uniform vec2 uUnder;",
    "uniform float uNearCount;",
    "uniform vec4 uNear[4], uNearShape[4], uNearTint[4], uNearLine[4], uNearLook[4], uNearShade[4], uNearMirror[4], uNearGlow[4], uNearLight[4];",
    "uniform vec2 uNearPair[4];",
    "uniform float uNearFade;",
    "out vec4 outColor;",
    "",
    "vec2 toUv(vec2 d) {",
    "  vec2 q = d * uUnit;",
    "  return clamp(vec2(q.x / uSize.x, 1.0 - q.y / uSize.y), vec2(0.0005), vec2(0.9995));",
    "}",
    "vec3 backdrop(vec2 st, float lod) {",
    "  vec4 c = textureLod(uBack, st, max(lod - uBackSkip, 0.0));",
    "  return c.rgb + (1.0 - c.a) * uSurface;",
    "}",
    "vec3 around(vec2 d, float spread) {",
    "  vec2 st = clamp((d - uAroundBox.xy) / uAroundBox.zw, vec2(0.002), vec2(0.998));",
    "  vec4 c = textureLod(uAround, vec2(st.x, 1.0 - st.y), log2(max(spread * uAroundScale, 1.0)));",
    "  return c.rgb + (1.0 - c.a) * uSurface;",
    "}",
    "vec3 frosted(vec2 p, float sigma) {",
    "  float lod = max(log2(sigma * 0.8 * uUnit) - 0.5, 0.0);",
    "  vec3 sum = vec3(0.0);",
    "  float total = 0.0;",
    "  for (int i = 0; i < 32; i++) {",
    "    float f = float(i) + 0.5;",
    "    float r = sqrt(f / 32.0) * 2.5 * sigma;",
    "    float a = f * 2.39996323;",
    "    float w = exp(-0.5 * r * r / (sigma * sigma));",
    "    sum += backdrop(toUv(p + r * vec2(cos(a), sin(a))), lod) * w;",
    "    total += w;",
    "  }",
    "  return sum / total;",
    "}",
    "vec3 bent(vec2 p, vec2 bend, float split, float lod) {",
    "  return vec3(",
    "    backdrop(toUv(p + bend * (1.0 + split)), lod).r,",
    "    backdrop(toUv(p + bend), lod).g,",
    "    backdrop(toUv(p + bend * (1.0 - split)), lod).b);",
    "}",
    "float roundRect(vec2 p, vec2 b, float r) {",
    "  vec2 q = abs(p) - b + r;",
    "  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;",
    "}",
    "float bodyRect(vec2 p, vec4 r) {",
    "  return roundRect(p, uHalf, p.x < 0.0 ? (p.y < 0.0 ? r.x : r.w) : (p.y < 0.0 ? r.y : r.z));",
    "}",
    "float melt(float a, float b, float k) {",
    "  float h = clamp(0.5 + 0.5 * (a - b) / k, 0.0, 1.0);",
    "  return mix(a, b, h) - k * h * (1.0 - h);",
    "}",
    "float bodyShape(vec2 p) {",
    "  float body = bodyRect(p - vec2(uBodyX, 0.0), uCorners);",
    "  if (uDrop.y > 0.0) {",
    "    float d = length(p - vec2(uDrop.x, 0.0)) - uDrop.y;",
    "    float k = max(uDrop.z, 1e-3);",
    "    float h = clamp(0.5 + 0.5 * (d - body) / k, 0.0, 1.0);",
    "    body = mix(d, body, h) - k * h * (1.0 - h);",
    "  }",
    "  for (int i = 0; i < 4; i++) {",
    "    if (float(i) >= uDropCount) break;",
    "    body = melt(length(p - uDrops[i].xy) - uDrops[i].z, body, max(uDrops[i].w, 1e-3));",
    "  }",
    "  return body;",
    "}",
    "float blobSoft(vec2 p) {",
    "  float k = uBlobShape.y;",
    "  if (uBlobNeck.y > 0.0) {",
    "    float n = (p.x - uBlobNeck.x) / uBlobNeck.y;",
    "    k *= exp(0.2 - sqrt(n * n + 0.04));",
    "  }",
    "  if (uBlobFade.x > 0.0) {",
    "    float back = smoothstep(-uHalf.y, -uHalf.y + 2.0 * uHalf.y * max(uBlobFade.y, 0.01), p.y * sign(uBlob.y));",
    "    k *= mix(1.0, back, uBlobFade.x);",
    "  }",
    "  return max(k, 1e-3);",
    "}",
    "float selfShape(vec2 p) {",
    "  float s = bodyShape(p);",
    "  if (uBlobShape.y <= 0.0) return s;",
    "  return melt(roundRect(p - uBlob.xy, uBlob.zw, uBlobShape.x), s, blobSoft(p));",
    "}",
    "float nearBox(int i, vec2 p) {",
    "  return roundRect(p - uNear[i].xy, uNear[i].zw, uNearShape[i].x);",
    "}",
    "float shape(vec2 p) {",
    "  float s = selfShape(p);",
    "  for (int i = 0; i < 4; i++) {",
    "    if (float(i) >= uNearCount) break;",
    "    s = melt(nearBox(i, p), s, max(uNearShape[i].z, 1e-3));",
    "  }",
    "  return s;",
    "}",
    "float caster(vec2 p) {",
    "  return uBlobShape.y > 0.0 && uBlobLine.z > 0.5 ? bodyShape(p) : shape(p);",
    "}",
    "float field(vec2 p) {",
    "  float f = bodyRect(p - vec2(uBodyX, 0.0), uFieldCorners);",
    "  if (uBlobShape.y > 0.0) f = melt(roundRect(p - uBlob.xy, uBlob.zw, uBlobShape.x), f, blobSoft(p));",
    "  for (int i = 0; i < 4; i++) {",
    "    if (float(i) >= uNearCount) break;",
    "    f = melt(roundRect(p - uNear[i].xy, uNear[i].zw, uNearShape[i].y), f, max(uNearShape[i].z, 1e-3));",
    "  }",
    "  return f;",
    "}",
    "float dim(float k) { return pow(clamp(k, 0.0, 1.0), 1.0 / 2.2); }",
    "vec3 dim(vec3 k) { return pow(clamp(k, 0.0, 1.0), vec3(1.0 / 2.2)); }",
    "float height(vec2 p, float bevel) {",
    "  float t = pow(clamp(-shape(p) / bevel, 0.0, 1.0), 1.0 / 1.4);",
    "  return sqrt(1.0 - (1.0 - t) * (1.0 - t));",
    "}",
    "float radialRatio(float d) {",
    "  return clamp(1.0 - abs(d) / (min(uHalf.x, uHalf.y) * uEdgeBand / 0.35), 0.0, 1.0);",
    "}",
    "vec2 radialBend(vec2 q, float d) {",
    "  vec2 c = q - vec2(uBodyX, 0.0);",
    "  float k = pow(radialRatio(d), uBendCurve) * smoothstep(1.5 * uCssPx, -0.5 * uCssPx, d);",
    "  return -c / max(length(c), 1e-4) * k * uRadial;",
    "}",
    "vec3 frostedRadial(vec2 q, float dq, float sigma) {",
    "  float lod = max(log2(sigma * 0.8 * uUnit) - 0.5, 0.0);",
    "  vec3 sum = vec3(0.0);",
    "  float total = 0.0;",
    "  for (int i = 0; i < 32; i++) {",
    "    float f = float(i) + 0.5;",
    "    float r = sqrt(f / 32.0) * 2.5 * sigma;",
    "    float a = f * 2.39996323;",
    "    vec2 t = q + r * vec2(cos(a), sin(a));",
    "    float dt = shape(t);",
    "    float w = exp(-0.5 * r * r / (sigma * sigma)) * step(dt, 0.0);",
    "    sum += backdrop(toUv(uCenter + t + radialBend(t, dt)), lod) * w;",
    "    total += w;",
    "  }",
    "  return total > 1e-4 ? sum / total : backdrop(toUv(uCenter + q + radialBend(q, dq)), lod);",
    "}",
    "float frostDeep(float d) {",
    "  if (uFrostPass.x < 1.5) return 0.0;",
    "  float band = 4.0 * uFrostPass.y * uDevicePx;",
    "  return 1.0 - smoothstep(-band, -0.5 * band, d);",
    "}",
    "vec3 frostPicture() {",
    "  return texture(uFrostPic, gl_FragCoord.xy * uFrostPass.zw).rgb;",
    "}",
    "",
    "void main() {",
    "  bool pre = uFrostPass.x > 0.5 && uFrostPass.x < 1.5;",
    "  vec2 fc = pre ? gl_FragCoord.xy * uFrostPass.y : gl_FragCoord.xy;",
    "  float frostReach = pre ? 1.0 + 2.0 * uFrostPass.y * uDevicePx : 1.0;",
    "  vec2 px = vec2(fc.x, uSize.y - fc.y);",
    "  vec2 local = px / uUnit - uCenter;",
    "  float dist = shape(local);",
    "  float side = -1.0;",
    "  float share = 1.0;",
    "  float mine = dist;",
    "  float nearTotal = 1.0;",
    "  float nearT[4] = float[4](0.0, 0.0, 0.0, 0.0);",
    "  float nearD[4] = float[4](0.0, 0.0, 0.0, 0.0);",
    "  float scale = 1.0;",
    "  float bevel = uBevel;",
    "  float refract = uRefract;",
    "  float blurShift = uBlurShift;",
    "  float shadowAmount = uShadow;",
    "  float shadowSoft = uShadowSoft;",
    "  float shadowOffset = uShadowOffset;",
    "  float ny = local.y / uHalf.y;",
    "  float nx = (local.x - uBodyX) / uHalf.x;",
    "  float ly = local.y;",
    "  vec2 lightDir = uLightDir;",
    "  vec3 lineColor = uBorder;",
    "  float lineAlpha = step(1e-4, uBorderWidth) * uBorderAlpha;",
    "  float lineWidth = uBorderWidth;",
    "  vec3 mirrorShape = vec3(uMirror.z, uReach, uSoft);",
    "  float glowNear = 0.0;",
    "  float lightNear = 0.0;",
    "  float ownLight = 1.0;",
    "  if (uNearCount > 0.0) {",
    "    mine = selfShape(local);",
    "    float nearest = 1e9;",
    "    float sumScale = 1.0;",
    "    float sumBevel = uBevel;",
    "    float sumRefract = uRefract;",
    "    vec3 sumShadow = vec3(uShadow, uShadowSoft, uShadowOffset);",
    "    vec3 sumPlace = vec3(ny, nx, ly);",
    "    vec2 sumDir = uLightDir;",
    "    vec3 sumLine = uBorder * lineAlpha;",
    "    float sumAlpha = lineAlpha;",
    "    float sumWidth = uBorderWidth * lineAlpha;",
    "    vec3 sumMirror = mirrorShape;",
    "    float apartAll = 0.0;",
    "    float glowJoined = 0.0;",
    "    float lightJoined = 0.0;",
    "    for (int i = 0; i < 4; i++) {",
    "      if (float(i) >= uNearCount) break;",
    "      float d = nearBox(i, local);",
    "      nearD[i] = d;",
    "      nearest = min(nearest, d);",
    "      float t = clamp(0.5 + (mine - d) / max(uNearShape[i].z, 1e-3), 0.0, 1.0);",
    "      nearT[i] = t;",
    "      float r = t / max(1.0 - t, 1e-4);",
    "      nearTotal += r;",
    "      vec4 n = uNear[i];",
    "      sumScale += r * uNearShade[i].w;",
    "      sumBevel += r * uNearShape[i].w;",
    "      sumRefract += r * uNearLook[i].x;",
    "      sumShadow += r * uNearShade[i].xyz;",
    "      sumPlace += r * vec3((local.y - n.y) / n.w, (local.x - n.x) / n.z, local.y - n.y);",
    "      sumDir += r * vec2(cos(uNearLook[i].w), sin(uNearLook[i].w));",
    "      float a = uNearLine[i].w;",
    "      sumLine += r * a * uNearLine[i].rgb;",
    "      sumAlpha += r * a;",
    "      sumWidth += r * a * uNearLook[i].z;",
    "      sumMirror += r * uNearMirror[i].xyz;",
    "      float join = uNearPair[i].y * exp(-max(d - mine, 0.0) / max(uHalf.y * uNearFade, 0.5));",
    "      float apart = r * (1.0 - join);",
    "      apartAll += apart;",
    "      vec2 gd = (local - uNearGlow[i].xy) / max(uNearGlow[i].z, 1.0);",
    "      float glow = uNearGlow[i].w * exp(-dot(gd, gd));",
    "      float light = uNearLight[i].w * max(1.0 - length(local - uNearLight[i].xy) / max(uNearLight[i].z, 1e-3), 0.0);",
    "      glowNear += apart * glow;",
    "      lightNear += apart * light;",
    "      glowJoined += join * glow;",
    "      lightJoined += join * light;",
    "    }",
    "    side = mine - nearest;",
    "    share = clamp(0.5 - side / (4.0 * uDevicePx), 0.0, 1.0);",
    "    scale = sumScale / nearTotal;",
    "    bevel = sumBevel / nearTotal;",
    "    refract = sumRefract / nearTotal;",
    "    blurShift = uBlurShift + log2(max(scale, 1e-3));",
    "    shadowAmount = sumShadow.x / nearTotal;",
    "    shadowSoft = sumShadow.y / nearTotal;",
    "    shadowOffset = sumShadow.z / nearTotal;",
    "    ny = sumPlace.x / nearTotal;",
    "    nx = sumPlace.y / nearTotal;",
    "    ly = sumPlace.z / nearTotal;",
    "    if (dot(sumDir, sumDir) > 1e-6) lightDir = normalize(sumDir);",
    "    lineAlpha = sumAlpha / nearTotal;",
    "    if (sumAlpha > 1e-4) {",
    "      lineColor = sumLine / sumAlpha;",
    "      lineWidth = sumWidth / sumAlpha;",
    "    }",
    "    mirrorShape = sumMirror / nearTotal;",
    "    glowNear = glowNear / nearTotal + glowJoined;",
    "    lightNear = lightNear / nearTotal + lightJoined;",
    "    ownLight = 1.0 - apartAll / nearTotal;",
    "  }",
    "  float vFade = smoothstep(-0.1, 0.9, ny) * 0.92 + 0.08;",
    "  float outside = mix(smoothstep(-4.0 * scale, 14.0 * scale, dist), 1.0, uShadowFlush);",
    "  float near = 1.0 - smoothstep(-6.0 * scale, shadowSoft, caster(local - vec2(0.0, shadowOffset)));",
    "  float far = 1.0 - smoothstep(-10.0 * scale, shadowSoft * 1.5, caster(local - vec2(0.0, shadowOffset * 1.6)));",
    "  float border = min(min(px.x, px.y), min(uSize.x - px.x, uSize.y - px.y));",
    "  float sh = clamp((near + far) * shadowAmount * vFade * outside, 0.0, 0.85) * smoothstep(0.0, 14.0, border);",
    "  vec4 outsideCol = vec4(0.0, 0.0, 0.0, 1.0 - dim(1.0 - sh));",
    "  float glowAt = 0.0;",
    "  if (uGlow.w > 0.0) {",
    "    vec2 gd = (local - uGlow.xy) / max(uGlow.z, 1.0);",
    "    glowAt = uGlow.w * exp(-dot(gd, gd));",
    "    if (uGlowHalo.x > 0.5) {",
    "      float edgeDist = uGlowHalo.x > 1.5 ? roundRect(local - uBlob.xy, uBlob.zw, uBlobShape.x) : bodyRect(local - vec2(uBodyX, 0.0), uCorners);",
    "      float halo = glowAt * uGlowHalo.y * exp(-max(edgeDist, 0.0) / 28.0) * smoothstep(0.0, 14.0, border);",
    "      float pageL = max(dot(uSurface, vec3(0.2126, 0.7152, 0.0722)), 1e-4);",
    "      float pageMax = max(max(uSurface.r, uSurface.g), uSurface.b);",
    "      float cover = clamp((pow(pageL, 1.0 / (1.0 + halo)) / pageL - 1.0) * pageMax / max(1.0 - pageMax, 1e-3), 0.0, 1.0);",
    "      outsideCol = vec4(uSurface / max(pageMax, 1e-3) * cover, cover + outsideCol.a * (1.0 - cover));",
    "    }",
    "  }",
    "  float aa = max(fwidth(dist), 1e-4);",
    "  float mask = 1.0 - smoothstep(-aa, aa, dist);",
    "  float cover = 1.0;",
    "  if (uNearCount > 0.0) {",
    "    outsideCol *= share;",
    "    float fade = 4.0 * uCssPx;",
    "    for (int i = 0; i < 4; i++) {",
    "      if (float(i) >= uNearCount) break;",
    "      float s = mine - nearD[i];",
    "      if (uNearPair[i].x > 0.5) cover *= step(s, fade + 2.0 * uDevicePx);",
    "      else cover *= smoothstep(fade, -fade, s);",
    "    }",
    "    if (cover <= 0.0 && !pre) {",
    "      outColor = outsideCol * (1.0 - mask);",
    "      return;",
    "    }",
    "  }",
    "  if (mask <= 0.0 && !pre) {",
    "    outColor = outsideCol;",
    "    return;",
    "  }",
    "  float lit = 1.0;",
    "  if (uBlobShape.y > 0.0) lit = 1.0 - smoothstep(-2.0, 8.0, bodyRect(local - vec2(uBodyX, 0.0), uCorners));",
    "  float own = (1.0 - lit) * uBlobLine.z;",
    "  float frostCover = mix(uFrost, uBlobMat.x, own);",
    "  float frostBlur = mix(uFrostBlur, uBlobMat.y, own);",
    "  float bendCurve = mix(uBendCurve, uBlobMat.z, own);",
    "  float edgeBand = mix(uEdgeBand, uBlobMat.w, own);",
    "  float e = 1.25 * scale;",
    "  float h = height(local, bevel);",
    "  vec2 grad = vec2(height(local + vec2(e, 0.0), bevel) - h, height(local + vec2(0.0, e), bevel) - h) / e;",
    "  vec3 normal = normalize(vec3(-grad * 42.0 * scale, 1.0));",
    "  float depth = clamp(1.0 - h, 0.0, 1.0);",
    "  float edge = 1.0 - smoothstep(0.0, bevel * edgeBand, -dist);",
    "  vec2 dir = normalize(vec2(shape(local + vec2(e, 0.0)) - dist, shape(local + vec2(0.0, e)) - dist) + 1e-6);",
    "  vec3 glass;",
    "  if (uTextured > 0.5 && uBezel.x > 0.0) {",
    "    float fd = field(local);",
    "    vec2 way = normalize(vec2(field(local + vec2(e, 0.0)) - fd, field(local + vec2(0.0, e)) - fd) + 1e-6);",
    "    float x = clamp(-dist / uBezel.x, 0.0, 1.0);",
    "    float pull = uBezel.y * (1.0 - sqrt((2.0 - x) * x));",
    "    vec2 middle = uCenter + vec2(uBodyX, 0.0);",
    "    vec2 base = middle + (local - vec2(uBodyX, 0.0)) / uBezel.z - way * pull;",
    "    vec2 spread = way * pull * uBezel.w;",
    "    bool split = dot(spread, spread) * uUnit * uUnit >= 0.04;",
    "    if (frostBlur > 0.0 && dist < frostReach) {",
    "      float deep = frostDeep(dist);",
    "      vec3 frost = deep > 0.0 ? frostPicture() : vec3(0.0);",
    "      if (deep < 1.0) {",
    "        vec3 here = split ? vec3(frosted(base + spread * 0.7778, frostBlur).r, frosted(base, frostBlur).g, frosted(base - spread * 0.7778, frostBlur).b) : frosted(base, frostBlur);",
    "        frost = mix(here, frost, deep);",
    "      }",
    "      if (pre) { outColor = vec4(frost, 1.0); return; }",
    "      glass = frost;",
    "    } else if (split) {",
    "      float wide = max(log2(max(length(spread) * uUnit / 3.0, 1.0)), 0.0);",
    "      vec3 a = backdrop(toUv(base + spread), wide);",
    "      vec3 b = backdrop(toUv(base + spread * 0.6667), wide);",
    "      vec3 c = backdrop(toUv(base + spread * 0.3333), wide);",
    "      vec3 d = backdrop(toUv(base), wide);",
    "      vec3 f = backdrop(toUv(base - spread * 0.3333), wide);",
    "      vec3 g = backdrop(toUv(base - spread * 0.6667), wide);",
    "      vec3 k = backdrop(toUv(base - spread), wide);",
    "      glass = vec3((a.r + b.r * 0.6667 + c.r * 0.3333) * 0.5, (b.g * 0.3333 + c.g * 0.6667 + d.g + f.g * 0.6667 + g.g * 0.3333) / 3.0, (f.b * 0.3333 + g.b * 0.6667 + k.b) * 0.5);",
    "    } else {",
    "      glass = backdrop(toUv(base), 0.0);",
    "    }",
    "    if (uSaturation != 1.0) glass = max(mix(vec3(dot(glass, vec3(0.2126, 0.7152, 0.0722))), glass, uSaturation), 0.0);",
    "  } else if (uTextured > 0.5 && (uRadial.x > 0.0 || uRadial.y > 0.0)) {",
    "    float ratio = radialRatio(dist);",
    "    float sharpLod = max(uBlurShift, 0.0);",
    "    if (uFrostBlur > 0.0 && dist < frostReach) {",
    "      float deep = frostDeep(dist);",
    "      vec3 frost = deep > 0.0 ? frostPicture() : vec3(0.0);",
    "      if (deep < 1.0) frost = mix(frostedRadial(local, dist, uFrostBlur * mix(1.0, uFrostEdge, pow(ratio, 1.3))), frost, deep);",
    "      if (pre) { outColor = vec4(frost, 1.0); return; }",
    "      glass = uFrostMix < 1.0 ? mix(bent(uCenter + local, radialBend(local, dist), uDisp * 0.35, sharpLod), frost, uFrostMix) : frost;",
    "    } else {",
    "      glass = bent(uCenter + local, radialBend(local, dist), uDisp * 0.35, sharpLod);",
    "    }",
    "    if (uSaturation != 1.0) glass = max(mix(vec3(dot(glass, vec3(0.2126, 0.7152, 0.0722))), glass, uSaturation), 0.0);",
    "  } else if (uTextured > 0.5) {",
    "    float bendEdge = edge;",
    "    vec2 bendDir = dir;",
    "    if (uBand > 0.0) {",
    "      float fd = field(local);",
    "      bendDir = normalize(vec2(field(local + vec2(e, 0.0)) - fd, field(local + vec2(0.0, e)) - fd) + 1e-6);",
    "      bendEdge = 1.0 - smoothstep(0.0, uBand, -fd);",
    "    }",
    "    vec2 magnified = local / (uMag * h + 1.0);",
    "    vec2 bend = -bendDir * refract * pow(bendEdge, bendCurve);",
    "    float split = uDisp * 0.35 * (1.0 - own);",
    "    float lod = max(mix(uBlurCenter, uBlurEdge, pow(bendEdge, 1.3)) + blurShift, 0.0);",
    "    vec2 at = uCenter + magnified;",
    "    if (frostBlur > 0.0 && dist < frostReach) {",
    "      float deep = frostDeep(dist);",
    "      vec3 frost = deep > 0.0 ? frostPicture() : vec3(0.0);",
    "      if (deep < 1.0) frost = mix(frosted(at + bend, frostBlur * mix(1.0, uFrostEdge, pow(bendEdge, 1.3))), frost, deep);",
    "      if (pre) { outColor = vec4(frost, 1.0); return; }",
    "      glass = uFrostMix < 1.0 ? mix(bent(at, bend, split, lod), frost, uFrostMix) : frost;",
    "    } else {",
    "      glass = bent(at, bend, split, lod);",
    "    }",
    "    float vivid = mix(uSaturation, uBlobLook.w, own);",
    "    if (vivid != 1.0) glass = max(mix(vec3(dot(glass, vec3(0.2126, 0.7152, 0.0722))), glass, vivid), 0.0);",
    "  } else {",
    "    glass = mix(uSurface, uColor, 1.0 - edge * uEdgeClear);",
    "  }",
    "  if (pre) { outColor = vec4(0.0); return; }",
    "  float top = ((1.0 - smoothstep(-0.05, 0.75, ny)) * (1.0 - nx * 0.12) * uTopRefl * 0.6 + uTopBase) * lit;",
    "  vec3 topDim = dim(1.0 - vec3(1.0, 1.0, 0.72) * top);",
    "  glass *= topDim;",
    "  vec3 seenThrough = glass;",
    "  glass = mix(glass, mix(uColor, uBlobLook.rgb, own), frostCover * step(0.5, uTextured));",
    "  float mirrorShare = 1.0;",
    "  if (uNearCount > 0.0) {",
    "    vec3 sumLook = glass;",
    "    float sumW = 1.0;",
    "    float sumMirrors = 1.0;",
    "    for (int i = 0; i < 4; i++) {",
    "      if (float(i) >= uNearCount) break;",
    "      bool clearNear = uNearLook[i].y > 0.5;",
    "      float t = clearNear == (uTextured > 0.5) ? nearT[i] : (clearNear ? 0.0 : min(1.0, 2.0 * nearT[i]));",
    "      float w = t / max(1.0 - t, 1e-4);",
    "      vec3 look = clearNear ? mix(seenThrough, uNearTint[i].rgb, uNearTint[i].a) : mix(uSurface, uNearTint[i].rgb, 1.0 - edge * uEdgeClear) * topDim;",
    "      sumLook += w * look;",
    "      sumW += w;",
    "      sumMirrors += w * uNearMirror[i].w;",
    "    }",
    "    glass = sumLook / sumW;",
    "    mirrorShare = sumMirrors / sumW;",
    "    for (int i = 0; i < 4; i++) {",
    "      if (float(i) >= uNearCount) break;",
    "      mirrorShare *= 1.0 - 4.0 * nearT[i] * (1.0 - nearT[i]);",
    "    }",
    "  }",
    "  float up = clamp(-dir.y, 0.0, 1.0);",
    "  float right = clamp(dir.x, 0.0, 1.0);",
    "  float left = clamp(-dir.x, 0.0, 1.0);",
    "  float down = clamp(dir.y, 0.0, 1.0);",
    "  float inner = uInner * lit;",
    "  float innerBand = smoothstep(bevel * -0.19, bevel * -0.024, dist);",
    "  glass *= dim(1.0 - innerBand * (up + left * 0.6 + right * 0.3 + down * 0.15) * inner * 2.2);",
    "  float deepBand = smoothstep(bevel * -0.73, bevel * -0.13, dist);",
    "  glass *= dim(1.0 - deepBand * left * inner * 2.0);",
    "  float hx = (dist + bevel * 0.45) / (bevel * 0.26);",
    "  float ring = exp(-hx * hx);",
    "  glass *= dim(1.0 - ring * (right * 0.9 + up * 0.5 + left * 0.4 + down * 0.3) * inner * 1.5);",
    "  float fresnel = pow(clamp(1.0 - normal.z, 0.0, 1.0), 6.0);",
    "  float rimW = max(uDevicePx * 1.1, scale) * uRimWidth;",
    "  float rimLine = 1.0 - smoothstep(0.0, rimW * 1.6, abs(dist + rimW * 1.8));",
    "  float fall = exp(-(ly / (30.0 * scale)) * (ly / (30.0 * scale)));",
    "  float studio = right * right * fall * 0.9 + down * down * 0.2 + left * left * 0.55;",
    "  float lightCos = dot(dir, lightDir);",
    "  float facing = clamp(lightCos, 0.0, 1.0);",
    "  float away = clamp(-lightCos, 0.0, 1.0);",
    "  float aimed = facing * facing * 0.9 + away * away * 0.55;",
    "  float lean = uLightMix * 0.4;",
    "  float rimDir = mix(studio, aimed, lean);",
    "  float front = mix(right, facing, lean);",
    "  float back = mix(left, away, lean);",
    "  float into = clamp(-dist / mirrorShape.x, 0.0, 1.0);",
    "  float look = mirrorShape.y * (1.0 - into);",
    "  vec2 rimAt = uCenter + local - dir * dist;",
    "  vec2 across = vec2(-dir.y, dir.x) * mirrorShape.z * 0.7;",
    "  bool mirrors = uMirror.x + uMirror.y > 0.0 && into < 1.0;",
    "  float inside = min(uHalf.x, uHalf.y);",
    "  vec3 seen = vec3(0.0);",
    "  vec3 under = mirrors ? vec3(0.0) : uSurface;",
    "  for (int i = 0; i < 3; i++) {",
    "    float ahead = look * (0.4 + 0.3 * float(i));",
    "    vec2 at = rimAt + dir * ahead;",
    "    seen += (around(at, mirrorShape.z) * 0.4 + around(at + across, mirrorShape.z) * 0.3 + around(at - across, mirrorShape.z) * 0.3) * uSeen[i];",
    "    if (mirrors) {",
    "      vec2 below = rimAt - dir * min(ahead, inside);",
    "      under += (around(below, mirrorShape.z) * 0.4 + around(below + across, mirrorShape.z) * 0.3 + around(below - across, mirrorShape.z) * 0.3) * uSeen[i];",
    "    }",
    "  }",
    "  vec3 lies = abs(under - uSurface);",
    "  under = mix(uSurface, under, smoothstep(uUnder.x, uUnder.y, max(max(lies.r, lies.g), lies.b)));",
    "  float seenMax = max(max(seen.r, seen.g), seen.b);",
    "  vec3 bounce = mix(vec3(1.0), seen / max(seenMax, 1e-3), smoothstep(0.08, 0.5, seenMax) * uBounce.y);",
    "  vec3 rimCol = mix(vec3(1.0), bounce, down * 0.6);",
    "  rimCol = mix(rimCol, bounce * uBounce.x, back * 0.85);",
    "  glass += rimCol * (rimLine * rimDir * uRim + fresnel * front * uFresnel * step(0.001, uRim)) * lit;",
    "  vec3 differs = (seen - under) * uSeen.w;",
    "  float much = max(max(abs(differs.r), abs(differs.g)), abs(differs.b));",
    "  vec3 hue = differs / max(much, 1e-4);",
    "  much = min(much, 1.0);",
    "  float band = pow(1.0 - into, uFall) * uMirror.y * smoothstep(0.0, rimW * 1.8, -dist);",
    "  float mirror = min(lit * max(rimLine * uMirror.x, band), 1.0) * much * mirrorShare;",
    "  glass *= 1.0 - max(-hue, 0.0) * mirror * uMirror.w;",
    "  glass += max(clamp(under + hue, 0.0, 1.0) - glass, 0.0) * mirror;",
    "  float glassL = max(dot(glass, vec3(0.2126, 0.7152, 0.0722)), 1e-4);",
    "  float glowHere = glowAt * mix(uGlowBlob, 1.0, lit);",
    "  if (uNearCount > 0.0) glowHere = glowHere * ownLight + glowNear;",
    "  glass *= pow(glassL, 1.0 / (1.0 + glowHere)) / glassL;",
    "  float white = uLight.w > 0.0 ? uLight.w * max(1.0 - length(local - uLight.xy) / max(uLight.z, 1e-3), 0.0) : 0.0;",
    "  if (uNearCount > 0.0) white = white * ownLight + lightNear;",
    "  if (white > 0.0) glass = mix(glass, vec3(1.0), min(white, 1.0));",
    "  glass += vec3(1.0, 0.92, 0.86) * smoothstep(0.72, 0.98, depth) * down * uCaustic * lit;",
    "  glass = mix(glass, lineColor, smoothstep(-lineWidth - aa, -lineWidth + aa, dist) * lineAlpha);",
    "  if (uOutlineWidth > 0.0) glass = mix(glass, uOutline.rgb, smoothstep(-uOutlineWidth - aa, -uOutlineWidth + aa, dist) * uOutline.a);",
    "  if (uBezelShine > 0.0) {",
    "    float toLight = abs(dir.x + dir.y);",
    "    float along = max(-dist, 0.0) / (1.22 * uCssPx * sqrt(max(1.0, toLight)));",
    "    if (along < 1.0) glass = mix(glass, vec3(1.0), uBezelShine * pow(min(1.0, toLight), 1.5) * (1.0 - pow(along, 1.5)));",
    "  }",
    "  glass = mix(glass, vec3(uBlobLine.w), smoothstep(-uBlobLine.x - aa, -uBlobLine.x + aa, dist) * uBlobLine.y * own);",
    "  vec4 col = mix(outsideCol, vec4(clamp(glass, 0.0, 1.0), 1.0), mask * cover);",
    "  vec4 fg = texture(uFront, gl_FragCoord.xy / uSize) * mask * cover * uFrost * step(0.5, uTextured);",
    "  outColor = fg + col * (1.0 - fg.a);",
    "}",
  ].join("\n");

  // Translucent optical shockwave crest shader (pure additive caustic ripple — zero opaque page obscuration)
  var GATHER_LEAN_FS = [
    "#version 300 es",
    "precision highp float;",
    "in vec2 vUV;",
    "out vec4 outColor;",
    "uniform vec2 uRes, uO;",
    "uniform float uReach, uScale, uFront, uWidth, uRing, uSplit, uDark;",
    "uniform vec4 uKeep;",
    "uniform float uKeepR;",
    "void main() {",
    "  vec2 px = vUV * uRes;",
    "  vec2 d = px - uO;",
    "  float dist = length(d);",
    "  float within = 1.0 - smoothstep(0.55 * uReach, uReach, dist);",
    "  float u = (dist - uFront) / max(uWidth, 1.0);",
    "  float crest = exp(-u * u);",
    "  float lead = exp(-pow((dist - (uFront + uSplit)) / max(uWidth * 0.72, 1.0), 2.0));",
    "  float trail = exp(-pow((dist - (uFront - uSplit)) / max(uWidth * 0.85, 1.0), 2.0));",
    "  float mask = within * uRing;",
    "  if (uKeep.z > 0.0) {",
    "    vec2 q = abs(px - uKeep.xy) - uKeep.zw + uKeepR;",
    "    mask *= smoothstep(-0.5, 1.5, length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - uKeepR);",
    "  }",
    "  float a = clamp((crest * 0.16 + lead * 0.07 + trail * 0.07) * mask, 0.0, 0.24);",
    "  if (a < 0.003) { outColor = vec4(0.0); return; }",
    "  vec3 cobalt = mix(vec3(0.11, 0.31, 0.61), vec3(0.43, 0.64, 0.95), uDark);",
    "  vec3 col = vec3(lead * 0.85 + crest * 0.9, crest * 0.92, trail * 0.95 + crest * 0.85);",
    "  col = mix(cobalt, col, 0.55);",
    "  outColor = vec4(col * a, a);",
    "}",
  ].join("\n");

  // Verbatim bilalgursen/liquid-glass glass-gather.ts radial page-lean + 16-tap spiral mipmap haze
  var HERO_LEAN_FS = [
    "#version 300 es",
    "precision highp float;",
    "in vec2 vUV;",
    "out vec4 outColor;",
    "uniform sampler2D uPage;",
    "uniform vec2 uRes, uO;",
    "uniform float uDpr, uSpan, uReach, uScale, uGather, uHaze, uAbove;",
    "uniform vec2 uLean;",
    "uniform vec4 uKeep;",
    "uniform float uKeepR;",
    "vec4 pageAt(vec2 p, float lod) {",
    "  return textureLod(uPage, clamp(p / uRes, vec2(0.001), vec2(0.999)), lod);",
    "}",
    "vec4 softPage(vec2 p, float r) {",
    "  if (r < 0.4) return pageAt(p, 0.0);",
    "  float lod = max(0.0, log2(r * uDpr / 5.0));",
    "  vec4 acc = pageAt(p, lod);",
    "  for (int i = 1; i < 16; i++) {",
    "    float fi = float(i);",
    "    float a = fi * 2.39996323;",
    "    acc += pageAt(p + vec2(cos(a), sin(a)) * sqrt(fi / 16.0) * r, lod);",
    "  }",
    "  return acc / 16.0;",
    "}",
    "void main() {",
    "  vec2 px = vUV * uRes;",
    "  if (px.y < uAbove) { outColor = vec4(0.0); return; }",
    "  vec2 d = px - uO;",
    "  float dist = length(d);",
    "  float within = 1.0 - smoothstep(0.62 * uReach, uReach, dist);",
    "  float near = exp(-dist / max(uLean.y * uSpan, 1.0));",
    "  vec2 move = d * uGather * uLean.x * near * within;",
    "  float hazeZone = exp(-dist / max(0.24 * uSpan, 1.0));",
    "  float blur = uHaze * 5.2 * uScale * hazeZone * smoothstep(42.0, 42.0 + 0.16 * uSpan, dist) * within;",
    "  float topEdge = smoothstep(uAbove, uAbove + 18.0, px.y);",
    "  move *= topEdge;",
    "  blur *= topEdge;",
    "  float shown = smoothstep(0.18, 1.15, length(move) + blur);",
    "  if (uKeep.z > 0.0) {",
    "    vec2 q = abs(px - uKeep.xy) - uKeep.zw + uKeepR;",
    "    shown *= smoothstep(-0.75, 0.75, length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - uKeepR);",
    "  }",
    "  if (shown <= 0.002) { outColor = vec4(0.0); return; }",
    "  vec4 col = softPage(px + move, blur);",
    "  outColor = vec4(col.rgb * shown, shown);",
    "}",
  ].join("\n");

  // Full-screen Radial Distortion Wave Sweep (ported from bilalgursen/liquid-glass glass-sweep.ts + Distortion Waves)
  // Renders refracted Hero ahead of the expanding ring, luminous prismatic wave + hairline + particles on the crest,
  // screen-edge rim glow, and clears cleanly to alpha=0 behind the front to reveal the live Obsidian Overview below!
  var HERO_SWEEP_FS = [
    "#version 300 es",
    "precision highp float;",
    "in vec2 vUV;",
    "out vec4 outColor;",
    "uniform sampler2D uPage;",
    "uniform vec2 uRes, uOrigin;",
    "uniform float uDpr, uTime, uFront, uBandW, uGather, uSpan, uScale;",
    "uniform float uAmp, uAberr, uSwell, uEdge, uEdgeAlpha, uWaveAlpha, uDots;",
    "#define PI 3.14159265359",
    "vec3 sweepPal(float t) {",
    "  vec3 a = vec3(0.3868, 0.4775, 0.9051);",
    "  vec3 b = vec3(0.3987, 0.2431, 0.0931);",
    "  vec3 c = vec3(0.5, 0.5, 0.5);",
    "  vec3 d = vec3(0.4333, 0.0268, 0.7671);",
    "  return clamp(a + b * cos(6.2831853 * (c * t + d)), 0.0, 1.0);",
    "}",
    "vec3 sampleHero(vec2 p, float lod) {",
    "  return textureLod(uPage, clamp(p / uRes, vec2(0.001), vec2(0.999)), lod).rgb;",
    "}",
    "void main() {",
    "  vec2 px = vUV * uRes;",
    "  vec2 raw = px - uOrigin;",
    "  float dist = length(raw);",
    "  vec2 dir = dist > 0.001 ? raw / dist : vec2(1.0, 0.0);",
    "  float angle = atan(raw.y, raw.x);",
    "  float wobble = 0.62 * sin(2.0 * angle + uTime * 1.15) + 0.38 * sin(3.0 * angle - uTime * 1.55 + 1.7);",
    "  float d = dist - uFront + uSwell * wobble;",
    "  float bw = max(uBandW, 24.0);",
    "  // Ahead of wavefront (d > 0) shows Hero; behind (d < 0) unveils live Overview",
    "  float heroMask = smoothstep(-bw * 0.22, bw * 0.28, d);",
    "  vec3 heroCol = vec3(0.0);",
    "  if (heroMask > 0.003) {",
    "    float near = exp(-dist / max(0.45 * uSpan, 1.0));",
    "    vec2 leanMove = raw * uGather * 0.16 * near;",
    "    float lensU = d / (bw * 0.85);",
    "    float lensBell = exp(-lensU * lensU);",
    "    vec2 lensPush = -dir * uAmp * lensBell;",
    "    vec2 sp = px + leanMove + lensPush;",
    "    float blurLod = clamp(lensBell * 2.6 + uGather * near * 1.35, 0.0, 3.8);",
    "    vec2 split = dir * uAberr * lensBell;",
    "    if (dot(split, split) > 0.1) {",
    "      heroCol = vec3(",
    "        sampleHero(sp + split, blurLod).r,",
    "        sampleHero(sp, blurLod).g,",
    "        sampleHero(sp - split, blurLod).b",
    "      );",
    "    } else {",
    "      heroCol = sampleHero(sp, blurLod);",
    "    }",
    "  }",
    "  // Prismatic wave crest + wake + pale front hairline",
    "  float crest = exp(-pow(d / (bw * 0.38), 2.0));",
    "  float behind = max(-d, 0.0);",
    "  float wake = step(d, 0.0) * exp(-behind / (bw * 1.15)) * (1.0 - smoothstep(bw * 1.3, bw * 2.6, behind));",
    "  float aheadHaze = step(0.0, d) * exp(-pow(d / (bw * 0.65), 2.0)) * 0.24;",
    "  float hair = exp(-pow(d / max(2.2 * uScale, 1.4), 2.0));",
    "  float turn = angle / (2.0 * PI);",
    "  float palT = 0.12 + 0.18 * (d / bw) + 0.14 * sin(turn * 2.0 * PI * 2.0 + uTime * 0.45) + 0.06 * sin(turn * 2.0 * PI * 5.0 - uTime * 0.3) + uTime * 0.05;",
    "  vec3 waveRgb = mix(sweepPal(palT), vec3(0.22, 0.48, 0.92), 0.35);",
    "  vec3 frontCol = mix(waveRgb, vec3(0.97, 0.985, 1.0), 0.78);",
    "  float waveA = clamp((crest * 0.56 + wake * 0.28 + aheadHaze) * uWaveAlpha, 0.0, 0.86);",
    "  vec3 glowRgb = waveRgb * waveA + frontCol * hair * 0.76 * uWaveAlpha;",
    "  float glowA = clamp(waveA + hair * 0.7 * uWaveAlpha, 0.0, 0.92);",
    "  // Twinkling micro-specks in the trailing wake",
    "  if (uDots > 0.01 && behind > 4.0 && behind < bw * 2.0) {",
    "    vec2 cell = floor(px / 18.0);",
    "    float h = fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5453);",
    "    vec2 spot = (cell + 0.22 + 0.56 * vec2(fract(h * 17.0), fract(h * 71.0))) * 18.0;",
    "    float speck = step(1.0 - uDots * 0.3, h) * (1.0 - smoothstep(0.6, 1.8, distance(px, spot)));",
    "    speck *= (0.45 + 0.55 * sin(uTime * 4.2 + h * 42.0)) * (1.0 - smoothstep(bw * 0.15, bw * 1.9, behind)) * uWaveAlpha;",
    "    glowRgb += vec3(0.94, 0.98, 1.0) * speck * 0.82;",
    "    glowA = clamp(glowA + speck * 0.75, 0.0, 1.0);",
    "  }",
    "  // Subtle screen-edge luminous rim glow (never stains light sections below)",
    "  if (uEdge > 0.5 && uEdgeAlpha > 0.004) {",
    "    float inset = min(min(px.x, uRes.x - px.x), min(px.y, uRes.y - px.y)) / uEdge;",
    "    float edgeMask = exp(-inset * inset * 1.85) * smoothstep(-bw * 0.08, bw * 0.35, behind) * uEdgeAlpha;",
    "    vec3 rimCol = mix(vec3(0.24, 0.52, 0.94), vec3(0.84, 0.92, 1.0), 0.35);",
    "    glowRgb += rimCol * edgeMask * 0.36;",
    "    glowA = clamp(glowA + edgeMask * 0.32, 0.0, 0.7);",
    "  }",
    "  // Premultiplied alpha composite: luminous wave over Hero mask",
    "  vec3 outRgb = glowRgb + heroCol * heroMask * (1.0 - glowA);",
    "  float outA = clamp(glowA + heroMask * (1.0 - glowA), 0.0, 1.0);",
    "  if (outA < 0.002) { outColor = vec4(0.0); return; }",
    "  outColor = vec4(clamp(outRgb, 0.0, 1.0), outA);",
    "}",
  ].join("\n");

  function compileShader(gl, type, src) {
    var s = gl.createShader(type);
    if (!s) return null;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      gl.deleteShader(s);
      return null;
    }
    return s;
  }

  function linkProgram(gl, vsSrc, fsSrc) {
    var vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
    var fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
    if (!vs || !fs) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      return null;
    }
    var prog = gl.createProgram();
    if (!prog) {
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      return null;
    }
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.deleteProgram(prog);
      return null;
    }
    return prog;
  }

  var sharedGL = null;
  var ctxHandlers = [];

  function initQuad(gl) {
    var buf = gl.createBuffer();
    if (!buf) return null;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW
    );
    return buf;
  }

  function makeDummyTex(gl) {
    var t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      1,
      1,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      new Uint8Array([0, 0, 0, 0])
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  function getSharedWebGL2() {
    if (sharedGL) return sharedGL.lost ? null : sharedGL;
    var offCanvas = document.createElement("canvas");
    offCanvas.width = 2;
    offCanvas.height = 2;
    var gl = null;
    try {
      gl = offCanvas.getContext("webgl2", {
        alpha: true,
        premultipliedAlpha: true,
        antialias: false,
      });
    } catch (_e) {
      gl = null;
    }
    if (!gl) return null;

    motionStats.webgl2Contexts = 1;
    var state = {
      canvas: offCanvas,
      gl: gl,
      quadBuf: initQuad(gl),
      dummyTex: makeDummyTex(gl),
      programs: {},
      uniforms: {},
      lost: false,
      ensureSize: function (w, h) {
        var cw = Math.max(2, Math.round(w));
        var ch = Math.max(2, Math.round(h));
        if (offCanvas.width < cw || offCanvas.height < ch) {
          offCanvas.width = Math.max(offCanvas.width, cw);
          offCanvas.height = Math.max(offCanvas.height, ch);
        }
      },
      getProgram: function (key, fsSrc, vsSrc) {
        if (state.lost || !state.gl) return null;
        if (state.programs[key]) return state.programs[key];
        var prog = linkProgram(state.gl, vsSrc || DEFAULT_QUAD_VS, fsSrc);
        if (!prog) return null;
        state.programs[key] = prog;
        return prog;
      },
      getUniformMap: function (key, prog) {
        if (state.uniforms[key]) return state.uniforms[key];
        var map = {};
        var count = state.gl.getProgramParameter(prog, state.gl.ACTIVE_UNIFORMS);
        for (var i = 0; i < count; i++) {
          var info = state.gl.getActiveUniform(prog, i);
          if (!info) continue;
          var base = info.name.replace(/\[0\]$/, "");
          map[info.name] = state.gl.getUniformLocation(prog, info.name);
          if (base !== info.name) {
            map[base] = state.gl.getUniformLocation(prog, base);
            for (var k = 0; k < info.size; k++) {
              map[base + "[" + k + "]"] = state.gl.getUniformLocation(prog, base + "[" + k + "]");
            }
          }
        }
        state.uniforms[key] = map;
        return map;
      },
      bindQuad: function (prog, attrName) {
        var loc = state.gl.getAttribLocation(prog, attrName || "a_pos");
        if (loc < 0) return;
        state.gl.bindBuffer(state.gl.ARRAY_BUFFER, state.quadBuf);
        state.gl.enableVertexAttribArray(loc);
        state.gl.vertexAttribPointer(loc, 2, state.gl.FLOAT, false, 0, 0);
      },
      uploadTexture: function (tex, srcCanvas, withMipmap, flipY) {
        var g = state.gl;
        g.bindTexture(g.TEXTURE_2D, tex);
        g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, flipY !== false);
        g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, srcCanvas);
        g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.LINEAR);
        g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE);
        g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
        if (withMipmap) {
          g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR);
          g.generateMipmap(g.TEXTURE_2D);
        } else {
          g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR);
        }
      },
      copyTo2D: function (destCtx, w, h) {
        destCtx.save();
        destCtx.setTransform(1, 0, 0, 1, 0, 0);
        destCtx.clearRect(0, 0, w, h);
        destCtx.drawImage(offCanvas, 0, offCanvas.height - h, w, h, 0, 0, w, h);
        destCtx.restore();
      },
      onContextEvent: function (handler) {
        ctxHandlers.push(handler);
      },
    };

    offCanvas.addEventListener("webglcontextlost", function (ev) {
      ev.preventDefault();
      state.lost = true;
      state.programs = {};
      state.uniforms = {};
      motionStats.webgl2Contexts = 0;
      for (var i = 0; i < ctxHandlers.length; i++) {
        if (ctxHandlers[i].onLost) ctxHandlers[i].onLost();
      }
    });

    offCanvas.addEventListener("webglcontextrestored", function () {
      state.lost = false;
      state.programs = {};
      state.uniforms = {};
      state.quadBuf = initQuad(gl);
      state.dummyTex = makeDummyTex(gl);
      motionStats.webgl2Contexts = 1;
      for (var i = 0; i < ctxHandlers.length; i++) {
        if (ctxHandlers[i].onRestored) ctxHandlers[i].onRestored();
      }
    });

    sharedGL = state;
    return state;
  }

  window.__THEODIC_GL__ = { getSharedWebGL2: getSharedWebGL2 };

  /* =========================================================================
     3. Color Resolution & Bilal Uniform Helper
     ========================================================================= */
  var colorProbeCtx = null;
  function parseColorRgb(cssColor, fallback) {
    if (!cssColor) return fallback || [0.95, 0.94, 0.92];
    if (!colorProbeCtx) {
      var c = document.createElement("canvas");
      c.width = 1;
      c.height = 1;
      colorProbeCtx = c.getContext("2d", { willReadFrequently: true });
    }
    if (!colorProbeCtx) return fallback || [0.95, 0.94, 0.92];
    colorProbeCtx.clearRect(0, 0, 1, 1);
    colorProbeCtx.fillStyle = "#000000";
    colorProbeCtx.fillStyle = cssColor;
    colorProbeCtx.fillRect(0, 0, 1, 1);
    var d = colorProbeCtx.getImageData(0, 0, 1, 1).data;
    return [d[0] / 255, d[1] / 255, d[2] / 255, d[3] / 255];
  }

  function setU(gl, u, name, fn) {
    var loc = u[name];
    if (loc !== null && loc !== undefined) fn(gl, loc);
  }

  /** Draws one Bilal glass surface onto the shared offscreen WebGL2 canvas and copies it to destCtx. */
  function renderBilalGlass(destCtx, wPx, hPx, opts) {
    var eng = getSharedWebGL2();
    if (!eng || eng.lost) return false;
    var prog = eng.getProgram("bilal_glass", BILAL_GLASS_FS, BILAL_VS);
    if (!prog) return false;
    var u = eng.getUniformMap("bilal_glass", prog);
    var gl = eng.gl;

    eng.ensureSize(wPx, hPx);
    gl.viewport(0, 0, wPx, hPx);
    gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(prog);
    eng.bindQuad(prog, "a");

    var unit = opts.unit || 1;
    var dpr = opts.dpr || 1;
    var r = opts.radius !== undefined ? opts.radius : Math.min(opts.hw, opts.hh);
    var corners = opts.corners || [r, r, r, r];
    var fCorners = opts.fieldCorners || corners;
    var surf = opts.surface || [0.95, 0.94, 0.92];
    var col = opts.color || [1, 1, 1];
    var borderCol = opts.borderColor || [1, 1, 1];
    var outlineCol = opts.outlineColor || [0, 0, 0, 0];

    gl.uniform2f(u.uSize, wPx, hPx);
    gl.uniform2f(u.uCenter, opts.cx, opts.cy);
    gl.uniform2f(u.uHalf, opts.hw, opts.hh);
    gl.uniform2f(u.uLightDir, opts.lightDirX || 0.72, opts.lightDirY || -0.68);
    gl.uniform1f(u.uUnit, unit);
    gl.uniform1f(u.uDevicePx, 1 / unit);
    gl.uniform1f(u.uCssPx, dpr / unit);
    gl.uniform1f(u.uRadius, r);
    gl.uniform1f(u.uFieldRadius, opts.fieldRadius || r);
    gl.uniform4f(u.uCorners, corners[0], corners[1], corners[2], corners[3]);
    gl.uniform4f(u.uFieldCorners, fCorners[0], fCorners[1], fCorners[2], fCorners[3]);
    gl.uniform1f(u.uBevel, opts.bevel !== undefined ? opts.bevel : Math.min(opts.hw, opts.hh) * 0.85);
    gl.uniform1f(u.uBodyX, opts.bodyX || 0);
    gl.uniform1f(u.uBand, opts.band || 0);

    var drop = opts.drop || [0, 0, 1];
    gl.uniform3f(u.uDrop, drop[0], drop[1], drop[2]);
    gl.uniform1f(u.uDropCount, 0);
    gl.uniform4f(u.uBlob, 0, 0, 0, 0);
    gl.uniform2f(u.uBlobShape, 0, 0);
    gl.uniform2f(u.uBlobNeck, 0, 0);
    gl.uniform2f(u.uBlobFade, 0, 0);
    gl.uniform4f(u.uBlobMat, 0, 0, 2, 0.35);
    gl.uniform4f(u.uBlobLine, 0, 0, 0, 1);
    gl.uniform4f(u.uBlobLook, 1, 1, 1, 1);

    gl.uniform1f(u.uRim, opts.rim !== undefined ? opts.rim : 0.65);
    gl.uniform1f(u.uCaustic, opts.caustic !== undefined ? opts.caustic : 0.28);
    gl.uniform1f(u.uInner, opts.inner !== undefined ? opts.inner : 0.28);
    gl.uniform1f(u.uTopRefl, opts.topRefl !== undefined ? opts.topRefl : 0.38);
    gl.uniform1f(u.uTopBase, opts.topBase !== undefined ? opts.topBase : 0.03);
    gl.uniform1f(u.uRimWidth, opts.rimWidth !== undefined ? opts.rimWidth : 1.0);
    gl.uniform1f(u.uFresnel, opts.fresnel !== undefined ? opts.fresnel : 0.45);
    gl.uniform1f(u.uShadow, opts.shadow !== undefined ? opts.shadow : 0.16);
    gl.uniform1f(u.uShadowSoft, opts.shadowSoft !== undefined ? opts.shadowSoft : 12);
    gl.uniform1f(u.uShadowOffset, opts.shadowOffset !== undefined ? opts.shadowOffset : 4);
    gl.uniform1f(u.uShadowFlush, opts.shadowFlush || 0);
    gl.uniform1f(u.uLightMix, opts.lightMix !== undefined ? opts.lightMix : 0.6);
    gl.uniform1f(u.uEdgeClear, opts.edgeClear !== undefined ? opts.edgeClear : 0.38);

    gl.uniform3f(u.uSurface, surf[0], surf[1], surf[2]);
    gl.uniform3f(u.uColor, col[0], col[1], col[2]);
    gl.uniform3f(u.uBorder, borderCol[0], borderCol[1], borderCol[2]);
    gl.uniform1f(u.uBorderWidth, opts.borderWidth || 0);
    gl.uniform1f(u.uBorderAlpha, opts.borderAlpha || 0);
    gl.uniform4f(u.uOutline, outlineCol[0], outlineCol[1], outlineCol[2], outlineCol[3] || 0);
    gl.uniform1f(u.uOutlineWidth, opts.outlineWidth || 0);

    gl.uniform1f(u.uTextured, opts.textured ? 1 : 0);
    gl.uniform1f(u.uRefract, opts.refract !== undefined ? opts.refract : 14);
    gl.uniform1f(u.uMag, opts.mag !== undefined ? opts.mag : 0.12);
    gl.uniform1f(u.uDisp, opts.disp !== undefined ? opts.disp : 0.45);
    gl.uniform1f(u.uBlurCenter, opts.blurCenter || 0);
    gl.uniform1f(u.uBlurEdge, opts.blurEdge !== undefined ? opts.blurEdge : 0.4);
    gl.uniform1f(u.uBlurShift, opts.blurShift || 0);
    gl.uniform1f(u.uFrost, opts.frost !== undefined ? opts.frost : 0);
    gl.uniform1f(u.uFrostBlur, opts.frostBlur || 0);
    gl.uniform1f(u.uFrostMix, opts.frostMix !== undefined ? opts.frostMix : 1);
    gl.uniform1f(u.uFrostEdge, opts.frostEdge !== undefined ? opts.frostEdge : 1);
    gl.uniform1f(u.uSaturation, opts.saturation !== undefined ? opts.saturation : 1.2);
    gl.uniform1f(u.uBendCurve, opts.bendCurve !== undefined ? opts.bendCurve : 2.2);
    gl.uniform1f(u.uEdgeBand, opts.edgeBand !== undefined ? opts.edgeBand : 0.35);

    var rad = opts.radial || [0, 0];
    gl.uniform2f(u.uRadial, rad[0], rad[1]);
    gl.uniform4f(u.uBezel, 0, 0, 1, 0);
    gl.uniform1f(u.uBezelShine, opts.bezelShine || 0);

    var glow = opts.glow || [0, 0, 1, 0];
    gl.uniform4f(u.uGlow, glow[0], glow[1], glow[2], glow[3]);
    gl.uniform2f(u.uGlowHalo, 0, 0);
    gl.uniform1f(u.uGlowBlob, 0);
    var pLight = opts.light || [0, 0, 1, 0];
    gl.uniform4f(u.uLight, pLight[0], pLight[1], pLight[2], pLight[3]);

    gl.uniform4f(u.uFrostPass, 0, 1, 0, 0);
    gl.uniform1f(u.uBackSkip, 0);

    var mirOn = Boolean(opts.aroundTex && opts.mirror);
    var mDepth = Math.min(opts.hw, opts.hh) * MIRROR.depth;
    var mReach = clamp(opts.hh * 2 * MIRROR.reach, MIRROR.reachMin, MIRROR.reachMax);
    var aBox = opts.aroundBox || [0, 0, wPx / unit, hPx / unit];
    gl.uniform4f(u.uAroundBox, aBox[0], aBox[1], Math.max(aBox[2], 1), Math.max(aBox[3], 1));
    gl.uniform1f(u.uAroundScale, opts.aroundScale || unit);
    gl.uniform1f(u.uReach, mReach);
    gl.uniform4f(
      u.uMirror,
      mirOn ? MIRROR.line : 0,
      mirOn ? MIRROR.band : 0,
      Math.max(mDepth, 1),
      MIRROR.dim
    );
    gl.uniform4f(u.uSeen, MIRROR.near, MIRROR.mid, MIRROR.far, MIRROR.gain);
    gl.uniform2f(u.uBounce, MIRROR.bounce, mirOn ? MIRROR.tint : 0);
    gl.uniform1f(u.uFall, MIRROR.fall);
    gl.uniform1f(u.uSoft, mReach * MIRROR.soft);
    gl.uniform2f(u.uUnder, MIRROR.under, MIRROR.underFull);

    var nears = opts.nears || [];
    var nCount = Math.min(nears.length, 4);
    gl.uniform1f(u.uNearCount, nCount);
    gl.uniform1f(u.uNearFade, COHESION.lightFade);
    for (var i = 0; i < nCount; i++) {
      var nb = nears[i];
      setU(gl, u, "uNear[" + i + "]", function (g, l) { g.uniform4f(l, nb.dx, nb.dy, nb.hw, nb.hh); });
      setU(gl, u, "uNearShape[" + i + "]", function (g, l) { g.uniform4f(l, nb.r, nb.r, nb.k, nb.bevel); });
      setU(gl, u, "uNearTint[" + i + "]", function (g, l) { g.uniform4f(l, nb.color[0], nb.color[1], nb.color[2], nb.tintAlpha); });
      setU(gl, u, "uNearLine[" + i + "]", function (g, l) { g.uniform4f(l, nb.border[0], nb.border[1], nb.border[2], nb.borderAlpha); });
      setU(gl, u, "uNearLook[" + i + "]", function (g, l) { g.uniform4f(l, nb.refract, nb.clear ? 1 : 0, nb.borderW, nb.lightAng); });
      setU(gl, u, "uNearShade[" + i + "]", function (g, l) { g.uniform4f(l, nb.shadow, nb.shadowSoft, nb.shadowOff, nb.scale); });
      setU(gl, u, "uNearMirror[" + i + "]", function (g, l) { g.uniform4f(l, nb.mDepth, nb.mReach, nb.mSoft, nb.clear ? 1 : 0); });
      setU(gl, u, "uNearGlow[" + i + "]", function (g, l) { g.uniform4f(l, nb.glow[0], nb.glow[1], nb.glow[2], nb.glow[3]); });
      setU(gl, u, "uNearLight[" + i + "]", function (g, l) { g.uniform4f(l, nb.light[0], nb.light[1], nb.light[2], nb.light[3]); });
      setU(gl, u, "uNearPair[" + i + "]", function (g, l) { g.uniform2f(l, nb.above ? 1 : 0, nb.join); });
    }

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, opts.backTex || eng.dummyTex);
    gl.uniform1i(u.uBack, 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, opts.frontTex || eng.dummyTex);
    gl.uniform1i(u.uFront, 1);

    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, eng.dummyTex);
    gl.uniform1i(u.uFrostPic, 2);

    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, opts.aroundTex || opts.backTex || eng.dummyTex);
    gl.uniform1i(u.uAround, 3);

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    eng.copyTo2D(destCtx, wPx, hPx);
    return true;
  }

  /* =========================================================================
     4. Real-DOM Snapshot Helpers (Tracks & Backdrops)
     ========================================================================= */
  function drawTrackTextSnapshot(backCtx, frontCtx, track, originLeft, originTop, inactiveColor, activeColor) {
    var items = track.querySelectorAll("a, button");
    for (var i = 0; i < items.length; i++) {
      var item = items[i];
      var st = getComputedStyle(item);
      if (st.display === "none" || st.visibility === "hidden") continue;

      // Draw pipeline step indicator dot if present
      var node = item.querySelector(".step__node");
      if (node) {
        var nr = node.getBoundingClientRect();
        if (nr.width > 1) {
          var nx = nr.left - originLeft + nr.width * 0.5;
          var ny = nr.top - originTop + nr.height * 0.5;
          backCtx.fillStyle = getComputedStyle(node).backgroundColor || inactiveColor;
          backCtx.beginPath();
          backCtx.arc(nx, ny, nr.width * 0.5, 0, TAU);
          backCtx.fill();
          frontCtx.fillStyle = "#1B4F9C";
          frontCtx.beginPath();
          frontCtx.arc(nx, ny, nr.width * 0.5, 0, TAU);
          frontCtx.fill();
        }
      }

      // Walk direct and nested text nodes for pixel-accurate glyph alignment
      var walker = document.createTreeWalker(item, NodeFilter.SHOW_TEXT);
      var tn;
      while ((tn = walker.nextNode())) {
        var raw = tn.textContent ? tn.textContent.trim() : "";
        if (!raw) continue;
        var parentEl = tn.parentElement || item;
        var pst = getComputedStyle(parentEl);
        var range = document.createRange();
        range.selectNodeContents(tn);
        var m = range.getBoundingClientRect();
        if (m.width < 1 || m.height < 1) continue;
        var text =
          pst.textTransform === "uppercase"
            ? raw.toUpperCase()
            : pst.textTransform === "lowercase"
              ? raw.toLowerCase()
              : raw;
        var fontStr = pst.fontStyle + " " + pst.fontWeight + " " + pst.fontSize + " " + pst.fontFamily;
        for (var pass = 0; pass < 2; pass++) {
          var c = pass === 0 ? backCtx : frontCtx;
          c.font = fontStr;
          if ("letterSpacing" in c) {
            c.letterSpacing = pst.letterSpacing === "normal" ? "0px" : pst.letterSpacing;
          }
          c.textAlign = "left";
          c.textBaseline = "middle";
          c.fillStyle = pass === 0 ? inactiveColor : activeColor;
          c.fillText(text, m.left - originLeft, m.top - originTop + m.height * 0.5 + 0.5);
        }
      }
    }
  }

  /** Paints a faithful backdrop behind an element (section background, gradient, or live canvas). */
  function paintBackdropBehind(canvas, hostEl, pad, dpr, themeHint, padYArg) {
    var padX = pad;
    var padY = padYArg !== undefined ? padYArg : pad;
    var rect = hostEl.getBoundingClientRect();
    var tw = Math.max(4, rect.width + padX * 2);
    var th = Math.max(4, rect.height + padY * 2);
    canvas.width = Math.max(2, Math.round(tw * dpr));
    canvas.height = Math.max(2, Math.round(th * dpr));
    var ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.save();
    ctx.scale(dpr, dpr);

    // 1. Base surface fill from nearest opaque ancestor
    var bgFill = themeHint === "dark" ? "#141413" : "#F5F1EB";
    var cur = hostEl.parentElement;
    while (cur && cur !== document.documentElement) {
      var st = getComputedStyle(cur);
      if (st.backgroundColor && st.backgroundColor !== "rgba(0, 0, 0, 0)" && st.backgroundColor !== "transparent") {
        bgFill = st.backgroundColor;
        break;
      }
      cur = cur.parentElement;
    }
    ctx.fillStyle = bgFill;
    ctx.fillRect(0, 0, tw, th);

    // 2. Smooth optical ambient luminance (zero artificial vertical striping)
    var grad = ctx.createLinearGradient(0, 0, tw, th);
    if (themeHint === "dark") {
      grad.addColorStop(0, "rgba(255, 255, 255, 0.05)");
      grad.addColorStop(0.5, "rgba(255, 255, 255, 0.015)");
      grad.addColorStop(1, "rgba(110, 163, 242, 0.06)");
    } else {
      grad.addColorStop(0, "rgba(250, 248, 245, 0.96)");
      grad.addColorStop(0.5, "rgba(245, 241, 235, 0.95)");
      grad.addColorStop(1, "rgba(238, 232, 224, 0.96)");
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, tw, th);

    // 3. Composite live sibling canvas (e.g. magnetic dot-matrix canvas behind .outcomes .metric)
    var sec = hostEl.closest("section");
    if (sec) {
      var bgCvs = sec.querySelector(":scope > canvas.band__field");
      if (bgCvs && bgCvs.width > 0 && bgCvs.height > 0) {
        var cr = bgCvs.getBoundingClientRect();
        if (cr.width > 0 && cr.height > 0) {
          var sx = ((rect.left - padX - cr.left) / cr.width) * bgCvs.width;
          var sy = ((rect.top - padY - cr.top) / cr.height) * bgCvs.height;
          var sw = (tw / cr.width) * bgCvs.width;
          var sh = (th / cr.height) * bgCvs.height;
          try {
            ctx.drawImage(bgCvs, sx, sy, sw, sh, 0, 0, tw, th);
          } catch (_e) {}
        }
      }
    }
    ctx.restore();
  }

  /* =========================================================================
     5. Real-DOM-Refracting GlassLens Tracks (Nav, Language Switcher, Pipeline)
     ========================================================================= */
  function attachGlassTrack(track, mode) {
    if (!track || track.getAttribute("data-bilal-track") === "true") return;
    track.setAttribute("data-bilal-track", "true");

    var navEl = track.closest("[data-nav]");
    function isDark() {
      if (mode === "pipeline") return false;
      return !navEl || navEl.getAttribute("data-nav-theme") !== "hero";
    }

    var canvas = document.createElement("canvas");
    canvas.className = mode === "pipeline" ? "pipeline__glass-canvas" : "glass-track-canvas";
    canvas.setAttribute("aria-hidden", "true");
    track.appendChild(canvas);

    var dispCtx = canvas.getContext("2d");
    var eng = dispCtx ? getSharedWebGL2() : null;
    var backCanvas = document.createElement("canvas");
    var glyphCanvas = document.createElement("canvas");
    var frontCanvas = document.createElement("canvas");
    var backTex = eng ? eng.gl.createTexture() : null;
    var glyphTex = eng ? eng.gl.createTexture() : null;
    var frontTex = eng ? eng.gl.createTexture() : null;
    var MARGIN = mode === "pipeline" ? 0 : 10;
    var HOLD_MS = 100;

    var pillFallback = null;
    function ensureFallback() {
      if (mode === "pipeline" && !pillFallback) {
        pillFallback = document.createElement("span");
        pillFallback.className = "pipeline__glass-pill";
        pillFallback.setAttribute("aria-hidden", "true");
        track.appendChild(pillFallback);
      }
      if (mode === "pipeline") track.setAttribute("data-glass-fallback", "true");
      track.removeAttribute("data-glass-ready");
      canvas.style.display = "none";
      if (pillFallback) pillFallback.style.display = "";
    }

    function updateReady() {
      if (!prefersReducedTransparency() && eng && !eng.lost && backTex && frontTex && dispCtx) {
        canvas.setAttribute("data-engine", "webgl2-pill");
        track.setAttribute("data-glass-ready", "true");
        track.removeAttribute("data-glass-fallback");
        canvas.style.display = "";
        if (pillFallback) pillFallback.style.display = "none";
      } else {
        ensureFallback();
      }
    }
    updateReady();

    var w = 120;
    var h = mode === "pipeline" ? 92 : 36;
    var dpr = 1;
    var hasActive = false;
    var hoverEl = null;
    var rafId = 0;
    var lastT = 0;
    var loopKey = "bilal_track_" + mode;

    // Springs for Bilal's traveling optical magnifying lens
    var spX = { x: 0, v: 0 };
    var spY = { x: 0, v: 0 };
    var spW = { x: 40, v: 0 };
    var spH = { x: 28, v: 0 };
    var spPress = { x: 0, v: 0 };
    var spClear = { x: 0, v: 0 }; // 0 = frosted resting highlight, 1 = crystal-clear magnifying lens
    var target = { x: 0, y: 0, w: 40, h: 28 };
    var pointerX = 0.72;
    var pointerY = -0.68;

    // Brief landing light (GLOW_BRIEF)
    var glowAmt = 0;
    var glowReach = 1;
    var glowHold = 0;
    var glowX = 0;
    var glowY = 0;

    // Hold-and-drag scrubbing state (for lang & pipeline tracks)
    var isHolding = false;
    var isDragging = false;
    var holdTimer = 0;
    var activePointerId = -1;
    var dragClientX = 0;
    var quietGlide = false;
    var glyphStale = false;
    var preCommitLeft = null;
    var resizeRaf = 0;
    var pendingInstant = true;
    var pendingQuiet = false;
    var dirtyLocaleRedraw = false;

    function inLocaleTransition() {
      return document.documentElement.hasAttribute("data-locale-transition");
    }

    function paintTrackBack() {
      if (!eng || eng.lost || !backTex || !w || !h) return null;
      var tw = w + MARGIN * 2;
      var th = h + MARGIN * 2;
      var pw = Math.max(2, Math.round(tw * dpr));
      var ph = Math.max(2, Math.round(th * dpr));
      backCanvas.width = pw;
      backCanvas.height = ph;
      var bctx = backCanvas.getContext("2d");
      if (!bctx) return null;

      bctx.save();
      bctx.scale(dpr, dpr);

      var dark = isDark();
      var grad = bctx.createLinearGradient(0, 0, tw, th);
      if (mode === "pipeline") {
        grad.addColorStop(0, "#F5F1EB");
        grad.addColorStop(0.5, "#FAF8F5");
        grad.addColorStop(1, "#EFEAE2");
      } else if (dark) {
        grad.addColorStop(0, "#141413");
        grad.addColorStop(0.5, "#1E2532");
        grad.addColorStop(1, "#141413");
      } else {
        grad.addColorStop(0, "#F3EDE5");
        grad.addColorStop(0.5, "#FFFFFF");
        grad.addColorStop(1, "#EFE8DF");
      }
      bctx.fillStyle = grad;
      bctx.fillRect(0, 0, tw, th);

      if (mode === "pipeline") {
        bctx.fillStyle = "rgba(27, 79, 156, 0.12)";
        for (var dx = 18; dx < tw - 12; dx += 26) {
          bctx.beginPath();
          bctx.arc(dx, 10, 1.1, 0, TAU);
          bctx.arc(dx, th - 10, 1.1, 0, TAU);
          bctx.fill();
        }
      }

      bctx.restore();
      eng.uploadTexture(backTex, backCanvas, true, true);
      return { tw: tw, th: th, pw: pw, ph: ph, dark: dark };
    }

    function paintTrackTextures() {
      var info = paintTrackBack();
      if (!info || !frontTex) return;
      glyphCanvas.width = info.pw;
      glyphCanvas.height = info.ph;
      frontCanvas.width = info.pw;
      frontCanvas.height = info.ph;
      var gctx = glyphCanvas.getContext("2d");
      var fctx = frontCanvas.getContext("2d");
      if (!gctx || !fctx) return;

      gctx.save();
      gctx.scale(dpr, dpr);
      fctx.save();
      fctx.scale(dpr, dpr);
      fctx.clearRect(0, 0, info.tw, info.th);

      // Copy clean track surface to glyphCanvas, then paint REAL DOM glyphs ONLY onto glyphCanvas/frontCanvas
      // (used strictly while the magnifying lens lifts above labels during slide/drag; zero ghosting at rest!)
      gctx.drawImage(backCanvas, 0, 0, info.tw, info.th);
      var tRect = track.getBoundingClientRect();
      var originL = tRect.left + track.clientLeft - MARGIN - track.scrollLeft;
      var originT = tRect.top + track.clientTop - MARGIN;
      var inactiveInk =
        mode === "pipeline"
          ? "#5E5951"
          : info.dark
            ? "rgba(247, 244, 238, 0.68)"
            : "#4A443D";
      var activeInk =
        mode === "pipeline" ? "#171717" : info.dark ? "#FFFFFF" : "#171717";
      drawTrackTextSnapshot(gctx, fctx, track, originL, originT, inactiveInk, activeInk);

      gctx.restore();
      fctx.restore();

      if (glyphTex) eng.uploadTexture(glyphTex, glyphCanvas, true, true);
      eng.uploadTexture(frontTex, frontCanvas, false, true);
      glyphStale = false;
    }

    function draw() {
      if (!dispCtx) return;
      if (prefersReducedTransparency() || !eng || eng.lost || !backTex || !frontTex) {
        if (mode === "pipeline" && pillFallback) {
          ensureFallback();
          pillFallback.style.transform = "translate3d(" + (spX.x - spW.x * 0.5).toFixed(1) + "px, 0, 0)";
          pillFallback.style.width = spW.x.toFixed(1) + "px";
        }
        return;
      }
      if (!hasActive || !canvas.width || !canvas.height) {
        dispCtx.clearRect(0, 0, canvas.width, canvas.height);
        return;
      }

      var dark = isDark();
      var travelClear = clamp(spClear.x, 0, 1);
      var localeHold = mode !== "lang" && (glyphStale || inLocaleTransition());
      var isTraveling = !localeHold && travelClear > 0.08;
      // Lift glass canvas OVER real DOM glyphs ONLY while actively sliding/dragging (zero double-vision at rest!)
      canvas.style.zIndex = isTraveling ? "5" : "1";

      var scaleSwell = 1 + spPress.x * (mode === "pipeline" ? 0.035 : 0.09);
      var liftH = 1 + travelClear * (mode === "pipeline" ? 0.035 : 0.14);
      var unit = dpr;
      var cx = spX.x + MARGIN;
      var cy = spY.x + MARGIN;
      var padX = mode === "pipeline" ? 5 : 0;
      var padY = mode === "pipeline" ? 6 : 0;
      var hw = Math.max(10, (spW.x * 0.5 - padX) * scaleSwell);
      var hh = Math.max(10, (spH.x * 0.5 - padY) * scaleSwell * liftH);
      var radius = mode === "pipeline" ? Math.min(12, hh) : Math.min(hh, 18);

      var frost =
        mode === "pipeline"
          ? lerp(0.84, 0.04, travelClear)
          : dark
            ? lerp(0.32, 0.04, travelClear)
            : lerp(0.76, 0.06, travelClear);

      var surf =
        mode === "pipeline"
          ? [0.96, 0.945, 0.92]
          : dark
            ? [0.08, 0.082, 0.086]
            : [0.94, 0.92, 0.89];
      var pillCol =
        mode === "pipeline"
          ? [1.0, 1.0, 1.0]
          : dark
            ? [0.17, 0.2, 0.26]
            : [1.0, 1.0, 1.0];

      var shAmt =
        mode === "lang" && !dark
          ? 0.0
          : mode === "pipeline"
            ? 0.08
            : dark
              ? 0.2
              : 0.07;

      var activeBackTex = isTraveling && glyphTex ? glyphTex : backTex;
      renderBilalGlass(dispCtx, canvas.width, canvas.height, {
        unit: unit,
        dpr: dpr,
        cx: cx,
        cy: cy,
        hw: hw,
        hh: hh,
        radius: radius,
        bevel: Math.min(hw, hh) * (mode === "pipeline" ? 0.55 : 0.85),
        textured: true,
        backTex: activeBackTex,
        frontTex: isTraveling ? frontTex : eng.dummyTex,
        aroundTex: activeBackTex,
        aroundBox: [0, 0, w + MARGIN * 2, h + MARGIN * 2],
        aroundScale: dpr,
        mirror: isTraveling,
        surface: surf,
        color: pillCol,
        frost: frost,
        frostBlur: lerp(mode === "pipeline" ? 2.0 : 1.5, 0, travelClear),
        frostMix: lerp(0.65, 0, travelClear),
        refract: lerp(mode === "pipeline" ? 4 : 8, 19, travelClear),
        mag: lerp(0.0, 0.22, travelClear),
        disp: lerp(0.08, 0.58, travelClear),
        rim: dark ? 0.78 : mode === "pipeline" ? 0.45 : 0.64,
        fresnel: dark ? 0.52 : mode === "pipeline" ? 0.24 : 0.38,
        caustic: dark ? 0.2 : mode === "pipeline" ? 0.12 : 0.24,
        inner: dark ? 0.28 : mode === "pipeline" ? 0.06 : 0.14,
        topRefl: dark ? 0.36 : mode === "pipeline" ? 0.1 : 0.18,
        topBase: dark ? 0.03 : 0.01,
        saturation: 1.24,
        borderColor: dark ? [0.68, 0.82, 1.0] : [0.11, 0.31, 0.61],
        borderWidth: mode === "pipeline" ? 0.8 : 0.75,
        borderAlpha: dark ? 0.28 : 0.16,
        shadow: shAmt,
        shadowSoft: mode === "pipeline" ? 10 : 8,
        shadowOffset: mode === "pipeline" ? 3 : 2,
        lightDirX: pointerX,
        lightDirY: pointerY,
        lightMix: 0.7,
        glow: [glowX, glowY, Math.max(24, hh * 2 * glowReach), glowAmt],
      });
    }

    function pickTargetEl() {
      if (mode === "lang") {
        return track.querySelector('button[aria-pressed="true"]') || track.querySelector("button");
      }
      if (mode === "pipeline") {
        return track.querySelector(".step.is-active") || track.querySelector(".step");
      }
      return hoverEl || track.querySelector('a[aria-current="true"]');
    }

    function measureEl(el) {
      var tRect = track.getBoundingClientRect();
      var eRect = el.getBoundingClientRect();
      if (tRect.width < 10 || eRect.width < 4) return null;
      var left = eRect.left - tRect.left - track.clientLeft + (mode === "pipeline" ? track.scrollLeft : 0);
      var top = eRect.top - tRect.top - track.clientTop;
      return {
        x: left + eRect.width * 0.5,
        y: top + eRect.height * 0.5,
        w: eRect.width,
        h: eRect.height,
      };
    }

    function triggerLandingGlow() {
      glowAmt = 0.9;
      glowReach = 1.25;
      glowHold = GLOW_BRIEF.hold;
      glowX = 0;
      glowY = 0;
    }

    function schedule() {
      if (!rafId) {
        lastT = 0;
        setLoopActive(loopKey, true);
        rafId = requestAnimationFrame(step);
      }
    }

    function sync(instant, quiet) {
      var el = pickTargetEl();
      if (!el) {
        hasActive = false;
        draw();
        return;
      }
      var box = measureEl(el);
      if (!box) return;
      var moved = hasActive && Math.abs(box.x - target.x) > 2;
      target = box;

      if (!hasActive || instant || prefersReducedMotion()) {
        hasActive = true;
        quietGlide = false;
        spX.x = box.x; spX.v = 0;
        spY.x = box.y; spY.v = 0;
        spW.x = box.w; spW.v = 0;
        spH.x = box.h; spH.v = 0;
        spPress.x = 0; spPress.v = 0;
        spClear.x = 0; spClear.v = 0;
        draw();
        return;
      }

      hasActive = true;
      if ((quiet || glyphStale) && mode !== "lang") {
        // Locale reflow or stale glyphTex glides smoothly frosted (never lifts lens over stale glyphs)
        quietGlide = true;
      } else if (!quiet) {
        quietGlide = false;
        if (moved) {
          // Lift into crystal-clear refracting droplet while traveling
          spClear.v += 10;
          triggerLandingGlow();
        }
      }
      schedule();
    }

    function step(now) {
      rafId = 0;
      var dt = lastT ? Math.min(0.033, (now - lastT) / 1000) : 0.016;
      lastT = now;

      var moveSpec = isDragging ? SPRINGS.drag : SPRINGS.slide;
      var wantX = isDragging ? dragClientX : target.x;
      var m1 = stepSpring(spX, wantX, moveSpec, dt);
      var m2 = stepSpring(spY, target.y, moveSpec, dt);
      var m3 = stepSpring(spW, target.w, SPRINGS.slide, dt);
      var m4 = stepSpring(spH, target.h, SPRINGS.slide, dt);
      var m5 = stepSpring(spPress, isHolding || isDragging ? 1 : 0, SPRINGS.press, dt);

      var speed = Math.abs(spX.v);
      var localeHold = mode !== "lang" && (glyphStale || inLocaleTransition());
      var wantClear = !localeHold && (isHolding || isDragging || (!quietGlide && speed > 32)) ? 1 : 0;
      var m6 = stepSpring(spClear, wantClear, SPRINGS.press, dt);

      var glowActive = false;
      if (glowAmt > 0.004) {
        glowActive = true;
        if (glowHold > 0) {
          glowHold = Math.max(0, glowHold - dt);
        } else {
          glowAmt *= Math.exp(-GLOW_BRIEF.fadeSpeed * dt);
          glowReach += (2.2 - glowReach) * (1 - Math.exp(-GLOW_BRIEF.spreadSpeed * dt));
        }
        if (glowAmt <= 0.004) glowAmt = 0;
      }

      draw();

      if (m1 || m2 || m3 || m4 || m5 || m6 || glowActive || isHolding || isDragging) {
        rafId = requestAnimationFrame(step);
      } else {
        quietGlide = false;
        setLoopActive(loopKey, false);
      }
    }

    function resize(instant, quiet) {
      var rect = track.getBoundingClientRect();
      if (rect.width < 10 || rect.height < 10) return;
      var isOnScreen = rect.bottom > -40 && rect.top < (window.innerHeight || 900) + 40;
      if (quiet && !isOnScreen) {
        dirtyLocaleRedraw = true;
        preCommitLeft = null;
        return;
      }
      dirtyLocaleRedraw = false;
      if (mode === "pipeline") {
        var steps = track.querySelectorAll(".step");
        var lastStep = steps.length ? steps[steps.length - 1] : null;
        var contentW = lastStep ? lastStep.offsetLeft + lastStep.offsetWidth + 8 : 0;
        w = Math.max(track.clientWidth, contentW);
        h = Math.max(10, track.clientHeight);
        canvas.style.width = w + "px";
        canvas.style.height = h + "px";
      } else {
        w = track.clientWidth || rect.width;
        h = track.clientHeight || rect.height;
      }
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      var nw = Math.round((w + MARGIN * 2) * dpr);
      var nh = Math.round((h + MARGIN * 2) * dpr);
      if (canvas.width !== nw) canvas.width = nw;
      if (canvas.height !== nh) canvas.height = nh;
      if (quiet && hasActive && preCommitLeft !== null && Math.abs(preCommitLeft - rect.left) > 0.5) {
        spX.x += preCommitLeft - rect.left;
      }
      if (quiet) preCommitLeft = null;
      if (!quiet) {
        paintTrackTextures();
      } else {
        // Keep backTex matched to new track dimensions without DOM reads or glyph baking
        paintTrackBack();
      }
      sync(instant !== false, Boolean(quiet));
      draw();
    }

    function scheduleResize(instant, quiet) {
      if (!instant) pendingInstant = false;
      if (quiet) pendingQuiet = true;
      if (resizeRaf) return;
      resizeRaf = requestAnimationFrame(function () {
        resizeRaf = 0;
        var inst = pendingInstant;
        var q = pendingQuiet;
        pendingInstant = true;
        pendingQuiet = false;
        resize(inst, q);
      });
    }

    // Cursor light direction & press-hold-drag scrubbing
    track.addEventListener("pointermove", function (e) {
      var r = track.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        var nx = ((e.clientX - r.left) / r.width) * 2 - 1;
        var ny = ((e.clientY - r.top) / r.height) * 2 - 1;
        var len = Math.hypot(nx, ny) || 1;
        pointerX = nx / len;
        pointerY = ny / len;
      }
      if ((isHolding || isDragging) && e.pointerId === activePointerId) {
        var localX = e.clientX - r.left - track.clientLeft + (mode === "pipeline" ? track.scrollLeft : 0);
        dragClientX = clamp(localX, target.w * 0.4, w - target.w * 0.4);
        isDragging = true;
        schedule();
      }
    });

    if (mode === "lang" || mode === "pipeline") {
      track.addEventListener("pointerdown", function (e) {
        if (e.button !== 0 || prefersReducedMotion()) return;
        activePointerId = e.pointerId;
        var r = track.getBoundingClientRect();
        dragClientX = e.clientX - r.left - track.clientLeft + (mode === "pipeline" ? track.scrollLeft : 0);
        clearTimeout(holdTimer);
        holdTimer = setTimeout(function () {
          isHolding = true;
          schedule();
        }, HOLD_MS);
      });

      function endDrag(e) {
        if (activePointerId !== -1 && e && e.pointerId !== activePointerId) return;
        clearTimeout(holdTimer);
        var wasDragging = isDragging;
        isHolding = false;
        isDragging = false;
        activePointerId = -1;
        if (wasDragging && e) {
          // Select item directly under pointer release
          var items = track.querySelectorAll(mode === "lang" ? "button" : ".step");
          var best = null;
          var bestDist = Infinity;
          for (var i = 0; i < items.length; i++) {
            var ir = items[i].getBoundingClientRect();
            var d = Math.abs(e.clientX - (ir.left + ir.width * 0.5));
            if (d < bestDist) {
              bestDist = d;
              best = items[i];
            }
          }
          if (best && best !== pickTargetEl()) {
            best.click();
          }
          triggerLandingGlow();
          schedule();
        } else if (hasActive) {
          schedule();
        }
      }
      window.addEventListener("pointerup", endDrag);
      window.addEventListener("pointercancel", endDrag);
    }

    if (mode === "nav") {
      var links = track.querySelectorAll("a");
      links.forEach(function (a) {
        a.addEventListener("pointerenter", function () { hoverEl = a; sync(false); });
        a.addEventListener("focus", function () { hoverEl = a; sync(false); });
      });
      track.addEventListener("pointerleave", function () { hoverEl = null; sync(false); });
      track.addEventListener("focusout", function (e) {
        if (!track.contains(e.relatedTarget)) { hoverEl = null; sync(false); }
      });

      if (typeof IntersectionObserver === "function") {
        var linkBySec = new Map();
        var observed = [];
        links.forEach(function (a) {
          var id = (a.getAttribute("href") || "").replace(/^#/, "");
          var sec = id ? document.getElementById(id) : null;
          if (sec) { linkBySec.set(sec, a); observed.push(sec); }
        });
        document.querySelectorAll("#top, #overview, #problem, .band, .outcomes, #contact").forEach(function (sec) {
          if (!linkBySec.has(sec)) observed.push(sec);
        });
        var spyIo = new IntersectionObserver(
          function (entries) {
            var best = null;
            for (var i = 0; i < entries.length; i++) {
              if (entries[i].isIntersecting) best = entries[i].target;
            }
            if (!best) return;
            var activeLink = linkBySec.get(best) || null;
            links.forEach(function (a) {
              if (a === activeLink) a.setAttribute("aria-current", "true");
              else a.removeAttribute("aria-current");
            });
            if (!hoverEl) sync(false);
          },
          { rootMargin: "-30% 0px -55% 0px", threshold: 0.01 }
        );
        observed.forEach(function (s) { spyIo.observe(s); });
      }
    } else if (mode === "lang") {
      new MutationObserver(function () { sync(false); }).observe(track, {
        subtree: true,
        attributes: true,
        attributeFilter: ["aria-pressed"],
      });
    } else if (mode === "pipeline") {
      new MutationObserver(function () { sync(false); }).observe(track, {
        subtree: true,
        attributes: true,
        attributeFilter: ["class", "aria-selected"],
      });
    }

    if (eng) {
      eng.onContextEvent({
        onLost: function () { updateReady(); draw(); },
        onRestored: function () {
          backTex = eng.gl.createTexture();
          glyphTex = eng.gl.createTexture();
          frontTex = eng.gl.createTexture();
          paintTrackTextures();
          updateReady();
          draw();
        },
      });
    }

    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function () { scheduleResize(true, false); });
    }
    window.addEventListener("theodic:localeprecommit", function () {
      if (mode === "lang") return;
      var r = track.getBoundingClientRect();
      preCommitLeft = r.width >= 10 ? r.left : null;
    });
    window.addEventListener("theodic:langchange", function () {
      if (mode === "lang") return;
      glyphStale = true;
      if (inLocaleTransition()) {
        if (resizeRaf) {
          cancelAnimationFrame(resizeRaf);
          resizeRaf = 0;
        }
        pendingInstant = true;
        pendingQuiet = false;
        resize(false, true);
      } else {
        scheduleResize(true, false);
      }
    });
    window.addEventListener("theodic:localesettle", function () {
      preCommitLeft = null;
      if (!eng || eng.lost || !backTex) return;
      if (dirtyLocaleRedraw) {
        dirtyLocaleRedraw = false;
        resize(true, false);
      } else {
        paintTrackTextures();
        sync(false, true);
        draw();
      }
    });
    window.addEventListener("theodic:navtheme", function () {
      if (!eng || eng.lost || !backTex) return;
      if (glyphStale) paintTrackBack();
      else paintTrackTextures();
      draw();
    });
    if (reducedTransMq && reducedTransMq.addEventListener) {
      reducedTransMq.addEventListener("change", function () { updateReady(); draw(); });
    }
    if (moreContrastMq && moreContrastMq.addEventListener) {
      moreContrastMq.addEventListener("change", function () { updateReady(); draw(); });
    }
    if (typeof ResizeObserver === "function") {
      new ResizeObserver(function () {
        if (inLocaleTransition()) scheduleResize(false, true);
        else scheduleResize(true, false);
      }).observe(track);
    }
    requestAnimationFrame(function () { resize(true, false); });
  }

  /* =========================================================================
     6. Upgraded #how #panel-4 Bilal Optical Lens ([data-webgl-lens])
     ========================================================================= */
  function attachBilalSpecimenLens(canvas, paintBackdropFn) {
    if (!canvas || canvas.getAttribute("data-bilal-lens") === "true") return null;
    canvas.setAttribute("data-bilal-lens", "true");

    var dispCtx = canvas.getContext("2d");
    if (!dispCtx) return null;
    var eng = getSharedWebGL2();
    var bgCanvas = document.createElement("canvas");
    var bgTex = eng ? eng.gl.createTexture() : null;

    var width = 320;
    var height = 212;
    var dpr = 1;
    var spX = { x: 0.56, v: 0 };
    var spY = { x: 0.55, v: 0 };
    var spHoverX = { x: 0, v: 0 };
    var spHoverY = { x: 0, v: 0 };
    var spPress = { x: 0, v: 0 };
    var targetX = 0.56;
    var targetY = 0.55;
    var isHover = false;
    var isDown = false;
    var glowAmt = 0;
    var glowReach = 1.4;
    var glowHold = 0;
    var lightAmt = 0;
    var isVisible = true;
    var rafId = 0;
    var lastT = 0;
    var cachedRect = null;

    function updateTag() {
      canvas.setAttribute(
        "data-engine",
        eng && !eng.lost && bgTex && !prefersReducedTransparency() ? "webgl2" : "canvas2d-fallback"
      );
    }
    updateTag();

    function drawFrame() {
      if (!width || !height || !canvas.width || !canvas.height) return;
      if (!eng || eng.lost || !bgTex || prefersReducedTransparency()) {
        dispCtx.save();
        dispCtx.setTransform(1, 0, 0, 1, 0, 0);
        dispCtx.clearRect(0, 0, canvas.width, canvas.height);
        if (bgCanvas.width) dispCtx.drawImage(bgCanvas, 0, 0, canvas.width, canvas.height);
        dispCtx.restore();
        return;
      }

      // First draw crisp specimen backdrop beneath
      dispCtx.save();
      dispCtx.setTransform(1, 0, 0, 1, 0, 0);
      dispCtx.clearRect(0, 0, canvas.width, canvas.height);
      dispCtx.drawImage(bgCanvas, 0, 0, canvas.width, canvas.height);
      dispCtx.restore();

      // Overlay Bilal's liquid glass droplet with velocity squash/stretch & out-of-phase hover wobble
      var speedX = clamp(Math.abs(spX.v) * 0.08, 0, 0.14);
      var speedY = clamp(Math.abs(spY.v) * 0.08, 0, 0.12);
      var stretchX = 1 + speedX - speedY * 0.45 + spHoverX.x * 0.045 + spPress.x * 0.08;
      var stretchY = 1 + speedY - speedX * 0.45 + spHoverY.x * 0.045 + spPress.x * 0.08;

      var hw = clamp(width * 0.23, 56, 94) * stretchX;
      var hh = clamp(height * 0.155, 25, 35) * stretchY;
      var cx = spX.x * width;
      var cy = spY.x * height;

      var overlay = document.createElement("canvas");
      overlay.width = canvas.width;
      overlay.height = canvas.height;
      var octx = overlay.getContext("2d");
      if (!octx) return;

      renderBilalGlass(octx, canvas.width, canvas.height, {
        unit: dpr,
        dpr: dpr,
        cx: cx,
        cy: cy,
        hw: hw,
        hh: hh,
        radius: hh,
        bevel: hh * 0.92,
        textured: true,
        backTex: bgTex,
        aroundTex: bgTex,
        aroundBox: [0, 0, width, height],
        aroundScale: dpr,
        mirror: true,
        surface: [0.98, 0.975, 0.96],
        color: [1, 1, 1],
        frost: 0.0,
        blurCenter: 0.0,
        blurEdge: 0.18,
        refract: 22,
        mag: 0.16,
        disp: 0.58,
        rim: 0.72,
        fresnel: 0.52,
        caustic: 0.3,
        inner: 0.15,
        topRefl: 0.2,
        topBase: 0.01,
        saturation: 1.25,
        shadow: 0.2,
        shadowSoft: 14,
        shadowOffset: 5,
        lightDirX: clamp((spX.x - 0.5) * 1.8, -1, 1),
        lightDirY: clamp((spY.x - 0.5) * 1.8 - 0.5, -1, 1),
        lightMix: 0.78,
        glow: [0, 0, hh * 2.2 * glowReach, glowAmt],
        light: [0, 0, clamp(hw * 2 * LIGHT.size, LIGHT.sizeMin, LIGHT.sizeMax), lightAmt * LIGHT.strength],
      });

      dispCtx.save();
      dispCtx.setTransform(1, 0, 0, 1, 0, 0);
      dispCtx.drawImage(overlay, 0, 0);
      dispCtx.restore();
    }

    function updateSize() {
      var rect = canvas.getBoundingClientRect();
      if (rect.width < 10 || rect.height < 10) return;
      cachedRect = rect;
      width = rect.width;
      height = rect.height;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      if (typeof paintBackdropFn === "function") {
        paintBackdropFn(bgCanvas, width, height, dpr);
      }
      if (eng && !eng.lost && bgTex) {
        eng.uploadTexture(bgTex, bgCanvas, true, true);
      }
      drawFrame();
    }

    function tick(now) {
      rafId = 0;
      if (!isVisible) return;
      var dt = lastT ? Math.min(0.033, (now - lastT) / 1000) : 0.016;
      lastT = now;

      if (prefersReducedMotion()) {
        spX.x = targetX; spX.v = 0;
        spY.x = targetY; spY.v = 0;
        spHoverX.x = 0; spHoverY.x = 0; spPress.x = 0;
        glowAmt = 0; lightAmt = 0;
        drawFrame();
        setLoopActive("lens", false);
        return;
      }

      var m1 = stepSpring(spX, targetX, isDown ? SPRINGS.drag : SPRINGS.slide, dt);
      var m2 = stepSpring(spY, targetY, isDown ? SPRINGS.drag : SPRINGS.slide, dt);
      var m3 = stepSpring(spHoverX, isHover ? 1 : 0, SPRINGS.hoverX, dt);
      var m4 = stepSpring(spHoverY, isHover ? 1 : 0, SPRINGS.hoverY, dt);
      var m5 = stepSpring(spPress, isDown ? 1 : 0, SPRINGS.press, dt);

      var lTarget = isDown ? 1 : 0;
      lightAmt += (lTarget - lightAmt) * (1 - Math.exp(-(isDown ? 18 : 6) * dt));
      if (Math.abs(lTarget - lightAmt) < 0.005) lightAmt = lTarget;

      if (glowAmt > 0.004) {
        if (glowHold > 0) glowHold = Math.max(0, glowHold - dt);
        else {
          glowAmt *= Math.exp(-GLOW.fadeSpeed * dt);
          glowReach += (GLOW.spread - glowReach) * (1 - Math.exp(-GLOW.spreadSpeed * dt));
        }
        if (glowAmt <= 0.004) glowAmt = 0;
      }

      drawFrame();

      if (m1 || m2 || m3 || m4 || m5 || glowAmt > 0 || lightAmt !== lTarget) {
        rafId = requestAnimationFrame(tick);
      } else {
        setLoopActive("lens", false);
      }
    }

    function schedule() {
      if (!rafId && isVisible) {
        lastT = 0;
        setLoopActive("lens", true);
        rafId = requestAnimationFrame(tick);
      }
    }

    function pointToTarget(e) {
      var r = cachedRect || canvas.getBoundingClientRect();
      if (!r.width || !r.height) return;
      targetX = clamp((e.clientX - r.left) / r.width, 0.16, 0.84);
      targetY = clamp((e.clientY - r.top) / r.height, 0.18, 0.82);
      schedule();
    }

    canvas.addEventListener("pointerenter", function () {
      cachedRect = canvas.getBoundingClientRect();
      isHover = true;
      schedule();
    });
    canvas.addEventListener("pointerleave", function () {
      isHover = false;
      isDown = false;
      schedule();
    });
    canvas.addEventListener("pointerdown", function (e) {
      isDown = true;
      glowAmt = 1.65;
      glowReach = 1.0;
      glowHold = GLOW.hold;
      cachedRect = canvas.getBoundingClientRect();
      if (canvas.setPointerCapture) {
        try { canvas.setPointerCapture(e.pointerId); } catch (_e) {}
      }
      pointToTarget(e);
    });
    canvas.addEventListener("pointermove", pointToTarget);
    canvas.addEventListener("pointerup", function () { isDown = false; schedule(); });
    canvas.addEventListener("pointercancel", function () { isDown = false; schedule(); });
    canvas.addEventListener("keydown", function (e) {
      var step = e.shiftKey ? 0.12 : 0.04;
      if (e.key === "ArrowLeft") { e.preventDefault(); targetX = clamp(targetX - step, 0.16, 0.84); schedule(); }
      else if (e.key === "ArrowRight") { e.preventDefault(); targetX = clamp(targetX + step, 0.16, 0.84); schedule(); }
      else if (e.key === "ArrowUp") { e.preventDefault(); targetY = clamp(targetY - step, 0.18, 0.82); schedule(); }
      else if (e.key === "ArrowDown") { e.preventDefault(); targetY = clamp(targetY + step, 0.18, 0.82); schedule(); }
    });

    if (eng) {
      eng.onContextEvent({
        onLost: function () { updateTag(); drawFrame(); },
        onRestored: function () {
          bgTex = eng.gl.createTexture();
          if (bgCanvas.width) eng.uploadTexture(bgTex, bgCanvas, true, true);
          updateTag();
          drawFrame();
        },
      });
    }
    var dirtyLang = false;
    if (typeof IntersectionObserver === "function") {
      new IntersectionObserver(function (entries) {
        isVisible = Boolean(entries[0] && entries[0].isIntersecting);
        if (!isVisible && rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
          setLoopActive("lens", false);
        } else if (isVisible && dirtyLang) {
          dirtyLang = false;
          updateSize();
        }
      }, { rootMargin: "120px" }).observe(canvas);
    }
    if (typeof ResizeObserver === "function") {
      new ResizeObserver(updateSize).observe(canvas);
    }
    window.addEventListener("theodic:langchange", function () {
      if (!isVisible) {
        dirtyLang = true;
        return;
      }
      dirtyLang = false;
      updateSize();
    });
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(updateSize);
    }
    updateSize();
    return { redraw: updateSize };
  }

  /* =========================================================================
     7. GlassButton (PULL stretch, out-of-phase hover wobble, GLOW/LIGHT, COHESION)
        + Signature Single GlassActionButton (Metaball Droplet Merge on #contact)
     ========================================================================= */
  var cohesionGroups = [];

  function attachGlassButton(el, config) {
    if (!el || el.getAttribute("data-lg-btn") === "true") return null;
    var eng = getSharedWebGL2();
    if (!eng || eng.lost) return null;

    el.setAttribute("data-lg-btn", "true");
    el.classList.add("lg-btn");

    // Preserve text inside a dedicated .lg-btn__label when data-i18n sits on the button itself
    // so main.js applyLanguage() updates text without wiping our WebGL2 <canvas>!
    if (el.hasAttribute("data-i18n") && !el.querySelector(":scope > .lg-btn__label")) {
      var labelWrap = document.createElement("span");
      labelWrap.className = "lg-btn__label";
      while (el.firstChild) {
        labelWrap.appendChild(el.firstChild);
      }
      el.appendChild(labelWrap);
    }

    var material = config.material || "clear";
    var allowPull = config.pull !== false;
    var isAction = Boolean(config.actionDroplet);
    var darkSurface = Boolean(config.darkSurface);
    var pad = 16;

    var canvas = document.createElement("canvas");
    canvas.className = "lg-btn-canvas";
    canvas.setAttribute("aria-hidden", "true");
    el.insertBefore(canvas, el.firstChild);

    var dispCtx = canvas.getContext("2d");
    var bgCanvas = document.createElement("canvas");
    var backTex = material === "clear" ? eng.gl.createTexture() : null;

    var w = 120;
    var h = 44;
    var canvasW = 120;
    var padX = pad;
    var hasSized = false;
    var dpr = 1;
    var spHoverX = { x: 0, v: 0 };
    var spHoverY = { x: 0, v: 0 };
    var spPress = { x: 0, v: 0 };
    var spPullX = { x: 0, v: 0 };
    var spPullY = { x: 0, v: 0 };
    var spDrop = { x: isAction ? 1 : 0, v: 0 }; // 1 = droplet apart, 0 = merged into body
    var spPulse = { x: 0, v: 0 };
    var spBodyW = { x: 0, v: 0 };
    var spBodyDX = { x: 0, v: 0 };
    var preCX = null;
    var preOffsetTop = null;
    var resizeRaf = 0;
    var dirtyLocaleRedraw = false;

    var isHover = false;
    var isDown = false;
    var pullTargetX = 0;
    var pullTargetY = 0;
    var downClientX = 0;
    var downClientY = 0;
    var lightX = 0;
    var lightY = 0;
    var lightAmt = 0;
    var glowAmt = 0;
    var glowReach = 1.1;
    var glowHold = 0;
    var dirX = 0.7;
    var dirY = -0.7;
    var fillRgb = [0.09, 0.09, 0.09];
    var surfRgb = darkSurface ? [0.08, 0.082, 0.086] : [0.95, 0.935, 0.91];
    var rafId = 0;
    var lastT = 0;
    var loopKey = "lg_btn_" + (config.id || Math.random().toString(36).slice(2, 7));

    var inst = {
      el: el,
      material: material,
      getRect: function () {
        var r = el.getBoundingClientRect();
        if (Math.abs(spBodyDX.x) < 0.05) return r;
        return {
          left: r.left + spBodyDX.x,
          right: r.right + spBodyDX.x,
          top: r.top,
          bottom: r.bottom,
          width: r.width,
          height: r.height,
        };
      },
      getVisualWidth: function () { return spBodyW.x > 10 ? spBodyW.x : el.getBoundingClientRect().width; },
      getColor: function () { return fillRgb; },
      getGlow: function () { return [lightX, lightY, Math.max(24, h * glowReach), glowAmt]; },
      getLight: function () { return [lightX, lightY, clamp(Math.max(w, h) * LIGHT.size, LIGHT.sizeMin, LIGHT.sizeMax), lightAmt * (darkSurface ? LIGHT.strengthDark : LIGHT.strength)]; },
      wake: function () { schedule(); },
    };

    if (config.group) {
      config.group.push(inst);
    }

    function readColors() {
      if (config.navThemeAware) {
        var navEl = el.closest("[data-nav]");
        var heroLight = Boolean(navEl && navEl.getAttribute("data-nav-theme") === "hero");
        // Hero stone header: dark obsidian CTA with light ink; Dark obsidian header: warm alabaster CTA with carbon ink
        fillRgb = heroLight ? [0.09, 0.09, 0.09] : [0.968, 0.957, 0.933];
        surfRgb = heroLight ? [0.94, 0.92, 0.89] : [0.08, 0.082, 0.086];
        return;
      }
      if (config.tone === "obsidian") {
        fillRgb = [0.09, 0.09, 0.09];
        surfRgb = [0.95, 0.935, 0.91];
        return;
      }
      if (config.tone === "alabaster") {
        fillRgb = [0.968, 0.957, 0.933];
        surfRgb = [0.08, 0.082, 0.086];
        return;
      }
      if (config.tone === "stone-pill") {
        fillRgb = [0.922, 0.908, 0.886];
        surfRgb = [0.978, 0.972, 0.962];
        return;
      }
      if (material === "clear") {
        fillRgb = darkSurface ? [0.112, 0.118, 0.136] : [0.995, 0.99, 0.98];
        surfRgb = darkSurface ? [0.075, 0.076, 0.08] : [0.94, 0.925, 0.9];
        return;
      }
      fillRgb = darkSurface ? [0.968, 0.957, 0.933] : [0.09, 0.09, 0.09];
    }

    function updateReady() {
      if (!prefersReducedTransparency() && eng && !eng.lost && dispCtx) {
        readColors();
        el.setAttribute("data-lg-ready", "true");
        canvas.style.display = "";
      } else {
        el.removeAttribute("data-lg-ready");
        canvas.style.display = "none";
      }
    }

    function paintBack() {
      if (material !== "clear" || !backTex || !eng || eng.lost) return;
      paintBackdropBehind(bgCanvas, el, padX, dpr, darkSurface ? "dark" : "light", pad);
      eng.uploadTexture(backTex, bgCanvas, true, true);
    }

    function collectNears() {
      if (!config.group || config.group.length < 2) return [];
      var mine = inst.getRect();
      var myW = spBodyW.x > 10 ? spBodyW.x : mine.width;
      var nears = [];
      for (var i = 0; i < config.group.length; i++) {
        var other = config.group[i];
        if (other === inst) continue;
        var oRect = other.getRect();
        var oW = other.getVisualWidth ? other.getVisualWidth() : oRect.width;
        var dx = (oRect.left + oRect.width * 0.5) - (mine.left + mine.width * 0.5);
        var dy = (oRect.top + oRect.height * 0.5) - (mine.top + mine.height * 0.5);
        var gapX = Math.abs(dx) - (myW + oW) * 0.5;
        var gapY = Math.abs(dy) - (mine.height + oRect.height) * 0.5;
        var gap = Math.max(gapX, gapY);
        var reach = clamp(Math.min(mine.height, oRect.height) * COHESION.reach, COHESION.reachMin, COHESION.reachMax) * 2.5;
        if (gap < reach) {
          var k = clamp((1 - gap / reach) * 14, 1.5, 14);
          var join = clamp(1 - gap / (reach * 0.5), 0, 1) * COHESION.light;
          var ohw = oW * 0.5;
          var ohh = oRect.height * 0.5;
          var oRad = Math.min(ohh, parseFloat(getComputedStyle(other.el).borderTopLeftRadius) || ohh);
          nears.push({
            dx: dx,
            dy: dy,
            hw: ohw,
            hh: ohh,
            r: oRad,
            k: k,
            bevel: ohh * 0.58,
            color: other.getColor(),
            tintAlpha: other.material === "clear" ? (darkSurface ? 0.16 : 0.45) : 1.0,
            border: darkSurface ? [1, 1, 1] : [0.09, 0.09, 0.09],
            borderAlpha: darkSurface ? 0.25 : 0.16,
            refract: 14,
            clear: other.material === "clear",
            borderW: 0.75,
            lightAng: -0.78,
            shadow: 0.16,
            shadowSoft: 10,
            shadowOff: 3,
            scale: 1,
            mDepth: ohh * MIRROR.depth,
            mReach: 36,
            mSoft: 36,
            glow: other.getGlow(),
            light: other.getLight(),
            above: false,
            join: join,
          });
        }
      }
      return nears;
    }

    function draw() {
      if (!dispCtx || !eng || eng.lost || prefersReducedTransparency() || !canvas.width || !canvas.height) return;

      var sx = 1 + spHoverX.x * 0.025 + spPress.x * 0.045 + spPulse.x * 0.06;
      var sy = 1 + spHoverY.x * 0.025 + spPress.x * 0.045 + spPulse.x * 0.06;

      // Apply gel PULL translation & directional stretch to host element
      if (allowPull && !prefersReducedMotion()) {
        var px = spPullX.x;
        var py = spPullY.x;
        var longSide = Math.max(w, h);
        var maxStr = longSide <= PULL.smallUntil ? PULL.smallStretchMax : PULL.stretchMax;
        var strX = clamp((Math.abs(px) * PULL.stretch) / Math.max(w, 24) + Math.abs(spPullX.v) * PULL.stretchPerSpeed, 0, maxStr);
        var strY = clamp((Math.abs(py) * PULL.stretch) / Math.max(h, 24) + Math.abs(spPullY.v) * PULL.stretchPerSpeed, 0, maxStr);
        var fSx = (1 + strX) / Math.sqrt(1 + strY) * (1 + spPulse.x * 0.035);
        var fSy = (1 + strY) / Math.sqrt(1 + strX) * (1 + spPulse.x * 0.035);
        if (Math.abs(px) > 0.05 || Math.abs(py) > 0.05 || Math.abs(fSx - 1) > 0.002 || Math.abs(fSy - 1) > 0.002) {
          el.style.translate = px.toFixed(2) + "px " + py.toFixed(2) + "px";
          el.style.scale = fSx.toFixed(4) + " " + fSy.toFixed(4);
        } else {
          el.style.translate = "";
          el.style.scale = "";
        }
      }

      var dropApart = isAction ? clamp(spDrop.x, 0, 1) : 0;
      var orbEl = isAction ? el.querySelector(".lg-action-orb") : null;
      var orbW = isAction ? (orbEl && orbEl.offsetWidth > 16 ? orbEl.offsetWidth : Math.min(h, 40)) : 0;
      var dropGap = 8;
      var dropRadius = orbW * 0.5;
      var curW = spBodyW.x > 10 ? spBodyW.x : w;
      var bodyW = isAction ? Math.max(80, curW - (orbW + dropGap) * dropApart) : curW;
      var hw = (bodyW * 0.5) * sx;
      var hh = (h * 0.5) * sy;
      var cx = padX + w * 0.5 + spBodyDX.x;
      var cy = pad + h * 0.5;
      var bodyOffsetX = isAction ? -((orbW + dropGap) * 0.5) * dropApart : 0;
      var dropCenterX = isAction
        ? (orbEl ? orbEl.offsetLeft + orbW * 0.5 - w * 0.5 - spBodyDX.x : curW * 0.5 - orbW * 0.5 - 4)
        : 0;
      var dropBridge = isAction ? lerp(2.0, 12.0, Math.sin(dropApart * Math.PI)) : 0;

      if (orbEl) {
        orbEl.style.transform = "translate3d(" + ((1 - dropApart) * -4).toFixed(2) + "px, 0, 0)";
      }

      var radius = isAction ? hh : Math.min(hh, parseFloat(getComputedStyle(el).borderTopLeftRadius) || hh);
      var isDarkFill = fillRgb[0] * 0.299 + fillRgb[1] * 0.587 + fillRgb[2] * 0.114 < 0.35;
      var isClear = material === "clear";
      var isStonePill = config.tone === "stone-pill";

      renderBilalGlass(dispCtx, canvas.width, canvas.height, {
        unit: dpr,
        dpr: dpr,
        cx: cx,
        cy: cy,
        hw: hw,
        hh: hh,
        bodyX: bodyOffsetX,
        radius: radius,
        bevel: Math.min(hw, hh) * 0.34,
        drop: isAction ? [dropCenterX, dropRadius * (0.96 + dropApart * 0.04), dropBridge] : [0, 0, 1],
        textured: isClear,
        backTex: backTex,
        aroundTex: backTex,
        aroundBox: [0, 0, w + padX * 2, h + pad * 2],
        aroundScale: dpr,
        mirror: isClear,
        surface: surfRgb,
        color: fillRgb,
        frost: isClear ? (darkSurface ? 0.22 : 0.65) : 0,
        frostBlur: isClear ? 2.2 : 0,
        frostMix: isClear ? (darkSurface ? 0.32 : 0.6) : 0,
        refract: isClear ? 10 : 7,
        mag: isClear ? 0.06 : 0.025,
        disp: isClear ? 0.24 : 0.14,
        rim: isDarkFill ? 0.42 : isStonePill ? 0.36 : isClear ? (darkSurface ? 0.48 : 0.42) : 0.34,
        fresnel: isDarkFill ? 0.28 : isStonePill ? 0.2 : isClear ? (darkSurface ? 0.32 : 0.24) : 0.2,
        caustic: isDarkFill ? 0.12 : 0.1,
        inner: isDarkFill ? 0.09 : isStonePill ? 0.05 : isClear ? (darkSurface ? 0.08 : 0.05) : 0.05,
        topRefl: isDarkFill ? 0.18 : isStonePill ? 0.16 : isClear ? (darkSurface ? 0.18 : 0.1) : 0.12,
        topBase: isDarkFill ? 0.015 : 0.008,
        edgeClear: isClear ? 0.22 : 0.08,
        saturation: 1.25,
        borderColor: isDarkFill || darkSurface ? [1, 1, 1] : [0.09, 0.09, 0.09],
        borderWidth: isClear ? 0.85 : isStonePill ? 0.75 : 0.65,
        borderAlpha: isClear ? (darkSurface ? 0.22 : 0.16) : isDarkFill ? 0.16 : isStonePill ? 0.12 : 0.1,
        shadow: darkSurface ? 0.16 : isStonePill ? 0.08 : 0.1,
        shadowSoft: 9,
        shadowOffset: 3.0,
        lightDirX: dirX,
        lightDirY: dirY,
        lightMix: 0.72,
        glow: [lightX, lightY, Math.max(24, h * glowReach), glowAmt],
        light: [lightX, lightY, clamp(Math.max(w, h) * LIGHT.size, LIGHT.sizeMin, LIGHT.sizeMax), lightAmt * (darkSurface || isDarkFill ? LIGHT.strengthDark : LIGHT.strength)],
        nears: collectNears(),
      });
    }

    function tick(now) {
      rafId = 0;
      var dt = lastT ? Math.min(0.05, (now - lastT) / 1000) : 0.016;
      lastT = now;

      var m1 = stepSpring(spHoverX, isHover ? 1 : 0, SPRINGS.hoverX, dt);
      var m2 = stepSpring(spHoverY, isHover ? 1 : 0, SPRINGS.hoverY, dt);
      var m3 = stepSpring(spPress, isDown ? 1 : 0, SPRINGS.press, dt);
      var m4 = stepSpring(spPullX, pullTargetX, isDown ? SPRINGS.drag : SPRINGS.press, dt);
      var m5 = stepSpring(spPullY, pullTargetY, isDown ? SPRINGS.drag : SPRINGS.press, dt);
      var dropTarget = isAction ? (el.getAttribute("data-action-state") === "merged" ? 0 : 1) : 0;
      var m6 = isAction
        ? stepSpring(spDrop, dropTarget, dropTarget === 0 ? SPRINGS.dropletIn : SPRINGS.dropletOut, dt)
        : false;
      var m7 = stepSpring(spPulse, 0, SPRINGS.press, dt);
      var m8 = hasSized ? stepSpring(spBodyW, w, SPRINGS.slide, dt) : false;
      var m9 = hasSized ? stepSpring(spBodyDX, 0, SPRINGS.slide, dt) : false;

      var lTarget = isDown ? 1 : 0;
      lightAmt += (lTarget - lightAmt) * (1 - Math.exp(-(isDown ? 20 : 6) * dt));
      if (Math.abs(lTarget - lightAmt) < 0.005) lightAmt = lTarget;

      if (glowAmt > 0.004) {
        if (glowHold > 0) glowHold = Math.max(0, glowHold - dt);
        else {
          glowAmt *= Math.exp(-GLOW.fadeSpeed * dt);
          glowReach += (GLOW.spread - glowReach) * (1 - Math.exp(-GLOW.spreadSpeed * dt));
        }
        if (glowAmt <= 0.004) glowAmt = 0;
      }

      draw();

      // Wake cohesion siblings while pulling or morphing width/position so bridges update symmetrically
      if (config.group && (Math.abs(spPullX.x) > 0.2 || Math.abs(spPullY.x) > 0.2 || glowAmt > 0.05 || m8 || m9)) {
        for (var i = 0; i < config.group.length; i++) {
          if (config.group[i] !== inst) config.group[i].wake();
        }
      }

      if (m1 || m2 || m3 || m4 || m5 || m6 || m7 || m8 || m9 || glowAmt > 0 || lightAmt !== lTarget) {
        rafId = requestAnimationFrame(tick);
      } else {
        setLoopActive(loopKey, false);
        if (Math.abs(canvasW - w) > 0.5) {
          canvasW = w;
          padX = pad;
          var tw = Math.round((w + pad * 2) * dpr);
          var th = Math.round((h + pad * 2) * dpr);
          if (canvas.width !== tw) canvas.width = tw;
          if (canvas.height !== th) canvas.height = th;
          canvas.style.left = "-" + pad + "px";
          canvas.style.right = "-" + pad + "px";
          canvas.style.width = "calc(100% + " + pad * 2 + "px)";
          paintBack();
          draw();
        }
      }
    }

    function schedule() {
      if (!rafId && !prefersReducedMotion()) {
        lastT = 0;
        setLoopActive(loopKey, true);
        rafId = requestAnimationFrame(tick);
      } else if (prefersReducedMotion()) {
        draw();
      }
    }

    function resize() {
      var rect = el.getBoundingClientRect();
      if (rect.width < 12 || rect.height < 12) return;
      var inLocale = document.documentElement.hasAttribute("data-locale-transition");
      var isOnScreen = rect.bottom > -40 && rect.top < (window.innerHeight || 900) + 40;
      if (inLocale && !isOnScreen) {
        dirtyLocaleRedraw = true;
        preCX = null;
        preOffsetTop = null;
        spBodyDX.x = 0;
        spBodyDX.v = 0;
        return;
      }
      var newCX = rect.left + rect.width * 0.5;
      var curRowTop = el.parentElement ? rect.top - el.parentElement.getBoundingClientRect().top : el.offsetTop;
      var wrappedRow = preOffsetTop !== null && Math.abs(curRowTop - preOffsetTop) > 1;
      var dxShift = !wrappedRow && preCX !== null ? preCX - newCX : 0;
      if (
        inLocale &&
        hasSized &&
        Math.abs(rect.width - w) < 0.5 &&
        Math.abs(rect.height - h) < 0.5 &&
        Math.abs(dxShift) < 0.5
      ) {
        preCX = null;
        preOffsetTop = null;
        return;
      }
      dirtyLocaleRedraw = false;
      var prevW = w;
      w = rect.width;
      h = rect.height;
      dpr = Math.min(window.devicePixelRatio || 1, 2);

      if (!hasSized || !inLocale || prefersReducedMotion()) {
        hasSized = true;
        spBodyW.x = w;
        spBodyW.v = 0;
        spBodyDX.x = 0;
        spBodyDX.v = 0;
      } else {
        if (Math.abs(w - prevW) >= 1) {
          if (spBodyW.x <= 10) spBodyW.x = prevW;
        } else if (Math.abs(spBodyW.x - w) < 1) {
          spBodyW.x = w;
          spBodyW.v = 0;
        }
        if (Math.abs(dxShift) > 0.5) {
          spBodyDX.x += dxShift;
        }
      }
      preCX = null;
      preOffsetTop = null;

      canvasW = Math.max(spBodyW.x, w) + 2 * Math.abs(spBodyDX.x);
      padX = pad + Math.max(0, (canvasW - w) * 0.5);
      var nw = Math.round((w + padX * 2) * dpr);
      var nh = Math.round((h + pad * 2) * dpr);
      if (canvas.width !== nw) canvas.width = nw;
      if (canvas.height !== nh) canvas.height = nh;
      canvas.style.left = "-" + padX.toFixed(1) + "px";
      canvas.style.right = "-" + padX.toFixed(1) + "px";
      canvas.style.top = "-" + pad + "px";
      canvas.style.bottom = "-" + pad + "px";
      canvas.style.width = "calc(100% + " + (padX * 2).toFixed(1) + "px)";
      canvas.style.height = "calc(100% + " + pad * 2 + "px)";
      updateReady();
      paintBack();
      draw();
      if ((Math.abs(spBodyW.x - w) > 0.4 || Math.abs(spBodyDX.x) > 0.4) && !prefersReducedMotion()) {
        schedule();
      }
    }

    function scheduleResize() {
      if (resizeRaf) return;
      resizeRaf = requestAnimationFrame(function () {
        resizeRaf = 0;
        resize();
      });
    }

    el.addEventListener("pointerenter", function () { isHover = true; schedule(); });
    el.addEventListener("pointerleave", function () {
      isHover = false;
      if (!isDown) { pullTargetX = 0; pullTargetY = 0; }
      schedule();
    });
    el.addEventListener("pointermove", function (e) {
      var r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        var nx = ((e.clientX - r.left) / r.width) * 2 - 1;
        var ny = ((e.clientY - r.top) / r.height) * 2 - 1;
        var len = Math.hypot(nx, ny) || 1;
        dirX = nx / len;
        dirY = ny / len;
      }
      if (isDown && allowPull && !prefersReducedMotion()) {
        var longSide = Math.max(w, h);
        var limit = longSide <= PULL.smallUntil
          ? PULL.smallReach + PULL.smallReachPerPx * longSide
          : Math.min(PULL.reach + PULL.reachPerPx * longSide, PULL.reachMax);
        pullTargetX = rubberBand(e.clientX - downClientX, limit, PULL.resistance);
        pullTargetY = rubberBand(e.clientY - downClientY, limit, PULL.resistance);
        schedule();
      }
    });
    el.addEventListener("pointerdown", function (e) {
      if (e.button !== 0) return;
      isDown = true;
      var r = el.getBoundingClientRect();
      lightX = e.clientX - (r.left + r.width * 0.5);
      lightY = e.clientY - (r.top + r.height * 0.5);
      downClientX = e.clientX;
      downClientY = e.clientY;
      glowAmt = 1.5;
      glowReach = 1.0;
      glowHold = GLOW.hold;
      schedule();
    });
    function release() {
      if (!isDown) return;
      isDown = false;
      pullTargetX = 0;
      pullTargetY = 0;
      schedule();
    }
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);

    inst.pulse = function () {
      spPulse.v = 11;
      glowAmt = 2.0;
      glowReach = 1.1;
      glowHold = GLOW.hold;
      schedule();
    };
    inst.redraw = resize;

    if (config.navThemeAware) {
      window.addEventListener("theodic:navtheme", function () {
        readColors();
        draw();
      });
    }
    window.addEventListener("theodic:localeprecommit", function () {
      var r = el.getBoundingClientRect();
      var onScreen = r.width >= 12 && r.bottom > -40 && r.top < (window.innerHeight || 900) + 40;
      preCX = onScreen ? r.left + r.width * 0.5 : null;
      preOffsetTop = onScreen
        ? (el.parentElement ? r.top - el.parentElement.getBoundingClientRect().top : el.offsetTop)
        : null;
    });
    window.addEventListener("theodic:langchange", function () {
      if (preCX !== null && document.documentElement.hasAttribute("data-locale-transition")) {
        if (resizeRaf) {
          cancelAnimationFrame(resizeRaf);
          resizeRaf = 0;
        }
        resize();
      } else {
        scheduleResize();
      }
    });
    window.addEventListener("theodic:localesettle", function () {
      preCX = null;
      preOffsetTop = null;
      if (dirtyLocaleRedraw) {
        dirtyLocaleRedraw = false;
        scheduleResize();
      }
    });
    if (typeof ResizeObserver === "function") {
      new ResizeObserver(scheduleResize).observe(el);
    }
    eng.onContextEvent({
      onLost: function () { updateReady(); },
      onRestored: function () {
        if (material === "clear") backTex = eng.gl.createTexture();
        resize();
      },
    });
    requestAnimationFrame(resize);
    return inst;
  }

  /* =========================================================================
     8. Radial Rim-Bending GlassCard (.cta__inner & .outcomes .metric back-plane)
     ========================================================================= */
  function attachGlassCard(el, opts) {
    if (!el || el.getAttribute("data-lg-card") === "true") return;
    var eng = getSharedWebGL2();
    if (!eng || eng.lost) return;

    el.setAttribute("data-lg-card", "true");
    var dark = Boolean(opts.dark);
    var tint = opts.tint !== undefined ? opts.tint : dark ? 0.64 : 0.78;
    var blur = opts.blur !== undefined ? opts.blur : dark ? 4.5 : 6.0;

    var canvas = document.createElement("canvas");
    canvas.className = opts.preserve3d ? "lg-card-canvas lg-card-canvas--3d" : "lg-card-canvas";
    canvas.setAttribute("aria-hidden", "true");
    el.insertBefore(canvas, el.firstChild);

    var dispCtx = canvas.getContext("2d");
    var bgCanvas = document.createElement("canvas");
    var backTex = eng.gl.createTexture();
    var dpr = 1;
    var dirtyLocaleRedraw = false;

    function draw() {
      if (!dispCtx || !eng || eng.lost || !backTex || prefersReducedTransparency()) {
        el.removeAttribute("data-lg-card-ready");
        canvas.style.display = "none";
        return;
      }
      var rect = el.getBoundingClientRect();
      if (rect.width < 20 || rect.height < 20) return;
      var isOnScreen = rect.bottom > -40 && rect.top < (window.innerHeight || 900) + 40;
      if (!isOnScreen && document.documentElement.hasAttribute("data-locale-transition")) {
        dirtyLocaleRedraw = true;
        return;
      }
      dirtyLocaleRedraw = false;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      var pw = Math.round(rect.width * dpr);
      var ph = Math.round(rect.height * dpr);
      if (canvas.width !== pw || canvas.height !== ph) {
        canvas.width = pw;
        canvas.height = ph;
      }
      canvas.style.display = "";
      el.setAttribute("data-lg-card-ready", "true");

      paintBackdropBehind(bgCanvas, el, 0, dpr, dark ? "dark" : "light");
      eng.uploadTexture(backTex, bgCanvas, true, true);

      var radius = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 14;
      var hw = rect.width * 0.5;
      var hh = rect.height * 0.5;

      renderBilalGlass(dispCtx, pw, ph, {
        unit: dpr,
        dpr: dpr,
        cx: hw,
        cy: hh,
        hw: hw,
        hh: hh,
        radius: radius,
        bevel: Math.min(hw, hh) * 0.65,
        textured: true,
        backTex: backTex,
        aroundTex: backTex,
        aroundBox: [0, 0, rect.width, rect.height],
        aroundScale: dpr,
        mirror: false,
        surface: dark ? [0.08, 0.082, 0.086] : [0.95, 0.935, 0.91],
        color: dark ? [0.145, 0.145, 0.14] : [0.985, 0.978, 0.968],
        frost: tint,
        frostBlur: blur,
        frostMix: 0.92,
        frostEdge: 1.15,
        saturation: 1.5,
        radial: [rect.width * 0.055, rect.height * 0.055],
        bendCurve: 12,
        edgeBand: 0.245,
        disp: 0,
        mag: 0,
        rim: 0,
        fresnel: 0,
        caustic: 0,
        inner: 0,
        topRefl: 0.06,
        topBase: 0,
        borderColor: dark ? [1, 1, 1] : [0.09, 0.09, 0.09],
        borderWidth: dark ? 0.9 : 0.65,
        borderAlpha: dark ? 0.22 : 0.1,
        outlineColor: [0, 0, 0, dark ? 0.18 : 0.04],
        outlineWidth: 0.15,
        shadow: 0,
      });
    }

    if (typeof ResizeObserver === "function") {
      new ResizeObserver(draw).observe(el);
    }
    window.addEventListener("theodic:localesettle", function () {
      if (dirtyLocaleRedraw) {
        dirtyLocaleRedraw = false;
        requestAnimationFrame(draw);
      }
    });
    if (opts.liveOnHover) {
      el.addEventListener("pointerenter", draw);
    }
    eng.onContextEvent({
      onLost: draw,
      onRestored: function () {
        backTex = eng.gl.createTexture();
        draw();
      },
    });
    if (reducedTransMq && reducedTransMq.addEventListener) {
      reducedTransMq.addEventListener("change", draw);
    }
    requestAnimationFrame(draw);
  }

  /* =========================================================================
     9. Shared-Context gatherPage (Radial Page-Lean + Ripple) & sweepLanguage
     ========================================================================= */
  function gatherPageAt(ox, oy, keepRect) {
    if (prefersReducedMotion() || prefersReducedTransparency()) return;
    var eng = getSharedWebGL2();
    if (!eng || eng.lost) return;
    var prog = eng.getProgram("gather_lean", GATHER_LEAN_FS, GATHER_VS);
    if (!prog) return;
    var u = eng.getUniformMap("gather_lean", prog);
    var gl = eng.gl;

    var vw = window.innerWidth;
    var vh = window.innerHeight;
    var dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    var pw = Math.round(vw * dpr);
    var ph = Math.round(vh * dpr);

    var overlay = document.createElement("canvas");
    overlay.className = "lg-gather-overlay";
    overlay.setAttribute("data-glass-gather", "");
    overlay.setAttribute("aria-hidden", "true");
    overlay.width = pw;
    overlay.height = ph;
    document.body.appendChild(overlay);
    var octx = overlay.getContext("2d");

    var navEl = document.querySelector("[data-nav]");
    var isDarkPage = Boolean(navEl && navEl.getAttribute("data-nav-theme") !== "hero");
    var span = Math.min(vw, vh);
    var reach = Math.min(Math.hypot(Math.max(ox, vw - ox), Math.max(oy, vh - oy)) * 0.72, 680);
    var scale = clamp(span / 800, 0.75, 1.2);
    var start = performance.now();
    var totalMs = 640;
    var loopKey = "gather_ripple";
    setLoopActive(loopKey, true);

    function frame(now) {
      var t = clamp((now - start) / totalMs, 0, 1);
      if (t >= 1 || !octx || eng.lost) {
        if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
        setLoopActive(loopKey, false);
        return;
      }

      var front = (1 - Math.pow(1 - t, 2.0)) * reach;
      var ringStr = Math.sin(t * Math.PI) * (1 - t * 0.4);

      eng.ensureSize(pw, ph);
      gl.viewport(0, 0, pw, ph);
      gl.disable(gl.BLEND);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(prog);
      eng.bindQuad(prog, "aPos");
      gl.uniform2f(u.uRes, vw, vh);
      gl.uniform2f(u.uO, ox, oy);
      gl.uniform1f(u.uReach, reach);
      gl.uniform1f(u.uScale, scale);
      gl.uniform1f(u.uFront, front);
      gl.uniform1f(u.uWidth, 26 * scale);
      gl.uniform1f(u.uRing, ringStr);
      gl.uniform1f(u.uSplit, 5.5 * scale);
      gl.uniform1f(u.uDark, isDarkPage ? 1.0 : 0.0);
      if (keepRect) {
        gl.uniform4f(
          u.uKeep,
          keepRect.left + keepRect.width * 0.5,
          keepRect.top + keepRect.height * 0.5,
          keepRect.width * 0.5,
          keepRect.height * 0.5
        );
        gl.uniform1f(u.uKeepR, 20);
      } else {
        gl.uniform4f(u.uKeep, 0, 0, 0, 0);
        gl.uniform1f(u.uKeepR, 0);
      }
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      eng.copyTo2D(octx, pw, ph);
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  /* =========================================================================
     9b. Architectural Edition Refocus — Luxury Editorial Language Choreography
         One unified editorial idea: the physical architecture never moves, the
         switcher's liquid-glass pill is the only material that travels, and
         visible typography is re-set cleanly in place across three tiers:
         - Display (.line > span): pure aperture mask travel (0 -118% / 0 118%), zero blur
         - Text (h2/h3/p/li/td): subtle 0.12em optical rack-focus (omitted on coarse/RT)
         - Controls (nav, buttons, chips, pipeline steps): crisp opacity & micro-settle, zero blur
         Uses individual `translate` (never overwrites scroll/3D `transform`),
         preserves document-space reading anchor without smooth glide, crossfades
         localized 2D canvases with subpixel accuracy, FLIP-centers Hero without
         mid-reveal snap, and handles rapid re-clicks & reversal smoothly.
     ========================================================================= */
  var localeSeq = 0;
  var localePhase = "idle"; // "idle" | "out" | "reversing" | "in"
  var localeCommittedLang = "";
  var localeTargetLang = "";
  var localePendingApply = null;
  var localeScrollAnchor = null;
  var heroFlipAnim = null; // kept outside activeLocaleAnims so freeze/cancel never snap .hero__copy
  var activeLocaleAnims = [];
  var activeLocaleGhosts = [];
  var localeSwapTimer = 0;
  var localeSettleTimer = 0;

  function getPendingLang() {
    return localePhase === "out" || localePhase === "reversing" ? localeTargetLang : "";
  }

  function setLangPressed(langCode) {
    document.querySelectorAll("[data-lang-btn]").forEach(function (btn) {
      btn.setAttribute("aria-pressed", String(btn.getAttribute("data-lang-btn") === langCode));
    });
  }

  function clearLocaleGhosts() {
    for (var i = 0; i < activeLocaleGhosts.length; i++) {
      try {
        if (activeLocaleGhosts[i].parentNode) {
          activeLocaleGhosts[i].parentNode.removeChild(activeLocaleGhosts[i]);
        }
      } catch (_e) {}
    }
    activeLocaleGhosts.length = 0;
  }

  function cancelActiveLocaleTransition(abortAll) {
    var wasTransitioning = document.documentElement.hasAttribute("data-locale-transition");
    clearTimeout(localeSwapTimer);
    clearTimeout(localeSettleTimer);
    localeSwapTimer = 0;
    localeSettleTimer = 0;
    for (var i = 0; i < activeLocaleAnims.length; i++) {
      try { activeLocaleAnims[i].cancel(); } catch (_e) {}
    }
    activeLocaleAnims.length = 0;
    if (abortAll) {
      if (heroFlipAnim) {
        try { heroFlipAnim.cancel(); } catch (_e) {}
        heroFlipAnim = null;
      }
      clearLocaleGhosts();
    }
    localePhase = "idle";
    localeTargetLang = "";
    localePendingApply = null;
    localeScrollAnchor = null;
    document.documentElement.removeAttribute("data-locale-transition");
    motionStats.activeTransitions = 0;
    if (wasTransitioning) {
      window.dispatchEvent(new CustomEvent("theodic:localesettle"));
    }
  }

  function freezeLocaleAnims() {
    var frozen = new Map();
    var targets = [];
    for (var i = 0; i < activeLocaleAnims.length; i++) {
      var eff = activeLocaleAnims[i].effect;
      var el = eff && eff.target;
      if (el && el.isConnected && !frozen.has(el)) {
        targets.push(el);
        frozen.set(el, null);
      }
    }
    // Single batched read pass before any cancel() mutation to avoid layout thrash
    for (var j = 0; j < targets.length; j++) {
      var cs = getComputedStyle(targets[j]);
      var op = parseFloat(cs.opacity);
      frozen.set(targets[j], {
        opacity: isNaN(op) ? 1 : op,
        translate: cs.translate && cs.translate !== "none" ? cs.translate : "0 0",
        filter: cs.filter && cs.filter !== "none" ? cs.filter : "",
      });
    }
    clearTimeout(localeSwapTimer);
    clearTimeout(localeSettleTimer);
    localeSwapTimer = 0;
    localeSettleTimer = 0;
    for (var k = 0; k < activeLocaleAnims.length; k++) {
      try { activeLocaleAnims[k].cancel(); } catch (_e) {}
    }
    activeLocaleAnims.length = 0;
    // Leave ghost canvases and heroFlipAnim untouched so neither pops mid-flight
    return frozen;
  }

  function freezeRunningCssEntrances(targets) {
    var cssTargets = [];
    var cssAnims = [];
    var all = targets.lines.concat(targets.controls, targets.editorial);
    for (var i = 0; i < all.length; i++) {
      var el = all[i].el;
      if (typeof el.getAnimations !== "function") continue;
      var anims = el.getAnimations();
      var hasCss = false;
      for (var j = 0; j < anims.length; j++) {
        if (typeof CSSAnimation === "function" && anims[j] instanceof CSSAnimation && anims[j].playState === "running") {
          cssAnims.push(anims[j]);
          hasCss = true;
        }
      }
      if (hasCss) cssTargets.push(el);
    }
    if (!cssTargets.length) return null;
    // Batched read before calling finish() so first-2.1s Hero entrance hands off seamlessly
    var map = new Map();
    for (var r = 0; r < cssTargets.length; r++) {
      var cs = getComputedStyle(cssTargets[r]);
      var op = parseFloat(cs.opacity);
      map.set(cssTargets[r], {
        opacity: isNaN(op) ? 1 : op,
        translate: cs.translate && cs.translate !== "none" ? cs.translate : "0 0",
        filter: cs.filter && cs.filter !== "none" ? cs.filter : "",
      });
    }
    for (var f = 0; f < cssAnims.length; f++) {
      try { cssAnims[f].finish(); } catch (_e) {}
    }
    return map;
  }

  function isElVisibleInViewport(el, vh) {
    if (!el || !el.isConnected) return false;
    if (el.closest(".sr-only, [aria-hidden='true'], .lang-switch")) return false;
    if (el.closest("[data-reveal]:not(.is-in)")) return false;
    var r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return false;
    return r.bottom > -24 && r.top < vh + 24;
  }

  function collectVisibleLocaleTargets() {
    var vh = window.innerHeight || 900;
    var seen = new Set();
    var lines = [];
    var controls = [];
    var editorial = [];

    // Pre-filter by top-level landmark/section rects so off-screen content-visibility:auto
    // sections never suffer forced layout during locale switches.
    var containers = document.querySelectorAll("header[data-nav], #mobile-nav, section, footer");
    var visibleNodes = [];
    for (var s = 0; s < containers.length; s++) {
      var cr = containers[s].getBoundingClientRect();
      if (cr.width < 1 || cr.height < 1 || cr.bottom < -60 || cr.top > vh + 60) continue;
      var inner = containers[s].querySelectorAll("[data-i18n]");
      for (var n = 0; n < inner.length; n++) visibleNodes.push(inner[n]);
    }

    for (var i = 0; i < visibleNodes.length; i++) {
      var el = visibleNodes[i];
      if (!isElVisibleInViewport(el, vh)) continue;

      // Tier 1: Display — architectural line apertures (.line > span)
      var lineParent = el.parentElement;
      if (lineParent && lineParent.classList.contains("line") && el.tagName === "SPAN") {
        if (!seen.has(el)) {
          seen.add(el);
          lines.push({ el: el, top: el.getBoundingClientRect().top });
        }
        continue;
      }

      // Tier 2a: Bilal liquid-glass buttons — fade every foreground child (label + arrows/orbs) in unison
      var glassBtn = el.closest(".lg-btn");
      if (glassBtn) {
        var children = glassBtn.children;
        for (var ci = 0; ci < children.length; ci++) {
          var child = children[ci];
          if (child.classList.contains("lg-btn-canvas")) continue;
          if (!seen.has(child)) {
            seen.add(child);
            controls.push({ el: child, top: child.getBoundingClientRect().top });
          }
        }
        continue;
      }

      // Tier 2b: Header links, chips/tags, non-WebGL buttons, pipeline step labels, burger & drawer
      var bgChipOrBtn = el.closest(".tag, .btn");
      if (
        el.closest(".nav__links") ||
        el.closest(".nav__burger") ||
        el.closest(".mobile-drawer") ||
        el.classList.contains("step__name") ||
        bgChipOrBtn
      ) {
        // Animate the inner text-only wrapper when present so chip/link/button backgrounds never blink
        var host = bgChipOrBtn || el;
        var innerLbl = el.querySelector(":scope > .lg-btn__label");
        if (innerLbl) {
          if (!seen.has(innerLbl)) {
            seen.add(innerLbl);
            controls.push({ el: innerLbl, top: innerLbl.getBoundingClientRect().top });
          }
        } else if (bgChipOrBtn && bgChipOrBtn.children.length > 0) {
          for (var bi = 0; bi < bgChipOrBtn.children.length; bi++) {
            var bChild = bgChipOrBtn.children[bi];
            if (!seen.has(bChild)) {
              seen.add(bChild);
              controls.push({ el: bChild, top: bChild.getBoundingClientRect().top });
            }
          }
        } else if (!seen.has(host)) {
          seen.add(host);
          controls.push({ el: host, top: host.getBoundingClientRect().top });
        }
        continue;
      }

      // Tier 3: Editorial text — promote inline spans to their unified block container
      var target = el;
      var st = getComputedStyle(el);
      if (st.display === "inline") {
        var block = el.closest("h1, h2, h3, h4, p, li, th, td, caption, figcaption, a, button");
        if (block && !block.classList.contains("lg-btn") && !block.classList.contains("line")) {
          target = block;
        }
      }
      if (seen.has(target)) continue;

      // Two-directional ancestor guard: skip if ancestor already collected; evict collected descendants
      var ancestorSeen = false;
      var cur = target.parentElement;
      while (cur && cur !== document.body) {
        if (seen.has(cur)) { ancestorSeen = true; break; }
        cur = cur.parentElement;
      }
      if (ancestorSeen) continue;

      for (var d = editorial.length - 1; d >= 0; d--) {
        if (target.contains(editorial[d].el)) {
          seen.delete(editorial[d].el);
          editorial.splice(d, 1);
        }
      }

      seen.add(target);
      var tStyle = target === el ? st : getComputedStyle(target);
      editorial.push({
        el: target,
        top: target.getBoundingClientRect().top,
        fs: parseFloat(tStyle.fontSize) || 16,
      });
    }

    lines.sort(function (a, b) { return a.top - b.top; });
    controls.sort(function (a, b) { return a.top - b.top; });
    editorial.sort(function (a, b) { return a.top - b.top; });
    return { lines: lines, controls: controls, editorial: editorial, vh: vh };
  }

  function ghostCanvas(c) {
    if (!c || !c.parentNode || c.width < 2 || c.height < 2) return;
    if (getComputedStyle(c.parentNode).position === "static") {
      c.parentNode.style.position = "relative";
    }
    var g = document.createElement("canvas");
    g.width = c.width;
    g.height = c.height;
    var gctx = g.getContext("2d");
    if (!gctx) return;
    try {
      gctx.drawImage(c, 0, 0);
    } catch (_e) {
      return;
    }
    var cs = getComputedStyle(c);
    g.className = "lg-locale-ghost";
    g.setAttribute("aria-hidden", "true");
    g.style.cssText =
      "position:absolute;pointer-events:none;z-index:4;left:0;top:0;width:100%;height:" +
      cs.height + ";";
    c.after(g);
    activeLocaleGhosts.push(g);
    // Ghost crossfade manages its own lifecycle outside activeLocaleAnims so rapid clicks never pop it
    var a = g.animate(
      [{ opacity: 1 }, { opacity: 0 }],
      { duration: 320, easing: "cubic-bezier(0.4, 0, 0.2, 1)", fill: "forwards" }
    );
    a.onfinish = a.oncancel = function () {
      if (g.parentNode) g.parentNode.removeChild(g);
      var idx = activeLocaleGhosts.indexOf(g);
      if (idx >= 0) activeLocaleGhosts.splice(idx, 1);
    };
  }

  function sweepLanguage(triggerEl, langCode, applyFn) {
    try {
      // Instantaneous crisp swap under reduced motion or without Web Animations API
      if (prefersReducedMotion() || typeof Element.prototype.animate !== "function") {
        cancelActiveLocaleTransition(true);
        applyFn();
        return;
      }

      // Phase-aware rapid re-click during Stage 1 exit:
      // - Clicking back to committed language freezes every target and eases smoothly back to rest
      //   (clean even when reversing from an interrupted mid-reveal state!)
      // - Clicking a 3rd language retargets the swap & glass pill while keeping the exit alive
      if (localePhase === "out") {
        if (langCode === localeCommittedLang) {
          var revFrozen = freezeLocaleAnims();
          var revSeq = ++localeSeq;
          localePhase = "reversing";
          localeTargetLang = langCode;
          localePendingApply = null;
          setLangPressed(langCode);
          revFrozen.forEach(function (st, rEl) {
            var kf0 = { opacity: st.opacity, translate: st.translate };
            var kf1 = { opacity: 1, translate: "0 0" };
            if (st.filter) {
              kf0.filter = st.filter;
              kf1.filter = "blur(0px)";
            }
            activeLocaleAnims.push(
              rEl.animate([kf0, kf1], {
                duration: 180,
                easing: "cubic-bezier(0.16, 1, 0.3, 1)",
              })
            );
          });
          localeSettleTimer = setTimeout(function () {
            if (revSeq !== localeSeq) return;
            cancelActiveLocaleTransition(false);
          }, 200);
          return;
        }
        localeTargetLang = langCode;
        localePendingApply = applyFn;
        setLangPressed(langCode);
        return;
      }

      // Phase-aware interruption during Stage 2 reveal or reversal:
      // capture computed mid-flight states in one batched read pass before cancelling
      var frozen = null;
      if (localePhase === "in" || localePhase === "reversing") {
        frozen = freezeLocaleAnims();
      } else {
        cancelActiveLocaleTransition(false);
      }

      var seq = ++localeSeq;
      localeCommittedLang = document.documentElement.lang || "en";
      localeTargetLang = langCode;
      localePendingApply = applyFn;
      localePhase = "out";

      // Launch Bilal's glass pill immediately at t = 0ms
      setLangPressed(langCode);
      document.documentElement.setAttribute("data-locale-transition", "out");
      motionStats.activeTransitions = 1;

      var outTargets = collectVisibleLocaleTargets();

      // If switching during the initial ~2.1s page-load hero CSS animations, capture their
      // current computed state and finish() them so they never pop or re-assert after WAAPI ends
      if (!frozen) {
        frozen = freezeRunningCssEntrances(outTargets);
      }

      // Capture exact document-space reading anchor once scrolled past the sticky Hero stage
      // (document coordinates ensure user wheel/touch scroll during exit is never undone)
      if (!localeScrollAnchor) {
        var navEl = document.querySelector("[data-nav]");
        var navB = (navEl ? navEl.getBoundingClientRect().bottom : 64) + 8;
        var overviewEl = document.getElementById("overview");
        var inHeroView = overviewEl && overviewEl.getBoundingClientRect().top > (outTargets.vh || 900) * 0.45;
        if (!inHeroView) {
          var allAnchorCandidates = outTargets.lines
            .concat(outTargets.editorial)
            .sort(function (a, b) { return a.top - b.top; });
          for (var aIdx = 0; aIdx < allAnchorCandidates.length; aIdx++) {
            var cand = allAnchorCandidates[aIdx];
            if (cand.top >= navB && !cand.el.closest(".hero")) {
              localeScrollAnchor = { el: cand.el, docTop: cand.top + window.scrollY };
              break;
            }
          }
        }
      }

      var allowTextBlur = !prefersReducedTransparency() && !isCoarsePointer();
      var exitEase = "cubic-bezier(0.5, 0, 0.75, 0)";
      var exitAnims = [];

      // Tier 1 Display exit: pure aperture mask slide, 160ms, zero blur
      // (lines frozen below the mask exit back down so they never sweep across the aperture)
      for (var i = 0; i < outTargets.lines.length; i++) {
        var lEl = outTargets.lines[i].el;
        var lFrom = frozen && frozen.get(lEl);
        var lFromY = lFrom ? parseFloat(String(lFrom.translate).split(/\s+/)[1]) || 0 : 0;
        var lKf0 = { translate: lFrom ? lFrom.translate : "0 0" };
        var lKf1 = { translate: lFromY > 0 ? "0 118%" : "0 -118%" };
        if (lFrom && lFrom.opacity < 0.99) {
          lKf0.opacity = lFrom.opacity;
          lKf1.opacity = 1;
        }
        var la = lEl.animate([lKf0, lKf1], { duration: 160, easing: exitEase, fill: "forwards" });
        activeLocaleAnims.push(la);
        exitAnims.push(la);
      }

      // Tier 2 Controls exit: crisp opacity exhale, 110ms, zero blur
      for (var j = 0; j < outTargets.controls.length; j++) {
        var cEl = outTargets.controls[j].el;
        var cFrom = frozen && frozen.get(cEl);
        var ca = cEl.animate(
          [
            { opacity: cFrom ? cFrom.opacity : 1, translate: cFrom ? cFrom.translate : "0 0" },
            { opacity: 0, translate: "0 0" },
          ],
          { duration: 110, easing: exitEase, fill: "forwards" }
        );
        activeLocaleAnims.push(ca);
        exitAnims.push(ca);
      }

      // Tier 3 Text exit: opacity + 2px micro-lift + subtle 0.12em blur (omitted on coarse/RT), 130ms
      for (var k = 0; k < outTargets.editorial.length; k++) {
        var eItem = outTargets.editorial[k];
        var eEl = eItem.el;
        var eFrom = frozen && frozen.get(eEl);
        var eKf0 = {
          opacity: eFrom ? eFrom.opacity : 1,
          translate: eFrom ? eFrom.translate : "0 0",
        };
        var eKf1 = { opacity: 0, translate: "0 -2px" };
        if (allowTextBlur) {
          var blurPx = clamp(eItem.fs * 0.12, 1.5, 3.2).toFixed(2) + "px";
          eKf0.filter = eFrom && eFrom.filter ? eFrom.filter : "blur(0px)";
          eKf1.filter = "blur(" + blurPx + ")";
        }
        var ea = eEl.animate([eKf0, eKf1], { duration: 130, easing: exitEase, fill: "forwards" });
        activeLocaleAnims.push(ea);
        exitAnims.push(ea);
      }

      // Commit right after exits finish + 1 rAF (ensures 100% cleared exit paints cleanly);
      // fallback timer guarantees completion even in backgrounded tabs where rAF throttles.
      var committed = false;
      var swapFallbackMs = (outTargets.lines.length > 0 ? 164 : 134) + 90;

      function commitSwap() {
        if (committed || seq !== localeSeq || localePhase !== "out") return;
        committed = true;
        clearTimeout(localeSwapTimer);
        localeSwapTimer = 0;
        try {
          var vh = window.innerHeight || 900;

          // 1. Measure Hero column visual top BEFORE cancelling any in-flight heroFlipAnim
          var heroCopy = document.querySelector(".hero__copy");
          var heroCopyBeforeTop = null;
          if (heroCopy) {
            var hcr = heroCopy.getBoundingClientRect();
            if (hcr.bottom > 0 && hcr.top < vh) {
              heroCopyBeforeTop = hcr.top;
            }
          }
          if (heroFlipAnim) {
            try { heroFlipAnim.cancel(); } catch (_e) {}
            heroFlipAnim = null;
          }

          // 2. Cancel Stage 1 forwards holds cleanly in the same synchronous turn as Stage 2
          for (var c = 0; c < activeLocaleAnims.length; c++) {
            try { activeLocaleAnims[c].cancel(); } catch (_e) {}
          }
          activeLocaleAnims.length = 0;

          // 3. Capture localized 2D canvas snapshots BEFORE applyFn() repaints them synchronously
          var locCanvases = document.querySelectorAll(
            "[data-webgl-lens], [data-webgl-fluted], [data-bezier-graph] canvas"
          );
          for (var lc = 0; lc < locCanvases.length; lc++) {
            if (isElVisibleInViewport(locCanvases[lc], vh)) {
              ghostCanvas(locCanvases[lc]);
            }
          }

          // 4. Snapshot pre-commit geometry on GlassButtons & GlassTracks for center-X FLIP
          window.dispatchEvent(new CustomEvent("theodic:localeprecommit"));

          // 5. Commit the latest pending language pack synchronously
          var fn = localePendingApply;
          localePendingApply = null;
          if (fn) fn();
          localeCommittedLang = document.documentElement.lang || localeTargetLang;

          // Measure Hero post-commit top BEFORE scroll compensation so unpinned layouts don't pollute dy
          var heroCopyAfterTop =
            heroCopy && heroCopyBeforeTop !== null ? heroCopy.getBoundingClientRect().top : null;

          // 6. Document-space scroll-anchor compensation (consume once so chained mid-reveal switches re-capture)
          if (localeScrollAnchor && localeScrollAnchor.el.isConnected) {
            var newDocTop = localeScrollAnchor.el.getBoundingClientRect().top + window.scrollY;
            var dScroll = newDocTop - localeScrollAnchor.docTop;
            if (Math.abs(dScroll) > 0.5) {
              window.scrollTo(0, window.scrollY + dScroll);
            }
          }
          localeScrollAnchor = null;

          // 7. Hero column vertical re-centering FLIP (kept outside activeLocaleAnims so re-clicks never snap)
          var maxEndMs = 380;
          if (heroCopy && heroCopyBeforeTop !== null && heroCopyAfterTop !== null) {
            var dy = heroCopyBeforeTop - heroCopyAfterTop;
            if (Math.abs(dy) > 1 && Math.abs(dy) < 240) {
              var flipAnim = heroCopy.animate(
                [{ translate: "0 " + dy.toFixed(1) + "px" }, { translate: "0 0" }],
                { duration: 560, easing: "cubic-bezier(0.16, 1, 0.3, 1)" }
              );
              heroFlipAnim = flipAnim;
              flipAnim.onfinish = flipAnim.oncancel = function () {
                if (heroFlipAnim === flipAnim) heroFlipAnim = null;
              };
              if (560 > maxEndMs) maxEndMs = 560;
            }
          }

          localePhase = "in";
          document.documentElement.setAttribute("data-locale-transition", "in");
          var inTargets = collectVisibleLocaleTargets();
          var enterEase = "cubic-bezier(0.16, 1, 0.3, 1)";

          // Tier 1 Display reveal: pure aperture mask rise, 560ms, 60ms stagger, zero blur
          for (var li = 0; li < inTargets.lines.length; li++) {
            var lDelay = li * 60;
            var lDur = 560;
            if (lDelay + lDur > maxEndMs) maxEndMs = lDelay + lDur;
            activeLocaleAnims.push(
              inTargets.lines[li].el.animate(
                [{ translate: "0 118%" }, { translate: "0 0" }],
                { duration: lDur, delay: lDelay, easing: enterEase, fill: "backwards" }
              )
            );
          }

          // Tier 2 Controls reveal: crisp opacity + 2px settle, 240ms, zero blur
          for (var ci = 0; ci < inTargets.controls.length; ci++) {
            var cDelay = Math.min(ci * 10, 40);
            var cDur = 240;
            if (cDelay + cDur > maxEndMs) maxEndMs = cDelay + cDur;
            activeLocaleAnims.push(
              inTargets.controls[ci].el.animate(
                [
                  { opacity: 0, translate: "0 2px" },
                  { opacity: 1, translate: "0 0" },
                ],
                { duration: cDur, delay: cDelay, easing: enterEase, fill: "backwards" }
              )
            );
          }

          // Tier 3 Text reveal: opacity + 4px settle + subtle 0.12em rack-focus (omitted on coarse/RT), 380ms
          var inVh = inTargets.vh || 900;
          for (var ei = 0; ei < inTargets.editorial.length; ei++) {
            var item = inTargets.editorial[ei];
            var eDelay = Math.round(clamp(item.top / inVh, 0, 1) * 80);
            var eDur = 380;
            if (eDelay + eDur > maxEndMs) maxEndMs = eDelay + eDur;
            var inKf0 = { opacity: 0, translate: "0 4px" };
            var inKf1 = { opacity: 1, translate: "0 0" };
            if (allowTextBlur) {
              var inBlurPx = clamp(item.fs * 0.12, 1.5, 3.2).toFixed(2) + "px";
              inKf0.filter = "blur(" + inBlurPx + ")";
              inKf1.filter = "blur(0px)";
            }
            activeLocaleAnims.push(
              item.el.animate([inKf0, inKf1], {
                duration: eDur,
                delay: eDelay,
                easing: enterEase,
                fill: "backwards",
              })
            );
          }

          localeSettleTimer = setTimeout(function () {
            if (seq !== localeSeq) return;
            activeLocaleAnims.length = 0;
            localePhase = "idle";
            localeTargetLang = "";
            localePendingApply = null;
            localeScrollAnchor = null;
            document.documentElement.removeAttribute("data-locale-transition");
            motionStats.activeTransitions = 0;
            window.dispatchEvent(new CustomEvent("theodic:localesettle"));
          }, maxEndMs + 40);
        } catch (_err) {
          var fallbackFn = localePendingApply;
          cancelActiveLocaleTransition(true);
          if (fallbackFn) fallbackFn();
        }
      }

      localeSwapTimer = setTimeout(commitSwap, swapFallbackMs);
      if (exitAnims.length > 0) {
        Promise.all(exitAnims.map(function (a) {
          return a.finished.catch(function () {});
        })).then(function () {
          if (!committed && seq === localeSeq && localePhase === "out") {
            requestAnimationFrame(commitSwap);
          }
        });
      } else {
        requestAnimationFrame(commitSwap);
      }
    } catch (_outerErr) {
      cancelActiveLocaleTransition(true);
      applyFn();
    }
  }

  /* =========================================================================
     10. Global GlassToaster (Radial-Bend Frosted Glass + gatherPage Ripple)
     ========================================================================= */
  var toasterRoot = null;
  var activeToasts = [];

  function ensureToaster() {
    if (toasterRoot) return toasterRoot;
    toasterRoot = document.createElement("div");
    toasterRoot.className = "lg-toaster";
    toasterRoot.setAttribute("data-glass-toaster", "");
    toasterRoot.setAttribute("data-md", "skip");
    toasterRoot.setAttribute("role", "region");
    toasterRoot.setAttribute("aria-live", "polite");
    toasterRoot.setAttribute("aria-label", "Notifications");
    document.body.appendChild(toasterRoot);
    return toasterRoot;
  }

  function showGlassToast(opts) {
    var root = ensureToaster();
    if (activeToasts.length >= 3) {
      var oldest = activeToasts.shift();
      if (oldest && oldest.dismiss) oldest.dismiss();
    }

    var card = document.createElement("div");
    card.className = "lg-toast";
    card.setAttribute("role", "status");

    var body = document.createElement("div");
    body.className = "lg-toast__body";

    var iconWrap = document.createElement("span");
    iconWrap.className = "lg-toast__icon";
    iconWrap.setAttribute("aria-hidden", "true");
    iconWrap.innerHTML =
      opts.tone === "success"
        ? '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2"><path d="M4.5 10.5l3.5 3.5 7.5-8" stroke-linecap="round" stroke-linejoin="round"/></svg>'
        : '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="10" cy="10" r="7.5"/><path d="M10 6.5v4.5M10 13.5h.01" stroke-linecap="round"/></svg>';

    var copy = document.createElement("div");
    copy.className = "lg-toast__copy";
    var titleEl = document.createElement("strong");
    titleEl.className = "lg-toast__title";
    titleEl.textContent = opts.title || "";
    copy.appendChild(titleEl);
    if (opts.description) {
      var descEl = document.createElement("span");
      descEl.className = "lg-toast__desc";
      descEl.textContent = opts.description;
      copy.appendChild(descEl);
    }

    body.appendChild(iconWrap);
    body.appendChild(copy);

    if (opts.actionLabel && typeof opts.onAction === "function") {
      var actBtn = document.createElement("button");
      actBtn.type = "button";
      actBtn.className = "lg-toast__action";
      actBtn.textContent = opts.actionLabel;
      actBtn.addEventListener("click", function () {
        opts.onAction();
      });
      body.appendChild(actBtn);
    }

    var closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "lg-toast__close";
    closeBtn.setAttribute("aria-label", "Dismiss");
    closeBtn.innerHTML = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 4l8 8M12 4l-8 8" stroke-linecap="round"/></svg>';

    card.appendChild(body);
    card.appendChild(closeBtn);
    root.insertBefore(card, root.firstChild);

    // Attach Bilal radial-bend frosted glass canvas to the toast surface
    var isDarkNav =
      document.querySelector('[data-nav]') &&
      document.querySelector('[data-nav]').getAttribute('data-nav-theme') !== 'hero';
    attachGlassCard(card, { dark: Boolean(isDarkNav), tint: isDarkNav ? 0.68 : 0.8, blur: 10.25 });

    var dismissed = false;
    var timer = 0;
    function dismiss() {
      if (dismissed) return;
      dismissed = true;
      clearTimeout(timer);
      card.classList.add("is-leaving");
      setTimeout(function () {
        if (card.parentNode) card.parentNode.removeChild(card);
        var idx = activeToasts.indexOf(handle);
        if (idx >= 0) activeToasts.splice(idx, 1);
      }, 220);
    }

    closeBtn.addEventListener("click", dismiss);
    card.addEventListener("pointerenter", function () { clearTimeout(timer); });
    card.addEventListener("pointerleave", function () {
      if (!dismissed) timer = setTimeout(dismiss, opts.duration || 4200);
    });
    timer = setTimeout(dismiss, opts.duration || 4600);

    var handle = { dismiss: dismiss };
    activeToasts.push(handle);

    requestAnimationFrame(function () {
      card.classList.add("is-in");
      var cr = card.getBoundingClientRect();
      gatherPageAt(cr.left + cr.width * 0.5, cr.top + cr.height * 0.5, cr);
    });
  }

  /* =========================================================================
     11. Localized Copy Helper for Dynamic Interactive Feedback
     ========================================================================= */
  var TOAST_COPY = {
    en: {
      mailTitle: "Email copied · hello@theodic.com",
      mailDesc: "Your mail app is opening for a workflow diagnosis.",
      sandboxTitle: "Opening live Hong Kong sandbox",
      sandboxDesc: "Cloudflare Workers VPC gate · aios-demo.hk-demo.workers.dev",
      copyUrl: "Copy URL",
      copied: "Copied",
      resetTitle: "Connector topology restored",
      resetDesc: "All 5 ERP & channel nodes returned to equilibrium.",
    },
    "zh-HK": {
      mailTitle: "已複製電郵 · hello@theodic.com",
      mailDesc: "正在開啟郵件程式預約流程診斷。",
      sandboxTitle: "正在開啟香港線上沙盒",
      sandboxDesc: "Cloudflare Workers VPC 閘門 · aios-demo.hk-demo.workers.dev",
      copyUrl: "複製網址",
      copied: "已複製",
      resetTitle: "連接器拓撲已重置",
      resetDesc: "全部 5 個 ERP 與通道節點已恢復平衡佈局。",
    },
    "zh-CN": {
      mailTitle: "已复制邮箱 · hello@theodic.com",
      mailDesc: "正在打开邮件客户端预约流程诊断。",
      sandboxTitle: "正在打开香港在线沙盒",
      sandboxDesc: "Cloudflare Workers VPC 网关 · aios-demo.hk-demo.workers.dev",
      copyUrl: "复制链接",
      copied: "已复制",
      resetTitle: "连接器拓扑已重置",
      resetDesc: "全部 5 个 ERP 与通道节点已恢复平衡布局。",
    },
  };

  /* =========================================================================
     11b. Hero GlassSlideToConfirm + pullPage Radial Bend + Distortion Wave Sweep
          Faithful single-context vanilla WebGL2 port of bilalgursen/liquid-glass's
          landing startup experience (GlassSlideToConfirm + glass-gather + glass-sweep).
     ========================================================================= */
  var heroSlideApi = null;

  function paintWrappedTextNode(ctx, el, cs) {
    var text = el.textContent || "";
    if (!text.trim()) return;
    var transform = cs.textTransform || "none";
    var font =
      (cs.fontStyle && cs.fontStyle !== "normal" ? cs.fontStyle + " " : "") +
      (cs.fontWeight || "400") +
      " " +
      (cs.fontSize || "16px") +
      " " +
      (cs.fontFamily || "sans-serif");
    ctx.save();
    ctx.font = font;
    ctx.fillStyle = cs.color || "#171717";
    ctx.textBaseline = "alphabetic";
    ctx.textAlign = "left";
    var ls = parseFloat(cs.letterSpacing);
    if ("letterSpacing" in ctx && Number.isFinite(ls)) {
      ctx.letterSpacing = ls + "px";
    }

    var textNodes = [];
    var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    var node;
    while ((node = walker.nextNode())) {
      if (node.nodeValue && node.nodeValue.trim()) textNodes.push(node);
    }

    var range = document.createRange();
    for (var n = 0; n < textNodes.length; n++) {
      var tn = textNodes[n];
      var raw = tn.nodeValue || "";
      var len = raw.length;
      if (!len) continue;
      // Group characters into exact visual lines via Range client rects (works across EN + CJK)
      var lineStart = 0;
      var curTop = null;
      var curLeft = 0;
      var curBottom = 0;
      for (var i = 0; i < len; i++) {
        range.setStart(tn, i);
        range.setEnd(tn, i + 1);
        var rects = range.getClientRects();
        if (!rects || !rects.length) continue;
        var r = rects[0];
        if (r.width === 0 && r.height === 0) continue;
        if (curTop === null) {
          curTop = r.top;
          curLeft = r.left;
          curBottom = r.bottom;
          lineStart = i;
        } else if (Math.abs(r.top - curTop) > r.height * 0.45) {
          var seg = raw.slice(lineStart, i).trim();
          if (seg) {
            if (transform === "uppercase") seg = seg.toUpperCase();
            else if (transform === "lowercase") seg = seg.toLowerCase();
            ctx.fillText(seg, curLeft, curTop + (curBottom - curTop) * 0.8);
          }
          curTop = r.top;
          curLeft = r.left;
          curBottom = r.bottom;
          lineStart = i;
        } else {
          if (r.bottom > curBottom) curBottom = r.bottom;
        }
      }
      if (curTop !== null) {
        var tailSeg = raw.slice(lineStart).trim();
        if (tailSeg) {
          if (transform === "uppercase") tailSeg = tailSeg.toUpperCase();
          else if (transform === "lowercase") tailSeg = tailSeg.toLowerCase();
          ctx.fillText(tailSeg, curLeft, curTop + (curBottom - curTop) * 0.8);
        }
      }
    }
    ctx.restore();
  }

  function captureHeroSnapshot(destCanvas, dpr) {
    var vw = window.innerWidth || 1280;
    var vh = window.innerHeight || 800;
    var pw = Math.max(2, Math.round(vw * dpr));
    var ph = Math.max(2, Math.round(vh * dpr));
    if (destCanvas.width !== pw || destCanvas.height !== ph) {
      destCanvas.width = pw;
      destCanvas.height = ph;
    }
    var ctx = destCanvas.getContext("2d");
    if (!ctx) return false;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // 1. Warm travertine stone ground
    ctx.fillStyle = "#F2EBE3";
    ctx.fillRect(0, 0, vw, vh);

    var hero = document.querySelector("[data-hero-scene]");
    if (hero) {
      var heroRect = hero.getBoundingClientRect();
      ctx.save();
      ctx.beginPath();
      ctx.rect(heroRect.left, heroRect.top, heroRect.width, heroRect.height);
      ctx.clip();

      // 2. Live harbour-arch photograph at exact live plate/drift coordinates
      var img = hero.querySelector(".hero__img");
      if (img && img.complete && img.naturalWidth > 0) {
        var ir = img.getBoundingClientRect();
        if (ir.width > 10 && ir.height > 10) {
          ctx.drawImage(img, ir.left, ir.top, ir.width, ir.height);
          // Match top travertine feather mask so top seam dissolves smoothly
          var featherH = ir.height * 0.09;
          var fg = ctx.createLinearGradient(0, ir.top, 0, ir.top + featherH);
          fg.addColorStop(0, "#F2EBE3");
          fg.addColorStop(1, "rgba(242, 235, 227, 0)");
          ctx.fillStyle = fg;
          ctx.fillRect(ir.left - 2, ir.top - 2, ir.width + 4, featherH + 4);
        }
      }

      // 3. Alabaster lift veil behind typography (on wide desktop layouts)
      var veil = hero.querySelector(".hero__veil");
      if (veil && getComputedStyle(veil).display !== "none") {
        var vg = ctx.createLinearGradient(0, 0, vw, 0);
        vg.addColorStop(0, "rgba(250, 248, 245, 0.42)");
        vg.addColorStop(0.32, "rgba(250, 248, 245, 0.24)");
        vg.addColorStop(0.52, "rgba(250, 248, 245, 0)");
        ctx.fillStyle = vg;
        ctx.fillRect(0, 0, vw, vh);
      }

      // 4. Typography (kicker + cobalt hairline rule, 3-line display title, lead copy)
      var kicker = hero.querySelector(".hero__kicker");
      if (kicker) {
        var kr = kicker.getBoundingClientRect();
        var kcs = getComputedStyle(kicker);
        // Paint the 2rem cobalt ::before rule
        ctx.fillStyle = "#1B4F9C";
        ctx.fillRect(kr.left, kr.top + kr.height * 0.5 - 0.5, 32, 1.25);
        paintWrappedTextNode(ctx, kicker, kcs);
      }

      var titleLines = hero.querySelectorAll(".hero__title .line > span");
      for (var t = 0; t < titleLines.length; t++) {
        var tl = titleLines[t];
        paintWrappedTextNode(ctx, tl, getComputedStyle(tl));
      }

      var lead = hero.querySelector(".hero__lead");
      if (lead) {
        paintWrappedTextNode(ctx, lead, getComputedStyle(lead));
      }

      ctx.restore();
    }

    // 5. Subtle obsidian fill if viewport extends below hero
    var overview = document.getElementById("overview");
    if (overview) {
      var ovr = overview.getBoundingClientRect();
      if (ovr.top < vh) {
        ctx.fillStyle = "#111110";
        ctx.fillRect(0, Math.max(0, ovr.top), vw, vh - Math.max(0, ovr.top));
      }
    }

    ctx.restore();
    return true;
  }

  function attachHeroSlideToConfirm(root) {
    if (!root || root.getAttribute("data-lg-slide-init") === "true") return null;
    root.setAttribute("data-lg-slide-init", "true");

    var canvas = root.querySelector('[data-glass-slide="canvas"]');
    var track = root.querySelector('[data-glass-slide="track"]');
    var bed = root.querySelector('[data-glass-slide="bed"]');
    var doneEl = root.querySelector('[data-glass-slide="done"]');
    var statusEl = root.querySelector('[data-glass-slide="status"]');
    var labelEl = root.querySelector('[data-glass-slide="label"]');
    var bandEl = root.querySelector('[data-glass-slide="band"]');
    var litEl = bandEl ? bandEl.firstElementChild : null;
    var thumbEl = root.querySelector('[data-glass-slide="thumb"]');
    var discEl = root.querySelector('[data-glass-slide="disc"]');
    var markEl = root.querySelector('[data-glass-slide="mark"]');
    var inkPath = root.querySelector('[data-glass-slide="ink"]');
    var checkEl = root.querySelector('[data-glass-slide="check"]');
    var checkPath = checkEl ? checkEl.querySelector("path") : null;
    if (!canvas || !track || !bed || !doneEl || !statusEl || !labelEl || !thumbEl || !discEl || !markEl || !checkEl) {
      return null;
    }

    var ctx = canvas.getContext("2d");
    var eng = getSharedWebGL2();
    var backCanvas = document.createElement("canvas");
    var backTex = eng && !eng.lost ? eng.gl.createTexture() : null;

    // Bilal GlassSlideToConfirm exact physics constants
    var SWELL = 0.12;
    var STRETCH_W = 0.2;
    var STRETCH_H = 0.12;
    var BULGE = 0.043;
    var BULGE_REACH = 1.35;
    var BULGE_SPEED = 0.8;
    var MEMBRANE = { omega: 24, zeta: 0.32 };
    var WALL_GIVE = 0.75;
    var RUBBER_TRACK = 0.78;
    var OVERFLOW = 14;
    var SQUASH_RATE = 1.15;
    var SQUASH = 0.2;
    var SQUASH_TALL = 0.6;
    var DRAW_SPRING = { omega: 13.4, zeta: 1 };
    var DISSOLVE = { omega: 36, zeta: 1 };
    var MORPH = { omega: 20, zeta: 1 };
    var HOME = { omega: 22, zeta: 0.75 };
    var POP = 0.12;
    var FLICK = { speed: 0.52, from: 0.48, window: 85 };
    var REST_CLIP = "inset(8px 0 round 999px)";
    var CHEVRON_PTS = [9.5, 5.5, 16, 12, 9.5, 18.5];
    var CHECK_PTS = [4.5, 12.75, 10.5, 18.75, 19.5, 5.25];

    function markPathFor(k) {
      var pts = [];
      for (var i = 0; i < 6; i++) {
        pts.push(lerp(CHEVRON_PTS[i], CHECK_PTS[i], k).toFixed(2));
      }
      return "M" + pts[0] + " " + pts[1] + "L" + pts[2] + " " + pts[3] + "L" + pts[4] + " " + pts[5];
    }

    var W = 320;
    var h = 60;
    var d = 52;
    var pad = 4;
    var travel = 260;
    var margin = 8;
    var state = "idle"; // "idle" | "pending" | "success"
    var input = "none"; // "none" | "drag" | "glide" | "keys"
    var locked = false;
    var arrived = false;
    var reopening = false;
    var homing = false;
    var nudged = false;
    var greeted = false;
    var bulged = false;
    var visible = true;
    var dragGoal = 0;
    var grab = 0;
    var finger = -1;
    var downX = 0;
    var downTime = 0;
    var trail = [];
    var glideProgress = 0;
    var keyVal = 0;
    var valueNow = "0";
    var glowAmt = 0;
    var glowHold = 0;

    var spX = { x: 0, v: 0 };
    var spPress = { x: 0, v: 0 };
    var spSwell = { x: 0, v: 0 };
    var spCollapse = { x: 0, v: 0 };
    var spDissolve = { x: 0, v: 0 };
    var spMorph = { x: 0, v: 0 };
    var spPopX = { x: 0, v: 0 };
    var spPopY = { x: 0, v: 0 };

    var rafId = 0;
    var lastT = 0;
    var shimmerAnims = [];
    var shimmering = false;

    // Hero Page-Bend & Radial Distortion Wave state (single shared WebGL2 context!)
    var heroSnapCanvas = document.createElement("canvas");
    var heroSnapTex = null;
    var sweepOverlay = null;
    var sweepCtx = null;
    var leanActive = false;
    var sweeping = false;
    var sweepRaf = 0;
    var sweepPhase = "idle"; // "idle" | "lean" | "beat" | "wave"
    var sweepStart = 0;
    var sweepBeatStart = 0;
    var sweepWaveStart = 0;
    var curLeanGather = 0;
    var curLeanHaze = 0;
    var sweepOrigin = { x: 200, y: 400 };
    var sweepAbove = 72;
    var sweepSpan = 600;
    var sweepDpr = 1;
    var sweepInterruptBound = false;

    function ensureHeroOverlay() {
      if (!eng || eng.lost || prefersReducedMotion() || prefersReducedTransparency()) return false;
      var vw = window.innerWidth || 1280;
      var vh = window.innerHeight || 800;
      // Full Retina DPR for razor-sharp bent Hero typography (EXACT 图2!)
      sweepDpr = Math.min(window.devicePixelRatio || 1, 2);
      var pw = Math.max(2, Math.round(vw * sweepDpr));
      var ph = Math.max(2, Math.round(vh * sweepDpr));

      if (!sweepOverlay) {
        sweepOverlay = document.createElement("canvas");
        sweepOverlay.className = "lg-sweep-overlay";
        sweepOverlay.setAttribute("data-sweep-band", "");
        sweepOverlay.setAttribute("aria-hidden", "true");
        document.body.appendChild(sweepOverlay);
        sweepCtx = sweepOverlay.getContext("2d");
      }
      if (sweepOverlay.width !== pw || sweepOverlay.height !== ph) {
        sweepOverlay.width = pw;
        sweepOverlay.height = ph;
      }
      if (!heroSnapTex) {
        heroSnapTex = eng.gl.createTexture();
      }
      if (!captureHeroSnapshot(heroSnapCanvas, sweepDpr)) return false;
      eng.uploadTexture(heroSnapTex, heroSnapCanvas, true, false);

      var box = root.getBoundingClientRect();
      sweepOrigin.x = box.right - box.height * 0.5;
      sweepOrigin.y = box.top + box.height * 0.5;
      var navEl = document.querySelector("[data-nav]");
      sweepAbove = navEl ? Math.max(0, navEl.getBoundingClientRect().bottom) : 0;
      sweepSpan = Math.min(vw, vh);
      document.documentElement.setAttribute("data-hero-bending", "");
      leanActive = true;
      return true;
    }

    function teardownSweepOverlay() {
      if (sweepRaf) {
        cancelAnimationFrame(sweepRaf);
        sweepRaf = 0;
      }
      if (sweepOverlay && sweepOverlay.parentNode) {
        sweepOverlay.parentNode.removeChild(sweepOverlay);
      }
      sweepOverlay = null;
      sweepCtx = null;
      leanActive = false;
      sweeping = false;
      sweepPhase = "idle";
      curLeanGather = 0;
      curLeanHaze = 0;
      document.documentElement.removeAttribute("data-hero-bending");
      unbindSweepInterrupt();
      setLoopActive("hero_sweep", false);
    }

    function onSweepInterrupt() {
      if (sweepPhase === "beat" || sweepPhase === "wave") {
        teardownSweepOverlay();
      }
    }
    function bindSweepInterrupt() {
      if (sweepInterruptBound) return;
      sweepInterruptBound = true;
      window.addEventListener("wheel", onSweepInterrupt, { capture: true, passive: true });
      window.addEventListener("pointerdown", onSweepInterrupt, { capture: true, passive: true });
      window.addEventListener("keydown", onSweepInterrupt, { capture: true, passive: true });
    }
    function unbindSweepInterrupt() {
      if (!sweepInterruptBound) return;
      sweepInterruptBound = false;
      window.removeEventListener("wheel", onSweepInterrupt, { capture: true });
      window.removeEventListener("pointerdown", onSweepInterrupt, { capture: true });
      window.removeEventListener("keydown", onSweepInterrupt, { capture: true });
    }

    function drawHeroLean(gather, haze) {
      if (!leanActive || !sweepOverlay || !sweepCtx || !eng || eng.lost || !heroSnapTex) return;
      var prog = eng.getProgram("hero_lean", HERO_LEAN_FS, GATHER_VS);
      if (!prog) return;
      var u = eng.getUniformMap("hero_lean", prog);
      var gl = eng.gl;
      var vw = window.innerWidth || 1280;
      var vh = window.innerHeight || 800;
      var pw = sweepOverlay.width;
      var ph = sweepOverlay.height;
      var reach = sweepSpan * 1.18;
      var scale = clamp(sweepSpan / 600, 0.45, 1.0);
      var box = root.getBoundingClientRect();

      eng.ensureSize(pw, ph);
      gl.viewport(0, 0, pw, ph);
      gl.disable(gl.BLEND);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(prog);
      eng.bindQuad(prog, "aPos");

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, heroSnapTex);
      gl.uniform1i(u.uPage, 0);

      gl.uniform2f(u.uRes, vw, vh);
      gl.uniform2f(u.uO, sweepOrigin.x, sweepOrigin.y);
      gl.uniform1f(u.uDpr, sweepDpr);
      gl.uniform1f(u.uSpan, sweepSpan);
      gl.uniform1f(u.uReach, reach);
      gl.uniform1f(u.uScale, scale);
      gl.uniform1f(u.uGather, gather);
      gl.uniform1f(u.uHaze, haze);
      gl.uniform1f(u.uAbove, sweepAbove);
      gl.uniform2f(u.uLean, 0.22, 0.52);

      // Keep the live GlassSlideToConfirm capsule + its shadow halo razor-sharp on top
      var keepPadX = 28;
      var keepPadY = 24;
      gl.uniform4f(
        u.uKeep,
        box.left + box.width * 0.5,
        box.top + box.height * 0.5,
        box.width * 0.5 + keepPadX,
        box.height * 0.5 + keepPadY
      );
      gl.uniform1f(u.uKeepR, box.height * 0.5 + keepPadY);

      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      eng.copyTo2D(sweepCtx, pw, ph);
    }

    function scrollToOverviewInstant() {
      var overview = document.getElementById("overview");
      var hero = document.querySelector("[data-hero-scene]");
      var navEl = document.querySelector("[data-nav]");
      var navH = navEl ? navEl.offsetHeight || 72 : 72;
      var targetY = 0;
      if (overview) {
        var stage = hero ? hero.closest("[data-hero-stage]") : null;
        if (stage && hero) {
          targetY = stage.getBoundingClientRect().top + (window.scrollY || 0) + hero.offsetHeight - navH + 14;
        } else {
          targetY = overview.getBoundingClientRect().top + (window.scrollY || 0) - navH + 14;
        }
      }
      targetY = Math.max(0, Math.round(targetY));

      // Force immediate reveal of Overview bar & cards so they are crisp behind the expanding wave
      if (overview) {
        var rev = overview.querySelectorAll("[data-reveal]");
        for (var i = 0; i < rev.length; i++) {
          rev[i].classList.add("is-in");
        }
      }

      var htmlEl = document.documentElement;
      var prevBehavior = htmlEl.style.scrollBehavior;
      htmlEl.style.scrollBehavior = "auto";
      window.scrollTo(0, targetY);
      htmlEl.style.scrollBehavior = prevBehavior;
      window.dispatchEvent(new Event("scroll"));
    }

    function launchOverviewSweep() {
      if (sweeping) return;
      if (prefersReducedMotion() || prefersReducedTransparency() || !eng || eng.lost) {
        // Accessible / non-WebGL clean scroll
        var overview = document.getElementById("overview");
        if (overview) {
          overview.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
        }
        return;
      }

      if (!leanActive && !ensureHeroOverlay()) {
        scrollToOverviewInstant();
        return;
      }

      sweeping = true;
      sweepPhase = "beat";
      sweepBeatStart = performance.now();
      var beatMs = 420;
      var waveMs = 1120;
      var beatFromGather = curLeanGather;
      var beatFromHaze = curLeanHaze;
      var breakGather = 1.48;
      var progWave = eng.getProgram("hero_sweep", HERO_SWEEP_FS, GATHER_VS);
      if (!progWave) {
        teardownSweepOverlay();
        scrollToOverviewInstant();
        return;
      }
      var uWave = eng.getUniformMap("hero_sweep", progWave);
      var gl = eng.gl;
      var vw = window.innerWidth || 1280;
      var vh = window.innerHeight || 800;
      var maxDist = Math.max(
        Math.hypot(sweepOrigin.x, sweepOrigin.y),
        Math.hypot(vw - sweepOrigin.x, sweepOrigin.y),
        Math.hypot(sweepOrigin.x, vh - sweepOrigin.y),
        Math.hypot(vw - sweepOrigin.x, vh - sweepOrigin.y)
      );
      var bandW = clamp(Math.min(vw, vh) * 0.165, 96, 172);
      var scale = clamp(Math.min(vw, vh) / 680, 0.72, 1.35);

      setLoopActive("hero_sweep", true);
      bindSweepInterrupt();

      function stepSweep(now) {
        sweepRaf = 0;
        if (!sweeping || !sweepOverlay || !sweepCtx || !eng || eng.lost || !heroSnapTex) {
          teardownSweepOverlay();
          return;
        }

        if (sweepPhase === "beat") {
          var bt = clamp((now - sweepBeatStart) / beatMs, 0, 1);
          var easeBt = bt * bt * (3 - 2 * bt);
          curLeanGather = lerp(beatFromGather, breakGather, easeBt);
          curLeanHaze = lerp(beatFromHaze, 1.0, easeBt);
          drawHeroLean(curLeanGather, curLeanHaze);
          if (bt >= 1) {
            // Re-capture Hero snapshot cleanly including the confirmed blue orb? No: wave bursts straight from orb!
            sweepPhase = "wave";
            sweepWaveStart = now;
            scrollToOverviewInstant();
            bindSweepInterrupt();
          }
          sweepRaf = requestAnimationFrame(stepSweep);
          return;
        }

        var since = now - sweepWaveStart;
        var k = clamp(since / waveMs, 0, 1);
        if (k >= 1) {
          teardownSweepOverlay();
          return;
        }

        var pw = sweepOverlay.width;
        var ph = sweepOverlay.height;
        // Smooth radial expansion so the circular distortion ring crosses mid-screen gracefully
        var travelK = 1 - Math.pow(1 - k, 2.0);
        var front = travelK * (maxDist + bandW * 2.0);
        var rel = Math.max(0, 1 - since / 280);
        var gNow = breakGather * rel * rel;
        var rampIn = clamp(since / 90, 0, 1);
        var fadeOut = 1 - (k > 0.66 ? Math.pow((k - 0.66) / 0.34, 1.5) : 0);
        var waveAlpha = rampIn * fadeOut;
        var edgeWindow = clamp((k - 0.1) / 0.68, 0, 1);
        var edgeAlpha = k < 0.78 ? Math.sin(edgeWindow * Math.PI) * 0.52 : 0;

        eng.ensureSize(pw, ph);
        gl.viewport(0, 0, pw, ph);
        gl.disable(gl.BLEND);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.useProgram(progWave);
        eng.bindQuad(progWave, "aPos");

        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, heroSnapTex);
        gl.uniform1i(uWave.uPage, 0);

        gl.uniform2f(uWave.uRes, vw, vh);
        gl.uniform2f(uWave.uOrigin, sweepOrigin.x, sweepOrigin.y);
        gl.uniform1f(uWave.uDpr, sweepDpr);
        gl.uniform1f(uWave.uTime, since / 1000);
        gl.uniform1f(uWave.uFront, front);
        gl.uniform1f(uWave.uBandW, bandW);
        gl.uniform1f(uWave.uGather, gNow);
        gl.uniform1f(uWave.uSpan, sweepSpan);
        gl.uniform1f(uWave.uScale, scale);
        gl.uniform1f(uWave.uAmp, 36 * scale);
        gl.uniform1f(uWave.uAberr, 7.0 * scale);
        gl.uniform1f(uWave.uSwell, 18 * scale);
        gl.uniform1f(uWave.uEdge, 20 * scale);
        gl.uniform1f(uWave.uEdgeAlpha, edgeAlpha);
        gl.uniform1f(uWave.uWaveAlpha, waveAlpha);
        gl.uniform1f(uWave.uDots, 0.5);

        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        eng.copyTo2D(sweepCtx, pw, ph);

        sweepRaf = requestAnimationFrame(stepSweep);
      }
      sweepRaf = requestAnimationFrame(stepSweep);
    }

    function syncShimmer() {
      if (!bandEl || !litEl) return;
      var txt = (litEl.textContent || "").trim();
      var spread = Math.max(44, Math.min(110, 4 * txt.length));
      var mask = "linear-gradient(90deg, transparent, #000, transparent) center / " + spread + "px 100% no-repeat";
      bandEl.style.mask = mask;
      bandEl.style.webkitMask = mask;

      var shouldRun = visible && state === "idle" && spCollapse.x < 0.25 && !prefersReducedMotion();
      if (shouldRun === shimmering) return;
      shimmering = shouldRun;
      for (var i = 0; i < shimmerAnims.length; i++) shimmerAnims[i].cancel();
      shimmerAnims = [];
      if (!shouldRun || typeof bandEl.animate !== "function") return;
      var timing = { duration: 2200, iterations: Infinity };
      shimmerAnims = [
        bandEl.animate({ transform: ["translateX(-75%)", "translateX(75%)"] }, timing),
        litEl.animate({ transform: ["translateX(75%)", "translateX(-75%)"] }, timing),
      ];
    }

    function paintSlideBackdrop(padX, padTop, padBottom, dpr) {
      if (!eng || eng.lost || !backTex) return;
      var tw = Math.max(2, Math.round((W + padX * 2) * dpr));
      var th = Math.max(2, Math.round((h + padTop + padBottom) * dpr));
      if (backCanvas.width !== tw || backCanvas.height !== th) {
        backCanvas.width = tw;
        backCanvas.height = th;
      }
      var bctx = backCanvas.getContext("2d");
      if (!bctx) return;
      bctx.save();
      bctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // Warm travertine hero ground
      bctx.fillStyle = "#F2EBE3";
      bctx.fillRect(0, 0, W + padX * 2, h + padTop + padBottom);

      // Recessed track pill bed
      var off = clamp(spCollapse.x, 0, 1) * travel;
      var trackX = padX + off;
      var trackW = Math.max(h, W - off);
      var r = h * 0.5;
      bctx.beginPath();
      bctx.roundRect(trackX, padTop, trackW, h, r);
      bctx.fillStyle = "rgba(23, 23, 23, 0.09)";
      bctx.fill();

      // Label text inside track fades cleanly by 32% drag so dragged lens stays crystal clear
      var p = clamp(spX.x / travel, 0, 1);
      var labelAlpha = clamp(1 - p * 3.1, 0, 1) * (1 - clamp(spCollapse.x * 3, 0, 1));
      if (labelAlpha > 0.03) {
        var dimSpan = root.querySelector(".lg-slide__dim");
        var txt = dimSpan ? (dimSpan.textContent || "").trim() : "";
        if (txt) {
          var cs = getComputedStyle(root);
          bctx.globalAlpha = labelAlpha;
          bctx.font = (cs.fontWeight || "500") + " " + (cs.fontSize || "15.5px") + " " + (cs.fontFamily || "sans-serif");
          bctx.fillStyle = "rgba(23, 23, 23, 0.72)";
          bctx.textAlign = "center";
          bctx.textBaseline = "middle";
          var labelCenterX = padX + h + (W - h - 12) * 0.5 + 12 * p;
          bctx.fillText(txt, labelCenterX, padTop + h * 0.5);
        }
      }
      bctx.restore();
      eng.uploadTexture(backTex, backCanvas, true, true);
    }

    function measure() {
      var rect = root.getBoundingClientRect();
      if (rect.width < 80 || rect.height < 36) return;
      W = rect.width;
      h = rect.height;
      d = thumbEl.offsetWidth || Math.max(36, h - 8);
      pad = (h - d) * 0.5;
      travel = Math.max(1, W - h);
      margin = Math.max(0, -bed.offsetTop || 8);
      if (arrived && input === "none") {
        spX.x = travel;
      }
    }

    function writeDomAndGlass() {
      var p = clamp(spX.x / travel, 0, 1);
      var c = clamp(spCollapse.x, 0, 1);
      var off = c * travel;
      var r = d * 0.5;
      var push = input === "drag" ? 0 : Math.max(0, -spX.x);
      var squash = Math.min(SQUASH, (SQUASH_RATE * push) / Math.max(d, 1));
      var shown = Math.max(spX.x, -(pad + r * squash));
      var speed = clamp(Math.abs(spX.v) / (22 * Math.max(d, 1)), 0, 1);
      var lead = Math.min(OVERFLOW, WALL_GIVE * Math.min(pad, Math.max(0, -shown)));
      var stretch = Math.min(OVERFLOW, RUBBER_TRACK * Math.max(0, shown - travel));
      var stretchX = (1 + STRETCH_W * speed) * (1 - squash) * (1 + POP * spPopX.x);
      var stretchY = (1 - STRETCH_H * speed) * (1 + SQUASH_TALL * squash) * (1 + POP * spPopY.x);

      thumbEl.style.translate = shown.toFixed(2) + "px";
      discEl.style.scale =
        Math.abs(stretchX - 1) > 0.004 || Math.abs(stretchY - 1) > 0.004
          ? stretchX.toFixed(3) + " " + stretchY.toFixed(3)
          : "";
      track.style.left = (off - lead).toFixed(2) + "px";
      track.style.right = (-stretch).toFixed(2) + "px";

      // Elastic membrane bulge around held thumb
      var amp = Math.max(0, spSwell.x) * BULGE * h * (1 + BULGE_SPEED * speed);
      var trackW = W - off + lead + stretch;
      if (amp > 0.03 && trackW - h > 1 && !prefersReducedMotion()) {
        var R = h * 0.5;
        var reach = (BULGE_REACH * d) * 0.5;
        var centre = pad + shown + r - off + lead;
        var steps = Math.max(2, Math.round((trackW - h) / 8));
        var upper = "";
        var lower = "";
        for (var i = 0; i <= steps; i++) {
          var ax = R + ((trackW - h) * i) / steps;
          var up = amp * Math.exp(-Math.pow((ax - centre) / Math.max(reach, 1), 2));
          upper += "L" + ax.toFixed(1) + " " + (margin - up).toFixed(2);
          lower = "L" + ax.toFixed(1) + " " + (margin + h + up).toFixed(2) + lower;
        }
        var sUp = amp * Math.exp(-Math.pow((R - centre) / Math.max(reach, 1), 2));
        var eUp = amp * Math.exp(-Math.pow((trackW - R - centre) / Math.max(reach, 1), 2));
        bed.style.clipPath =
          "path('M" +
          R.toFixed(1) + " " + (margin - sUp).toFixed(2) +
          upper +
          "A" + R.toFixed(1) + " " + (R + eUp).toFixed(2) + " 0 0 1 " +
          (trackW - R).toFixed(1) + " " + (margin + h + eUp).toFixed(2) +
          lower +
          "A" + R.toFixed(1) + " " + (R + sUp).toFixed(2) + " 0 0 1 " +
          R.toFixed(1) + " " + (margin - sUp).toFixed(2) + "Z')";
        bulged = true;
      } else if (bulged) {
        bed.style.clipPath = REST_CLIP;
        bulged = false;
      }

      var fade = clamp(1 - p * 3.1, 0, 1) * (1 - clamp(c * 3, 0, 1));
      labelEl.style.translate = (12 * p).toFixed(2) + "px";
      labelEl.style.opacity = fade.toFixed(3);
      var statusOp = clamp((c - 0.42) * 1.8, 0, 1);
      statusEl.style.opacity = (statusOp * statusOp * (3 - 2 * statusOp)).toFixed(3);

      var u = clamp(spDissolve.x, 0, 1);
      var k = clamp(spMorph.x, 0, 1);
      var useWebGL = Boolean(eng && !eng.lost && ctx && !prefersReducedTransparency());
      doneEl.style.opacity = useWebGL ? "0" : Math.sqrt(u).toFixed(3);
      bed.style.opacity = u > 0 ? (1 - u).toFixed(3) : "";
      markEl.style.opacity = (1 - u).toFixed(3);
      checkEl.style.opacity = u.toFixed(3);
      if (inkPath && checkPath) {
        var dStr = markPathFor(k);
        inkPath.setAttribute("d", dStr);
        checkPath.setAttribute("d", dStr);
      }

      var nowStr = String(Math.round(p * 100));
      if (nowStr !== valueNow) {
        valueNow = nowStr;
        root.setAttribute("aria-valuenow", nowStr);
      }

      // Render circular WebGL2 liquid-glass thumb
      if (useWebGL) {
        var dpr = Math.min(window.devicePixelRatio || 1, 2);
        var spill = state !== "idle" ? 32 : 0;
        var padX = Math.round(d * 0.55 + 14) + OVERFLOW + spill;
        var padTop = Math.round(d * 0.35 + 10) + spill;
        var padBottom = Math.round(d * 0.8 + 12) + spill;
        var cw = W + padX * 2;
        var ch = h + padTop + padBottom;
        var pw = Math.round(cw * dpr);
        var ph = Math.round(ch * dpr);
        if (canvas.width !== pw || canvas.height !== ph) {
          canvas.width = pw;
          canvas.height = ph;
        }
        canvas.style.left = -padX + "px";
        canvas.style.top = -padTop + "px";
        canvas.style.width = cw + "px";
        canvas.style.height = ch + "px";

        paintSlideBackdrop(padX, padTop, padBottom, dpr);

        var pc = clamp(spPress.x, 0, 1);
        var frost = 1 - pc;
        var thumbCx = padX + pad + shown + r;
        var thumbCy = padTop + h * 0.5;
        var rx = r * (1 + SWELL * clamp(spPress.x, -0.1, 1.15)) * stretchX;
        var ry = r * (1 + SWELL * clamp(spPress.x, -0.1, 1.15)) * stretchY;
        // Dissolve white frosted glass [1, 1, 1] -> rich Apple Azure-Cobalt [0.08, 0.44, 0.96] (#1470F5)
        var col = [
          lerp(1.0, 0.08, u),
          lerp(1.0, 0.44, u),
          lerp(1.0, 0.96, u),
        ];

        renderBilalGlass(ctx, pw, ph, {
          unit: dpr,
          dpr: dpr,
          cx: thumbCx,
          cy: thumbCy,
          hw: rx,
          hh: ry,
          radius: Math.min(rx, ry),
          bevel: Math.min(rx, ry) * lerp(0.45, 0.65, pc),
          textured: pc > 0.04 && u < 0.45,
          backTex: backTex,
          aroundTex: backTex,
          aroundBox: [0, 0, cw, ch],
          aroundScale: dpr,
          mirror: pc > 0.06 && u < 0.45,
          surface: [0.949, 0.922, 0.89],
          color: col,
          frost: u > 0.3 ? 0 : frost * 0.92,
          frostBlur: lerp(0.4, 3.0, frost),
          frostMix: u > 0.3 ? 0 : lerp(0.16, 0.92, frost),
          refract: lerp(4, 20, pc) * (1 - u),
          mag: 0.12 * pc * (1 - u),
          disp: 0.24 * pc * (1 - u),
          rim: lerp(0.48, 0.64, Math.max(pc, u)),
          fresnel: lerp(0.28, 0.4, Math.max(pc, u)),
          caustic: 0.16,
          inner: lerp(0.08, 0.16, Math.max(pc, u)),
          topRefl: lerp(0.18, 0.28, Math.max(pc, u)),
          topBase: 0.02,
          edgeClear: pc * 0.2,
          saturation: 1.25,
          borderColor: u > 0.4 ? [0.65, 0.86, 1] : [1, 1, 1],
          borderWidth: 0.85,
          borderAlpha: u > 0.4 ? 0.34 : lerp(0.6, 0.38, pc),
          shadow: lerp(0.09, 0.14, pc),
          shadowSoft: lerp(8, 13, pc),
          shadowOffset: lerp(2.5, 6, pc),
          glow: [0, 0, Math.max(26, d * 1.25), glowAmt],
        });
        root.setAttribute("data-glass-moving", "");
      } else {
        root.removeAttribute("data-glass-moving");
      }

      // Live Page-Bend coupling ONLY while actively dragging/gliding/un-bending from idle (never during post-sweep reset or after confirm!)
      if (state === "idle" && !reopening && !homing && !sweeping && !prefersReducedMotion() && !prefersReducedTransparency()) {
        if (p > 0.015 && (input !== "none" || locked || leanActive)) {
          if (!leanActive) ensureHeroOverlay();
          if (leanActive) {
            curLeanGather = 0.78 * Math.pow(p, 1.5);
            curLeanHaze = 0.9 * Math.pow(p, 1.4);
            drawHeroLean(curLeanGather, curLeanHaze);
          }
        } else if (leanActive && input === "none" && !locked && p <= 0.015) {
          teardownSweepOverlay();
        }
      }
    }

    function commitSlide() {
      if (locked) return;
      locked = true;
      input = "none";
      root.style.cursor = "";
      nudged = true;
    }

    function triggerConfirm() {
      state = "pending";
      root.setAttribute("data-state", "pending");
      syncShimmer();
      // Immediately promote to confirmed visual state once track collapses, then launch Distortion Wave!
      setTimeout(function () {
        if (!locked) return;
        state = "success";
        root.setAttribute("data-state", "success");
        schedule();
        launchOverviewSweep();
      }, 140);
    }

    function resetSlide() {
      if (state === "idle" && !locked && !arrived && spX.x < 1) return;
      teardownSweepOverlay();
      state = "idle";
      root.setAttribute("data-state", "idle");
      locked = false;
      arrived = false;
      reopening = false;
      homing = false;
      greeted = false;
      input = "none";
      spX.x = 0; spX.v = 0;
      spPress.x = 0; spPress.v = 0;
      spSwell.x = 0; spSwell.v = 0;
      spCollapse.x = 0; spCollapse.v = 0;
      spDissolve.x = 0; spDissolve.v = 0;
      spMorph.x = 0; spMorph.v = 0;
      spPopX.x = 0; spPopX.v = 0;
      spPopY.x = 0; spPopY.v = 0;
      glowAmt = 0; glowHold = 0;
      writeDomAndGlass();
      syncShimmer();
    }

    function tick(now) {
      rafId = 0;
      var dt = lastT ? Math.min(0.05, (now - lastT) / 1000) : 0.016;
      lastT = now;
      var still = prefersReducedMotion();

      var goal = locked ? travel : 0;
      if (input === "drag") {
        goal = dragGoal < 0 ? (pad * dragGoal) / (d * 0.5 - dragGoal) : Math.min(dragGoal, travel);
      } else if (input === "glide") {
        glideProgress = still ? 1 : Math.min(1, glideProgress + dt / 0.42);
        var eg = glideProgress * glideProgress * (3 - 2 * glideProgress);
        goal = eg * travel;
        if (glideProgress >= 1) commitSlide();
      } else if (input === "keys") {
        goal = keyVal * travel;
      }

      var moving = false;
      if (still) {
        spX.x = goal;
        spX.v = 0;
        spPress.x = spPress.v = 0;
        spSwell.x = spSwell.v = 0;
      } else {
        var following = input === "drag" || input === "glide";
        if (input !== "none") homing = false;
        var a = stepSpring(spX, goal, following ? SPRINGS.drag : homing ? HOME : SPRINGS.slide, dt);
        if (!a) homing = false;
        var lensOpen = following || Math.abs(spX.x - goal) > d * 0.06;
        var b = stepSpring(spPress, lensOpen ? 1 : 0, SPRINGS.press, dt);
        var e = stepSpring(spSwell, following ? 1 : 0, MEMBRANE, dt);
        moving = a || b || e;
      }

      if (locked && !arrived && !reopening && Math.abs(spX.x - travel) <= Math.max(4, d * 0.08)) {
        arrived = true;
        triggerConfirm();
      }

      var collapseTarget = arrived ? 1 : 0;
      var closing = still
        ? ((spCollapse.x = collapseTarget), (spCollapse.v = 0), false)
        : stepSpring(spCollapse, collapseTarget, DRAW_SPRING, dt);

      var freed = false;
      if (reopening && spCollapse.x <= 0.1) {
        reopening = false;
        locked = false;
        freed = true;
        homing = true;
      }

      var confirmed = state === "success" && input === "none" && spCollapse.x > 0.72;
      if (confirmed && !greeted && !still) {
        spPopX.v += 22;
        spPopY.v += 15;
        glowAmt = 0.65;
        glowHold = 0.06;
      }
      greeted = confirmed;

      var dissolveTarget = confirmed ? 1 : 0;
      var morphTarget = confirmed ? 1 : 0;
      var marking = false;
      if (still) {
        spDissolve.x = dissolveTarget;
        spMorph.x = morphTarget;
        spPopX.x = spPopY.x = 0;
        spDissolve.v = spMorph.v = spPopX.v = spPopY.v = 0;
      } else {
        var m1 = stepSpring(spDissolve, dissolveTarget, DISSOLVE, dt);
        var m2 = stepSpring(spMorph, morphTarget, MORPH, dt);
        var m3 = stepSpring(spPopX, 0, SPRINGS.hoverX, dt);
        var m4 = stepSpring(spPopY, 0, SPRINGS.hoverY, dt);
        marking = m1 || m2 || m3 || m4;
      }

      if (glowAmt > 0.005) {
        if (glowHold > 0) glowHold = Math.max(0, glowHold - dt);
        else glowAmt *= Math.exp(-9 * dt);
        if (glowAmt <= 0.005) glowAmt = 0;
      }

      writeDomAndGlass();
      syncShimmer();

      if (!still && (moving || closing || marking || freed || glowAmt > 0 || input === "glide")) {
        rafId = requestAnimationFrame(tick);
      } else {
        lastT = 0;
        setLoopActive("hero_slide", false);
      }
    }

    function schedule() {
      if (prefersReducedMotion()) {
        tick(performance.now());
        return;
      }
      if (!rafId) {
        lastT = 0;
        setLoopActive("hero_slide", true);
        rafId = requestAnimationFrame(tick);
      }
    }

    function localX(ev) {
      return ev.clientX - root.getBoundingClientRect().left;
    }

    var downAtRest = false;
    root.addEventListener("pointerdown", function (e) {
      if (e.button !== 0 || locked || state !== "idle") return;
      var at = localX(e);
      var left = pad + spX.x;
      downX = e.clientX;
      downTime = performance.now();
      downAtRest = spX.x < 12;
      nudged = true;
      // Only grabbing the thumb (or starting a drag from rest) begins a drag; never auto-glide on mousedown
      if (at >= left - 20 && at <= left + d + 24) {
        input = "drag";
        finger = e.pointerId;
        grab = at - spX.x;
        dragGoal = spX.x;
        trail = [{ x: spX.x, t: e.timeStamp }];
        try { root.setPointerCapture(e.pointerId); } catch (_) {}
        root.style.cursor = "grabbing";
        schedule();
      } else if (downAtRest) {
        // Track click candidate: wait for clean pointerup before deciding to glide
        input = "drag";
        finger = e.pointerId;
        grab = at;
        dragGoal = 0;
        trail = [{ x: 0, t: e.timeStamp }];
        try { root.setPointerCapture(e.pointerId); } catch (_) {}
        schedule();
      }
    });

    root.addEventListener("pointermove", function (e) {
      if (input !== "drag" || e.pointerId !== finger) return;
      dragGoal = localX(e) - grab;
      var t = e.timeStamp;
      trail.push({ x: dragGoal, t: t });
      while (trail.length > 2 && t - trail[0].t > FLICK.window) trail.shift();
      if (dragGoal >= travel) commitSlide();
      schedule();
    });

    function onPointerEnd(e) {
      if (input !== "drag" || e.pointerId !== finger) return;
      finger = -1;
      root.style.cursor = "";
      var elapsed = performance.now() - downTime;
      var moved = Math.abs(e.clientX - downX);
      var way = clamp(dragGoal, 0, travel) / travel;
      var first = trail[0];
      var speed =
        first && e.timeStamp - first.t > 0 && e.timeStamp - first.t <= FLICK.window * 2
          ? (dragGoal - first.x) / (e.timeStamp - first.t)
          : 0;
      trail = [];

      if (e.type === "pointerup" && downAtRest && moved < 6 && elapsed < 260) {
        // Deliberate stationary click from rest: glide smoothly to explore!
        input = "glide";
        glideProgress = clamp(spX.x / travel, 0, 1);
      } else if (e.type === "pointerup" && (way >= 0.86 || (way >= FLICK.from && speed >= FLICK.speed))) {
        commitSlide();
      } else {
        input = "none";
      }
      schedule();
    }
    root.addEventListener("pointerup", onPointerEnd);
    root.addEventListener("pointercancel", onPointerEnd);

    root.addEventListener("keydown", function (e) {
      var k = e.key;
      var handled =
        k === "Enter" ||
        k === " " ||
        k === "End" ||
        k === "Home" ||
        k === "ArrowRight" ||
        k === "ArrowLeft" ||
        k === "ArrowUp" ||
        k === "ArrowDown";
      if (!handled) return;
      e.preventDefault();
      if (locked || state !== "idle") return;
      if (k === "Enter" || k === " " || k === "End") {
        nudged = true;
        input = "glide";
        glideProgress = clamp(spX.x / travel, 0, 1);
        schedule();
        return;
      }
      var delta = k === "ArrowRight" || k === "ArrowUp" ? 0.14 : k === "ArrowLeft" || k === "ArrowDown" ? -0.14 : 0;
      if (delta || k === "Home") {
        nudged = true;
        keyVal = k === "Home" ? 0 : clamp((input === "keys" ? keyVal : 0) + delta, 0, 1);
        input = "keys";
        if (keyVal >= 0.96) commitSlide();
        else if (keyVal <= 0.01) input = "none";
        schedule();
      }
    });

    // Reset slider gracefully when user scrolls back up to the Hero
    window.addEventListener(
      "scroll",
      function () {
        if (!sweeping && state !== "idle" && (window.scrollY || 0) < 48) {
          resetSlide();
        }
      },
      { passive: true }
    );

    if (typeof IntersectionObserver === "function") {
      new IntersectionObserver(function (entries) {
        visible = Boolean(entries[0] && entries[0].isIntersecting);
        syncShimmer();
      }).observe(root);
    }

    if (typeof ResizeObserver === "function") {
      new ResizeObserver(function () {
        measure();
        writeDomAndGlass();
      }).observe(root);
    }

    window.addEventListener("theodic:langchange", function () {
      requestAnimationFrame(function () {
        measure();
        syncShimmer();
        writeDomAndGlass();
      });
    });

    if (eng) {
      eng.onContextEvent({
        onLost: function () {
          teardownSweepOverlay();
          writeDomAndGlass();
        },
        onRestored: function () {
          backTex = eng.gl.createTexture();
          heroSnapTex = null;
          measure();
          writeDomAndGlass();
        },
      });
    }

    // Subtle battery-friendly idle nudge (up to 3 gentle nudges until interacted with)
    var nudgeCount = 0;
    var nudgeTimer = setInterval(function () {
      if (nudged || nudgeCount >= 3) {
        clearInterval(nudgeTimer);
        return;
      }
      if (!visible || locked || state !== "idle" || input !== "none" || prefersReducedMotion() || document.hidden) {
        return;
      }
      nudgeCount++;
      spX.v = 6.8 * d;
      schedule();
    }, 6500);

    measure();
    writeDomAndGlass();
    syncShimmer();

    heroSlideApi = {
      trigger: function () {
        if (locked || state !== "idle") return false;
        nudged = true;
        input = "glide";
        glideProgress = 0;
        schedule();
        return true;
      },
      reset: resetSlide,
      getState: function () {
        return { state: state, sweeping: sweeping, leanActive: leanActive, valueNow: valueNow };
      },
    };
    return heroSlideApi;
  }

  function copyText(str) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      navigator.clipboard.writeText(str).catch(function () {});
    }
  }

  /* =========================================================================
     12. Wire Signature Controls & Surfaces on theodic-website
     ========================================================================= */
  function initAllSurfaces() {
    // A. Real-DOM-refracting GlassLens Tracks (Nav, Language Switcher, 5-Stage Pipeline)
    var navTrack = document.querySelector('[data-glass-track="nav"]');
    var langTrack = document.querySelector('[data-glass-track="lang"]');
    var pipeTrack = document.querySelector('[data-glass-track="pipeline"]');
    if (navTrack) attachGlassTrack(navTrack, "nav");
    if (langTrack) attachGlassTrack(langTrack, "lang");
    if (pipeTrack) attachGlassTrack(pipeTrack, "pipeline");

    // B. Navbar CTA (calm tinted glass, no pull drift)
    var navCta = document.querySelector(".nav__cta-desktop");
    if (navCta) {
      attachGlassButton(navCta, {
        id: "nav_cta",
        material: "tinted",
        pull: false,
        darkSurface: false,
        navThemeAware: true,
      });
    }

    // C. #overview .hero__actions (COHESION group: primary tinted + 2 clear glass buttons refracting dark stage)
    var overviewGroup = [];
    cohesionGroups.push(overviewGroup);
    var overviewBtns = document.querySelectorAll("#overview .hero__actions .btn");
    for (var i = 0; i < overviewBtns.length; i++) {
      var b = overviewBtns[i];
      var isPrimary = b.classList.contains("btn--light");
      attachGlassButton(b, {
        id: "overview_" + i,
        material: isPrimary ? "tinted" : "clear",
        tone: isPrimary ? "alabaster" : undefined,
        pull: true,
        darkSurface: true,
        group: overviewGroup,
      });
    }

    // D. #contact Primary Obsidian Pill CTA (harmonized unified 52px pill paired with Stone Sandbox pill)
    var contactMail = document.querySelector('#contact a[href^="mailto:hello@theodic.com"]');
    var contactGroup = [];
    cohesionGroups.push(contactGroup);
    if (contactMail && !contactMail.getAttribute("data-lg-action")) {
      contactMail.setAttribute("data-lg-action", "true");
      var actionInst = attachGlassButton(contactMail, {
        id: "contact_action",
        material: "tinted",
        tone: "obsidian",
        pull: true,
        darkSurface: false,
        actionDroplet: false,
        group: contactGroup,
      });

      contactMail.addEventListener("click", function () {
        copyText("hello@theodic.com");
        if (actionInst) actionInst.pulse();
        var pack = TOAST_COPY[getLang()] || TOAST_COPY.en;
        showGlassToast({
          tone: "success",
          title: pack.mailTitle,
          description: pack.mailDesc,
        });
      });
    }

    // E. #contact Sandbox CTA (harmonious warm architectural stone-pill beside Obsidian ActionButton)
    var contactSandbox = document.querySelector('#contact .cta__actions .btn--outline-dark');
    if (contactSandbox) {
      attachGlassButton(contactSandbox, {
        id: "contact_sandbox",
        material: "tinted",
        tone: "stone-pill",
        pull: true,
        darkSurface: false,
        group: contactGroup,
      });
    }

    // E2. Hero Slide-to-Explore Launch Control (GlassSlideToConfirm + pullPage bend + distortion wave)
    var heroSlide = document.querySelector("[data-hero-slide]");
    if (heroSlide) {
      attachHeroSlideToConfirm(heroSlide);
    }

    // F. Utility Controls (Marquee toggle, Pipeline toggle, Graph Reset)
    var utilControls = document.querySelectorAll("[data-marquee-toggle], [data-pipe-toggle], [data-graph-reset]");
    for (var j = 0; j < utilControls.length; j++) {
      var uBtn = utilControls[j];
      var isDarkUtil = Boolean(uBtn.closest(".tile__vis--interactive"));
      attachGlassButton(uBtn, {
        id: "util_" + j,
        material: "clear",
        pull: true,
        darkSurface: isDarkUtil,
      });
    }

    // G. Radial Rim-Bending GlassCards (.cta__inner & .outcomes .metric inner back-plane — zero 3D flattening!)
    var ctaInner = document.querySelector("#contact .cta__inner");
    if (ctaInner) {
      attachGlassCard(ctaInner, { dark: false, tint: 0.8, blur: 6.5 });
    }
    var metrics = document.querySelectorAll(".outcomes .metric");
    for (var m = 0; m < metrics.length; m++) {
      attachGlassCard(metrics[m], { dark: true, tint: 0.62, blur: 4.5, preserve3d: true, liveOnHover: true });
    }

    // H. Wire GlassToaster triggers on Sandbox links & Graph Reset button
    document.querySelectorAll('a[href*="aios-demo.hk-demo.workers.dev"]').forEach(function (link) {
      link.addEventListener("click", function () {
        var pack = TOAST_COPY[getLang()] || TOAST_COPY.en;
        showGlassToast({
          tone: "info",
          title: pack.sandboxTitle,
          description: pack.sandboxDesc,
          actionLabel: pack.copyUrl,
          onAction: function () {
            copyText("https://aios-demo.hk-demo.workers.dev");
            showGlassToast({ tone: "success", title: pack.copied, description: "https://aios-demo.hk-demo.workers.dev", duration: 2200 });
          },
        });
      });
    });

    var resetBtn = document.querySelector("[data-graph-reset]");
    if (resetBtn) {
      resetBtn.addEventListener("click", function () {
        var pack = TOAST_COPY[getLang()] || TOAST_COPY.en;
        showGlassToast({
          tone: "info",
          title: pack.resetTitle,
          description: pack.resetDesc,
          duration: 2800,
        });
      });
    }

    // I. Wrap text-only background-painted chips, nav links, and non-WebGL fallback buttons
    //    in .lg-btn__label so locale transitions fade only the text (never blinking the chip/pill surface
    //    or translating the nav <a> rect measured by attachGlassTrack!).
    var surfaceLabels = document.querySelectorAll(
      ".tag[data-i18n], .nav__links a[data-i18n], .btn[data-i18n]:not(.lg-btn)"
    );
    for (var sIdx = 0; sIdx < surfaceLabels.length; sIdx++) {
      var sl = surfaceLabels[sIdx];
      if (sl.children.length === 0 && !sl.querySelector(":scope > .lg-btn__label")) {
        var innerSpan = document.createElement("span");
        innerSpan.className = "lg-btn__label";
        while (sl.firstChild) innerSpan.appendChild(sl.firstChild);
        sl.appendChild(innerSpan);
      }
    }
  }

  window.TheodicGlass = {
    getSharedWebGL2: getSharedWebGL2,
    attachGlassTrack: attachGlassTrack,
    attachBilalSpecimenLens: attachBilalSpecimenLens,
    sweepLanguage: sweepLanguage,
    getPendingLang: getPendingLang,
    gatherPageAt: gatherPageAt,
    toast: showGlassToast,
    triggerHeroSweep: function () { return heroSlideApi ? heroSlideApi.trigger() : false; },
    resetHeroSlide: function () { if (heroSlideApi) heroSlideApi.reset(); },
    getHeroSlideState: function () { return heroSlideApi ? heroSlideApi.getState() : null; },
    initAll: initAllSurfaces,
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initAllSurfaces, { once: true });
  } else {
    initAllSurfaces();
  }
})();
