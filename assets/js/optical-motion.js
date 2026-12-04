/* Theodic — Optical Shaders & Continuity Physics Engine
   Zero-dependency WebGL2 + Canvas2D motion primitives engineered for zero jank,
   off-screen rAF hibernation, and full reduced-motion accessibility:
   1. WebGL2 Liquid Glass Lens (sdRoundBox SDF, gradient refraction, 1.12/1.00/0.88 dispersion, dual Fresnel rims, soft shadow)
   2. WebGL2 Fluted Ribbed Glass Curtain (cos(phase * 2π) horizontal refraction + vertical soft-focus + ridge glints)
   3. Elastic Node-Graph Cubic Bézier Wires (locked horizontal control spans + parametric sin(u*π) faded pulses)
   4. 7x7 Optical Color Loupe (7x7 pixel sampler, 1px grid, B/W center reticle, live monospace Hex capsule)
   5. 3-Plane Spatial Depth Cards (900px perspective, preserve-3d, 0px / 34px / 56px + inverse mid-layer shadow)
   6. Magnetic Dot-Matrix Vector Field (Gaussian outward unit-vector push + radius magnification + sky-blue shift)
*/
(function () {
  "use strict";

  var TAU = Math.PI * 2;
  var reducedMotionQuery =
    typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)")
      : null;

  function prefersReducedMotion() {
    return Boolean(reducedMotionQuery && reducedMotionQuery.matches);
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function getLang() {
    var lang = document.documentElement.lang || "en";
    if (lang === "zh-HK" || lang === "zh-CN") return lang;
    return "en";
  }

  /* =========================================================================
     0. Visibility, Viewport & Idle Activity Registry
     ========================================================================= */
  var fontRedrawCallbacks = [];
  var reducedMotionCallbacks = [];
  var activeMap = {};
  var motionStats = { activeLoops: 0, webgl2Contexts: 0, activeNames: [] };
  window.__THEODIC_MOTION__ = motionStats;

  function setLoopActive(name, on) {
    if (on) activeMap[name] = true;
    else delete activeMap[name];
    var keys = Object.keys(activeMap);
    motionStats.activeNames = keys;
    motionStats.activeLoops = keys.length;
  }

  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(function () {
      for (var i = 0; i < fontRedrawCallbacks.length; i++) {
        fontRedrawCallbacks[i]();
      }
    });
  }

  if (reducedMotionQuery && typeof reducedMotionQuery.addEventListener === "function") {
    reducedMotionQuery.addEventListener("change", function () {
      for (var i = 0; i < reducedMotionCallbacks.length; i++) {
        reducedMotionCallbacks[i]();
      }
    });
  }

  function watchVisibility(el, onState) {
    var visible = true;
    var tabVisible = document.visibilityState !== "hidden";

    function notify() {
      onState(visible && tabVisible);
    }

    var io = null;
    if (typeof IntersectionObserver === "function" && el) {
      io = new IntersectionObserver(
        function (entries) {
          for (var i = 0; i < entries.length; i++) {
            if (entries[i].target === el) {
              visible = entries[i].isIntersecting;
              notify();
            }
          }
        },
        { rootMargin: "120px" }
      );
      io.observe(el);
    }

    if (el && "oncontentvisibilityautostatechange" in el) {
      el.addEventListener("contentvisibilityautostatechange", function (ev) {
        visible = !ev.skipped;
        notify();
      });
    }

    function onDocVis() {
      tabVisible = document.visibilityState !== "hidden";
      notify();
    }
    document.addEventListener("visibilitychange", onDocVis);

    notify();
    return function cleanup() {
      if (io) io.disconnect();
      document.removeEventListener("visibilitychange", onDocVis);
    };
  }

  /* =========================================================================
     Shared Offscreen WebGL2 Engine (1 context across Lens, Fluted & Pill)
     ========================================================================= */
  var QUAD_VS =
    "#version 300 es\n" +
    "in vec2 a_pos;\n" +
    "out vec2 v_uv;\n" +
    "void main() {\n" +
    "  v_uv = a_pos * 0.5 + 0.5;\n" +
    "  gl_Position = vec4(a_pos, 0.0, 1.0);\n" +
    "}\n";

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

  function createProgram(gl, vsSrc, fsSrc) {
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

  function uploadCanvasTexture(gl, tex, srcCanvas) {
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      srcCanvas
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  var sharedEngine = null;
  var contextEventHandlers = [];

  function initSharedQuad(gl) {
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

  function getSharedWebGL2() {
    if (sharedEngine) return sharedEngine.lost ? null : sharedEngine;
    var offCanvas = document.createElement("canvas");
    offCanvas.width = 2;
    offCanvas.height = 2;
    var gl = null;
    try {
      gl = offCanvas.getContext("webgl2", {
        alpha: true,
        premultipliedAlpha: true,
        antialias: false
      });
    } catch (_e) {
      gl = null;
    }
    if (!gl) return null;

    motionStats.webgl2Contexts = 1;
    var state = {
      canvas: offCanvas,
      gl: gl,
      quadBuf: initSharedQuad(gl),
      programs: {},
      lost: false,
      ensureSize: function (w, h) {
        if (offCanvas.width < w || offCanvas.height < h) {
          offCanvas.width = Math.max(offCanvas.width, w);
          offCanvas.height = Math.max(offCanvas.height, h);
        }
      },
      getProgram: function (key, fsSrc) {
        if (state.lost || !state.gl) return null;
        if (state.programs[key]) return state.programs[key];
        var prog = createProgram(state.gl, QUAD_VS, fsSrc);
        if (!prog) return null;
        state.programs[key] = prog;
        return prog;
      },
      bindQuad: function (prog) {
        var loc = state.gl.getAttribLocation(prog, "a_pos");
        state.gl.bindBuffer(state.gl.ARRAY_BUFFER, state.quadBuf);
        state.gl.enableVertexAttribArray(loc);
        state.gl.vertexAttribPointer(loc, 2, state.gl.FLOAT, false, 0, 0);
      },
      copyTo2D: function (destCtx, w, h) {
        destCtx.save();
        destCtx.setTransform(1, 0, 0, 1, 0, 0);
        destCtx.clearRect(0, 0, w, h);
        destCtx.drawImage(
          offCanvas,
          0,
          offCanvas.height - h,
          w,
          h,
          0,
          0,
          w,
          h
        );
        destCtx.restore();
      }
    };

    offCanvas.addEventListener("webglcontextlost", function (ev) {
      ev.preventDefault();
      state.lost = true;
      state.programs = {};
      motionStats.webgl2Contexts = 0;
      for (var i = 0; i < contextEventHandlers.length; i++) {
        if (contextEventHandlers[i].onLost) contextEventHandlers[i].onLost();
      }
    });

    offCanvas.addEventListener("webglcontextrestored", function () {
      state.lost = false;
      state.programs = {};
      state.quadBuf = initSharedQuad(gl);
      motionStats.webgl2Contexts = 1;
      for (var i = 0; i < contextEventHandlers.length; i++) {
        if (contextEventHandlers[i].onRestored) contextEventHandlers[i].onRestored();
      }
    });

    sharedEngine = state;
    return state;
  }

  /* =========================================================================
     High-DPI Crisp Editorial Backdrop Painters for Optical Specimens
     ========================================================================= */
  function paintGlassBackdrop(canvas, w, h, dpr) {
    canvas.width = Math.max(2, Math.round(w * dpr));
    canvas.height = Math.max(2, Math.round(h * dpr));
    var ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.save();
    ctx.scale(dpr, dpr);

    // Rich crisp light alabaster surface with obsidian editorial type + Cobalt bar accents
    ctx.fillStyle = "#FAF8F5";
    ctx.fillRect(0, 0, w, h);

    // Fine architectural grid lines for maximum refractive distortion visibility
    ctx.strokeStyle = "rgba(23, 23, 23, 0.08)";
    ctx.lineWidth = 1;
    var step = 22;
    for (var gx = step; gx < w; gx += step) {
      ctx.beginPath();
      ctx.moveTo(gx + 0.5, 0);
      ctx.lineTo(gx + 0.5, h);
      ctx.stroke();
    }
    for (var gy = step; gy < h; gy += step) {
      ctx.beginPath();
      ctx.moveTo(0, gy + 0.5);
      ctx.lineTo(w, gy + 0.5);
      ctx.stroke();
    }

    // Vibrant cobalt & amber optical bars on left/right so 1.12 / 1.00 / 0.88 dispersion gleams clearly
    var grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, "#1B4F9C");
    grad.addColorStop(0.5, "#0EA5E9");
    grad.addColorStop(1, "#B87412");
    ctx.fillStyle = grad;
    ctx.fillRect(14, 14, 4, h - 28);

    var lang = getLang();
    var headline =
      lang === "zh-HK"
        ? "確定性簽批邊界 · SOUL.md"
        : lang === "zh-CN"
          ? "确定性签批边界 · SOUL.md"
          : "SOUL.md · Governed Dispatch";
    var rows =
      lang === "zh-HK"
        ? [
            "PLAN_DIGEST  sha256:0869be8f...161c",
            "RLS_ISOLATE  51 tables FORCE POLICY",
            "OUTBOX_LOCK  RESERVED -> SUCCEEDED",
            "ZONE_1_2     Untrusted MEMORY sandbox"
          ]
        : lang === "zh-CN"
          ? [
            "PLAN_DIGEST  sha256:0869be8f...161c",
            "RLS_ISOLATE  51 tables FORCE POLICY",
            "OUTBOX_LOCK  RESERVED -> SUCCEEDED",
            "ZONE_1_2     Untrusted MEMORY sandbox"
          ]
          : [
            "PLAN_DIGEST  sha256:0869be8f...161c",
            "RLS_ISOLATE  51 tables FORCE POLICY",
            "OUTBOX_LOCK  RESERVED -> SUCCEEDED",
            "ZONE_1_2     Untrusted MEMORY sandbox"
          ];

    ctx.fillStyle = "#1B4F9C";
    ctx.font = "600 10px 'JetBrains Mono', monospace";
    ctx.fillText("THEODIC // OPTICAL REFRACTION SPECIMEN", 28, 30);

    ctx.fillStyle = "#171717";
    ctx.font = "600 18px 'Outfit', 'Inter', sans-serif";
    ctx.fillText(headline, 28, 56);

    for (var i = 0; i < rows.length; i++) {
      var ry = 82 + i * 28;
      ctx.fillStyle = i === 2 ? "rgba(30, 111, 78, 0.12)" : "rgba(27, 79, 156, 0.08)";
      ctx.fillRect(28, ry - 14, Math.max(40, w - 48), 20);
      ctx.fillStyle = i === 2 ? "#1E6F4E" : "#171717";
      ctx.font = "500 11.5px 'JetBrains Mono', monospace";
      ctx.fillText(rows[i], 34, ry);
    }

    // High-contrast circular calibration rings near bottom-right
    var cx = w - 44;
    var cy = h - 38;
    ctx.strokeStyle = "#1B4F9C";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(cx, cy, 18, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = "#0EA5E9";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 10, 0, TAU);
    ctx.stroke();

    ctx.restore();
  }

  function paintFlutedBackdrop(canvas, w, h, dpr) {
    canvas.width = Math.max(2, Math.round(w * dpr));
    canvas.height = Math.max(2, Math.round(h * dpr));
    var ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.save();
    ctx.scale(dpr, dpr);

    // Rich dark obsidian editorial slab so fluted vertical refraction slices + specular ridges stand out dramatically
    var bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, "#121210");
    bg.addColorStop(1, "#191815");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Vertical luminance stripes behind the typography to showcase cos(phase*2π) slicing
    ctx.fillStyle = "rgba(110, 163, 242, 0.14)";
    ctx.fillRect(w * 0.56, 16, 46, h - 32);
    ctx.fillStyle = "rgba(56, 189, 248, 0.22)";
    ctx.fillRect(w * 0.72, 24, 18, h - 48);
    ctx.fillStyle = "rgba(247, 244, 238, 0.10)";
    ctx.fillRect(w * 0.84, 16, 26, h - 32);

    var lang = getLang();
    var title =
      lang === "zh-HK"
        ? "未遮罩銳利正文 / 長虹玻璃折射"
        : lang === "zh-CN"
          ? "未遮罩锐利正文 / 长虹玻璃折射"
          : "Sharp Policy Core / Fluted Privacy Veil";
    var lines =
      lang === "zh-HK"
        ? [
            "403 SYSTEM_POLICY_IMMUTABLE  [SOUL.md 鎖定]",
            "PLAN_DIGEST: 0869be8f7a44...9c10  TTL 900s",
            "OUTBOX_STATE: RESERVED -> SUCCEEDED (1 row)",
            "ZONE_1_2: Untrusted XML isolated memory",
            "AUDIT_SEAL: Ed25519 + AES-256-GCM verified"
          ]
        : lang === "zh-CN"
          ? [
            "403 SYSTEM_POLICY_IMMUTABLE  [SOUL.md 锁定]",
            "PLAN_DIGEST: 0869be8f7a44...9c10  TTL 900s",
            "OUTBOX_STATE: RESERVED -> SUCCEEDED (1 row)",
            "ZONE_1_2: Untrusted XML isolated memory",
            "AUDIT_SEAL: Ed25519 + AES-256-GCM verified"
          ]
          : [
            "403 SYSTEM_POLICY_IMMUTABLE  [SOUL.md sealed]",
            "PLAN_DIGEST: 0869be8f7a44...9c10  TTL 900s",
            "OUTBOX_STATE: RESERVED -> SUCCEEDED (1 row)",
            "ZONE_1_2: Untrusted XML isolated memory",
            "AUDIT_SEAL: Ed25519 + AES-256-GCM verified"
          ];

    ctx.fillStyle = "#6EA3F2";
    ctx.font = "600 10px 'JetBrains Mono', monospace";
    ctx.fillText("FLUTED CURTAIN // COS(PHASE * 2PI) OPTICS", 20, 26);

    ctx.fillStyle = "#F7F4EE";
    ctx.font = "600 16px 'Outfit', 'Inter', sans-serif";
    ctx.fillText(title, 20, 52);

    for (var i = 0; i < lines.length; i++) {
      var y = 80 + i * 24;
      ctx.fillStyle = i === 0 ? "#7DD3FC" : i === 2 ? "#6EE7B7" : "#D6D0C6";
      ctx.font = "500 11px 'JetBrains Mono', monospace";
      ctx.fillText(lines[i], 20, y);
    }

    ctx.restore();
  }

  /* =========================================================================
     1. True WebGL2 Liquid Glass Lens (sdRoundBox + Gradient + RGB 1.12/1.00/0.88 + Dual Fresnel + Shadow)
     ========================================================================= */
  var LIQUID_GLASS_FS =
    "#version 300 es\n" +
    "precision highp float;\n" +
    "in vec2 v_uv;\n" +
    "out vec4 fragColor;\n" +
    "uniform sampler2D u_bg;\n" +
    "uniform vec2 u_res;\n" +
    "uniform vec2 u_lensPos;\n" + // lens center in px
    "uniform vec2 u_lensHalf;\n" + // half width, half height in px
    "uniform float u_lensRadius;\n" +
    "uniform float u_dpr;\n" +
    "\n" +
    "float sdRoundBox(vec2 p, vec2 b, float r) {\n" +
    "  vec2 q = abs(p) - b + r;\n" +
    "  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;\n" +
    "}\n" +
    "\n" +
    "vec2 calcNormal(vec2 p, vec2 b, float r) {\n" +
    "  float e = 1.25 * u_dpr;\n" +
    "  vec2 grad = vec2(\n" +
    "    sdRoundBox(p + vec2(e, 0.0), b, r) - sdRoundBox(p - vec2(e, 0.0), b, r),\n" +
    "    sdRoundBox(p + vec2(0.0, e), b, r) - sdRoundBox(p - vec2(0.0, e), b, r)\n" +
    "  );\n" +
    "  float l = length(grad);\n" +
    "  return l > 1e-5 ? grad / l : vec2(0.0);\n" +
    "}\n" +
    "\n" +
    "void main() {\n" +
    "  vec2 px = vec2(v_uv.x * u_res.x, (1.0 - v_uv.y) * u_res.y);\n" +
    "  vec2 p = px - u_lensPos;\n" +
    "  float d = sdRoundBox(p, u_lensHalf, u_lensRadius);\n" +
    "\n" +
    "  // Crisp background outside lens with soft offset drop shadow\n" +
    "  vec2 shadowOffset = vec2(4.0, 9.0) * u_dpr;\n" +
    "  float dShadow = sdRoundBox(p - shadowOffset, u_lensHalf, u_lensRadius);\n" +
    "  float shadowAlpha = (1.0 - smoothstep(-2.0 * u_dpr, 20.0 * u_dpr, dShadow)) * 0.24;\n" +
    "  vec3 baseCol = texture(u_bg, v_uv).rgb;\n" +
    "  vec3 outsideCol = mix(baseCol, vec3(0.06, 0.07, 0.09), shadowAlpha);\n" +
    "\n" +
    "  if (d > 1.2 * u_dpr) {\n" +
    "    fragColor = vec4(outsideCol, 1.0);\n" +
    "    return;\n" +
    "  }\n" +
    "\n" +
    "  vec2 n = calcNormal(p, u_lensHalf, u_lensRadius);\n" +
    "  float bevel = min(u_lensRadius, min(u_lensHalf.x, u_lensHalf.y)) * 0.85;\n" +
    "  // edgeBand: 0 at crystal-clear flat center, 1 at curved refractive rim\n" +
    "  float edgeBand = smoothstep(-bevel, 0.0, d);\n" +
    "  float convex = pow(clamp(edgeBand, 0.0, 1.0), 1.45);\n" +
    "  float strength = min(15.5 * u_dpr, bevel * 0.50);\n" +
    "  vec2 uvDisp = (n * convex * strength) / u_res;\n" +
    "  // Flip Y component because gl_FragCoord/v_uv Y goes bottom-to-top while px Y went top-to-bottom\n" +
    "  vec2 sampleShift = vec2(uvDisp.x, -uvDisp.y);\n" +
    "\n" +
    "  // Exact requested RGB chromatic dispersion multipliers: 1.12, 1.00, 0.88\n" +
    "  vec2 uvR = clamp(v_uv - sampleShift * 1.12, vec2(0.002), vec2(0.998));\n" +
    "  vec2 uvG = clamp(v_uv - sampleShift * 1.00, vec2(0.002), vec2(0.998));\n" +
    "  vec2 uvB = clamp(v_uv - sampleShift * 0.88, vec2(0.002), vec2(0.998));\n" +
    "  vec3 refracted = vec3(\n" +
    "    texture(u_bg, uvR).r,\n" +
    "    texture(u_bg, uvG).g,\n" +
    "    texture(u_bg, uvB).b\n" +
    "  );\n" +
    "\n" +
    "  // Dual-directional Fresnel rim bright highlight (top-left key + opposite counter-rim)\n" +
    "  vec2 keyDir = normalize(vec2(-0.707, -0.707));\n" +
    "  vec2 fillDir = normalize(vec2(0.707, 0.707));\n" +
    "  float fresnelRim = pow(smoothstep(-5.5 * u_dpr, 0.0, d), 2.1);\n" +
    "  float keySpec = pow(max(dot(n, keyDir), 0.0), 2.6);\n" +
    "  float fillSpec = pow(max(dot(n, fillDir), 0.0), 3.4);\n" +
    "  float rimGlow = fresnelRim * (0.28 + 0.68 * keySpec + 0.42 * fillSpec);\n" +
    "  float innerTint = 0.03 + edgeBand * 0.06;\n" +
    "\n" +
    "  vec3 glassCol = mix(refracted, vec3(0.97, 0.99, 1.0), innerTint);\n" +
    "  glassCol += vec3(0.92, 0.96, 1.0) * rimGlow;\n" +
    "\n" +
    "  float aa = 1.0 - smoothstep(-1.0 * u_dpr, 1.0 * u_dpr, d);\n" +
    "  fragColor = vec4(mix(outsideCol, glassCol, aa), 1.0);\n" +
    "}\n";

  function initLiquidGlassLens(canvas) {
    if (!canvas) return null;
    var dispCtx = canvas.getContext("2d");
    if (!dispCtx) return null;

    var cardEl = canvas.closest(".craft__card") || canvas.parentElement;
    var readoutEl = cardEl ? cardEl.querySelector("[data-lens-readout]") : null;
    var bgCanvas = document.createElement("canvas");

    var engine = getSharedWebGL2();
    var prog = engine ? engine.getProgram("lens", LIQUID_GLASS_FS) : null;
    var tex = engine && prog ? engine.gl.createTexture() : null;
    var uBg = null,
      uRes = null,
      uLensPos = null,
      uLensHalf = null,
      uLensRadius = null,
      uDpr = null;

    function bindUniforms() {
      if (!engine || !prog) return;
      var gl = engine.gl;
      uBg = gl.getUniformLocation(prog, "u_bg");
      uRes = gl.getUniformLocation(prog, "u_res");
      uLensPos = gl.getUniformLocation(prog, "u_lensPos");
      uLensHalf = gl.getUniformLocation(prog, "u_lensHalf");
      uLensRadius = gl.getUniformLocation(prog, "u_lensRadius");
      uDpr = gl.getUniformLocation(prog, "u_dpr");
    }
    bindUniforms();

    var width = 320;
    var height = 220;
    var dpr = 1;
    var targetX = 0.56;
    var targetY = 0.48;
    var curX = 0.56;
    var curY = 0.48;
    var velX = 0;
    var velY = 0;
    var isVisible = true;
    var rafId = 0;
    var isDragging = false;
    var lastT = 0;
    var cachedRect = null;
    var lastReadout = "";

    function updateReadout() {
      if (!readoutEl) return;
      var txt =
        "RGB [1.12, 1.00, 0.88] · (" +
        Math.round(curX * 100) +
        "%, " +
        Math.round(curY * 100) +
        "%)";
      if (txt !== lastReadout) {
        lastReadout = txt;
        readoutEl.textContent = txt;
      }
    }

    function updateEngineTag() {
      canvas.setAttribute(
        "data-engine",
        engine && !engine.lost && prog && tex ? "webgl2" : "canvas2d-fallback"
      );
    }
    updateEngineTag();

    function drawFallback() {
      if (!bgCanvas.width || !bgCanvas.height) return;
      dispCtx.save();
      dispCtx.setTransform(1, 0, 0, 1, 0, 0);
      dispCtx.clearRect(0, 0, canvas.width, canvas.height);
      dispCtx.drawImage(bgCanvas, 0, 0, canvas.width, canvas.height);
      var lx = curX * width * dpr;
      var ly = curY * height * dpr;
      var hw = clamp(width * 0.23, 56, 94) * dpr;
      var hh = clamp(height * 0.145, 24, 34) * dpr;
      dispCtx.strokeStyle = "rgba(255, 255, 255, 0.92)";
      dispCtx.lineWidth = 2 * dpr;
      if (dispCtx.roundRect) {
        dispCtx.beginPath();
        dispCtx.roundRect(lx - hw, ly - hh, hw * 2, hh * 2, hh);
        dispCtx.fillStyle = "rgba(232, 242, 255, 0.22)";
        dispCtx.fill();
        dispCtx.stroke();
      }
      dispCtx.restore();
      updateReadout();
    }

    function drawFrame() {
      if (!width || !height || !canvas.width || !canvas.height) return;
      if (!engine || engine.lost || !prog || !tex) {
        drawFallback();
        return;
      }
      var gl = engine.gl;
      engine.ensureSize(canvas.width, canvas.height);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.disable(gl.BLEND);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(prog);
      engine.bindQuad(prog);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(uBg, 0);
      gl.uniform2f(uRes, canvas.width, canvas.height);
      var lx = curX * width * dpr;
      var ly = curY * height * dpr;
      var hw = clamp(width * 0.23, 56, 94) * dpr;
      var hh = clamp(height * 0.145, 24, 34) * dpr;
      gl.uniform2f(uLensPos, lx, ly);
      gl.uniform2f(uLensHalf, hw, hh);
      gl.uniform1f(uLensRadius, hh);
      gl.uniform1f(uDpr, dpr);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      engine.copyTo2D(dispCtx, canvas.width, canvas.height);
      updateReadout();
    }

    function updateSizeAndBackdrop() {
      var rect = canvas.getBoundingClientRect();
      if (rect.width < 10 || rect.height < 10) return;
      cachedRect = rect;
      width = rect.width;
      height = rect.height;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      paintGlassBackdrop(bgCanvas, width, height, dpr);
      if (engine && !engine.lost && tex) {
        uploadCanvasTexture(engine.gl, tex, bgCanvas);
      }
      drawFrame();
    }

    function isSettled() {
      return (
        Math.abs(targetX - curX) <= 0.0005 &&
        Math.abs(targetY - curY) <= 0.0005 &&
        Math.abs(velX) <= 0.002 &&
        Math.abs(velY) <= 0.002
      );
    }

    function tick(now) {
      rafId = 0;
      if (!isVisible) return;
      var dt = lastT ? Math.min(0.033, (now - lastT) / 1000) : 0.016;
      lastT = now;

      if (prefersReducedMotion()) {
        curX = targetX;
        curY = targetY;
        velX = 0;
        velY = 0;
        drawFrame();
        setLoopActive("lens", false);
        return;
      }

      // Critically damped spring (c = 2 * sqrt(k)) toward pointer target
      var k = 190;
      var c = 2 * Math.sqrt(k);
      var ax = (targetX - curX) * k - velX * c;
      var ay = (targetY - curY) * k - velY * c;
      velX += ax * dt;
      velY += ay * dt;
      curX += velX * dt;
      curY += velY * dt;
      drawFrame();

      if (!isSettled() || isDragging) {
        rafId = requestAnimationFrame(tick);
      } else {
        curX = targetX;
        curY = targetY;
        velX = 0;
        velY = 0;
        drawFrame();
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

    function setTargetFromPointer(e) {
      var rect = cachedRect || canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      targetX = clamp((e.clientX - rect.left) / rect.width, 0.16, 0.84);
      targetY = clamp((e.clientY - rect.top) / rect.height, 0.18, 0.82);
      schedule();
    }

    canvas.addEventListener("pointerenter", function () {
      cachedRect = canvas.getBoundingClientRect();
    });
    canvas.addEventListener("pointerdown", function (e) {
      isDragging = true;
      cachedRect = canvas.getBoundingClientRect();
      if (canvas.setPointerCapture) {
        try {
          canvas.setPointerCapture(e.pointerId);
        } catch (_e) {}
      }
      setTargetFromPointer(e);
    });
    canvas.addEventListener("pointermove", setTargetFromPointer);
    canvas.addEventListener("pointerup", function () {
      isDragging = false;
    });
    canvas.addEventListener("pointercancel", function () {
      isDragging = false;
    });
    canvas.addEventListener("keydown", function (e) {
      var step = e.shiftKey ? 0.12 : 0.04;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        targetX = clamp(targetX - step, 0.16, 0.84);
        schedule();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        targetX = clamp(targetX + step, 0.16, 0.84);
        schedule();
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        targetY = clamp(targetY - step, 0.18, 0.82);
        schedule();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        targetY = clamp(targetY + step, 0.18, 0.82);
        schedule();
      }
    });

    contextEventHandlers.push({
      onLost: function () {
        updateEngineTag();
        drawFrame();
      },
      onRestored: function () {
        prog = engine ? engine.getProgram("lens", LIQUID_GLASS_FS) : null;
        tex = engine && prog ? engine.gl.createTexture() : null;
        bindUniforms();
        if (engine && tex) uploadCanvasTexture(engine.gl, tex, bgCanvas);
        updateEngineTag();
        drawFrame();
      }
    });

    fontRedrawCallbacks.push(updateSizeAndBackdrop);
    reducedMotionCallbacks.push(function () {
      if (prefersReducedMotion()) {
        curX = targetX;
        curY = targetY;
        velX = 0;
        velY = 0;
        drawFrame();
      }
    });

    if (typeof ResizeObserver === "function") {
      new ResizeObserver(updateSizeAndBackdrop).observe(canvas);
    }
    window.addEventListener("theodic:langchange", function () {
      paintGlassBackdrop(bgCanvas, width, height, dpr);
      if (engine && !engine.lost && tex) uploadCanvasTexture(engine.gl, tex, bgCanvas);
      drawFrame();
    });
    watchVisibility(canvas, function (vis) {
      isVisible = vis;
      if (!vis && rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
        setLoopActive("lens", false);
      } else if (vis && !isSettled()) {
        schedule();
      }
    });

    updateSizeAndBackdrop();
    return { redraw: updateSizeAndBackdrop };
  }

  /* =========================================================================
     2. WebGL2 Fluted Ribbed Glass Curtain (cos(phase * 2π) + vertical soft-focus + ridge glints)
     ========================================================================= */
  var FLUTED_GLASS_FS =
    "#version 300 es\n" +
    "precision highp float;\n" +
    "in vec2 v_uv;\n" +
    "out vec4 fragColor;\n" +
    "uniform sampler2D u_tex;\n" +
    "uniform vec2 u_res;\n" +
    "uniform float u_split;\n" + // 0..1 normalized partition X
    "uniform float u_dpr;\n" +
    "\n" +
    "vec3 sampleVertBlur(vec2 uv, float shiftX, float spreadY) {\n" +
    "  // Subtle 5-tap vertical soft-focus blended with cos(phase*2pi) horizontal refraction\n" +
    "  vec3 acc = vec3(0.0);\n" +
    "  float weights[5] = float[](0.14, 0.22, 0.28, 0.22, 0.14);\n" +
    "  for (int i = -2; i <= 2; i++) {\n" +
    "    vec2 suv = clamp(uv + vec2(shiftX, float(i) * spreadY), vec2(0.002), vec2(0.998));\n" +
    "    acc += texture(u_tex, suv).rgb * weights[i + 2];\n" +
    "  }\n" +
    "  return acc;\n" +
    "}\n" +
    "\n" +
    "void main() {\n" +
    "  float px = v_uv.x * u_res.x;\n" +
    "  float splitPx = u_split * u_res.x;\n" +
    "\n" +
    "  if (px < splitPx - 2.2 * u_dpr) {\n" +
    "    // Uncovered region: razor-sharp crisp typography\n" +
    "    fragColor = texture(u_tex, v_uv);\n" +
    "    return;\n" +
    "  }\n" +
    "\n" +
    "  // Fixed vertical rib periodicity computing exact cos(phase * 2π) refraction offset\n" +
    "  float period = 18.0 * u_dpr;\n" +
    "  float phase = fract((px - splitPx) / period);\n" +
    "  float wave = cos(phase * 6.28318530718);\n" +
    "  float refractX = (wave * 7.8 * u_dpr) / u_res.x;\n" +
    "  float blurY = (2.1 * u_dpr) / u_res.y;\n" +
    "\n" +
    "  vec3 refrCol = sampleVertBlur(v_uv, refractX, blurY);\n" +
    "  // Ridge micro-specular glint + subtle flute valley shadow\n" +
    "  float ridgeGlint = pow(clamp(wave, 0.0, 1.0), 11.0) * 0.24;\n" +
    "  float fluteShade = (1.0 - clamp(wave, -1.0, 1.0)) * 0.035;\n" +
    "  refrCol = refrCol * (1.0 - fluteShade) + vec3(0.84, 0.91, 1.0) * ridgeGlint;\n" +
    "\n" +
    "  float veilBlend = smoothstep(splitPx - 2.2 * u_dpr, splitPx + 0.6 * u_dpr, px);\n" +
    "  vec3 sharpCol = texture(u_tex, v_uv).rgb;\n" +
    "  vec3 col = mix(sharpCol, refrCol, veilBlend);\n" +
    "\n" +
    "  // Crisp metallic glass edge divider line at curtain boundary\n" +
    "  float divider = 1.0 - smoothstep(0.0, 2.2 * u_dpr, abs(px - splitPx));\n" +
    "  col = mix(col, vec3(0.49, 0.76, 1.0), divider * 0.85);\n" +
    "  fragColor = vec4(col, 1.0);\n" +
    "}\n";

  function initFlutedGlassCurtain(canvas) {
    if (!canvas) return null;
    var dispCtx = canvas.getContext("2d");
    if (!dispCtx) return null;

    var rangeInput = canvas.parentElement
      ? canvas.parentElement.querySelector("[data-fluted-range]")
      : null;
    var readoutEl = canvas.parentElement
      ? canvas.parentElement.querySelector("[data-fluted-readout]")
      : null;
    var bgCanvas = document.createElement("canvas");

    var engine = getSharedWebGL2();
    var prog = engine ? engine.getProgram("fluted", FLUTED_GLASS_FS) : null;
    var tex = engine && prog ? engine.gl.createTexture() : null;
    var uTex = null,
      uRes = null,
      uSplit = null,
      uDpr = null;

    function bindUniforms() {
      if (!engine || !prog) return;
      var gl = engine.gl;
      uTex = gl.getUniformLocation(prog, "u_tex");
      uRes = gl.getUniformLocation(prog, "u_res");
      uSplit = gl.getUniformLocation(prog, "u_split");
      uDpr = gl.getUniformLocation(prog, "u_dpr");
    }
    bindUniforms();

    var width = 320;
    var height = 220;
    var dpr = 1;
    var targetSplit = 0.44;
    var curSplit = 0.44;
    var vel = 0;
    var rafId = 0;
    var isVisible = true;
    var lastT = 0;
    var cachedRect = null;
    var lastReadout = "";

    function formatCurtainLabel(pct) {
      var lang = getLang();
      if (lang === "zh-HK") return "簾幕 " + pct + "%";
      if (lang === "zh-CN") return "帘幕 " + pct + "%";
      return "Curtain " + pct + "%";
    }

    function updateReadout() {
      if (readoutEl) {
        var txt = formatCurtainLabel(Math.round(curSplit * 100));
        if (txt !== lastReadout) {
          lastReadout = txt;
          readoutEl.textContent = txt;
        }
      }
      if (rangeInput && document.activeElement !== rangeInput) {
        rangeInput.value = String(Math.round(targetSplit * 100));
      }
    }

    function updateEngineTag() {
      canvas.setAttribute(
        "data-engine",
        engine && !engine.lost && prog && tex ? "webgl2" : "canvas2d-fallback"
      );
    }
    updateEngineTag();

    function drawFallback() {
      if (!bgCanvas.width || !bgCanvas.height) return;
      dispCtx.save();
      dispCtx.setTransform(1, 0, 0, 1, 0, 0);
      dispCtx.clearRect(0, 0, canvas.width, canvas.height);
      dispCtx.drawImage(bgCanvas, 0, 0, canvas.width, canvas.height);
      var splitX = curSplit * canvas.width;
      dispCtx.fillStyle = "rgba(17, 24, 39, 0.34)";
      dispCtx.fillRect(splitX, 0, canvas.width - splitX, canvas.height);
      dispCtx.fillStyle = "rgba(125, 211, 252, 0.85)";
      dispCtx.fillRect(splitX - dpr, 0, 2 * dpr, canvas.height);
      dispCtx.restore();
      updateReadout();
    }

    function drawFrame() {
      if (!width || !height || !canvas.width || !canvas.height) return;
      if (!engine || engine.lost || !prog || !tex) {
        drawFallback();
        return;
      }
      var gl = engine.gl;
      engine.ensureSize(canvas.width, canvas.height);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.disable(gl.BLEND);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(prog);
      engine.bindQuad(prog);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(uTex, 0);
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uSplit, curSplit);
      gl.uniform1f(uDpr, dpr);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      engine.copyTo2D(dispCtx, canvas.width, canvas.height);
      updateReadout();
    }

    function updateSizeAndBackdrop() {
      var rect = canvas.getBoundingClientRect();
      if (rect.width < 10 || rect.height < 10) return;
      cachedRect = rect;
      width = rect.width;
      height = rect.height;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      paintFlutedBackdrop(bgCanvas, width, height, dpr);
      if (engine && !engine.lost && tex) {
        uploadCanvasTexture(engine.gl, tex, bgCanvas);
      }
      drawFrame();
    }

    function isSettled() {
      return Math.abs(targetSplit - curSplit) <= 0.0005 && Math.abs(vel) <= 0.002;
    }

    function tick(now) {
      rafId = 0;
      if (!isVisible) return;
      var dt = lastT ? Math.min(0.033, (now - lastT) / 1000) : 0.016;
      lastT = now;

      if (prefersReducedMotion()) {
        curSplit = targetSplit;
        vel = 0;
        drawFrame();
        setLoopActive("fluted", false);
        return;
      }

      var k = 210;
      var c = 2 * Math.sqrt(k);
      var acc = (targetSplit - curSplit) * k - vel * c;
      vel += acc * dt;
      curSplit += vel * dt;
      drawFrame();

      if (!isSettled()) {
        rafId = requestAnimationFrame(tick);
      } else {
        curSplit = targetSplit;
        vel = 0;
        drawFrame();
        setLoopActive("fluted", false);
      }
    }

    function schedule() {
      if (!rafId && isVisible) {
        lastT = 0;
        setLoopActive("fluted", true);
        rafId = requestAnimationFrame(tick);
      }
    }

    function updateFromPointer(e) {
      var rect = cachedRect || canvas.getBoundingClientRect();
      if (!rect.width) return;
      targetSplit = clamp((e.clientX - rect.left) / rect.width, 0.1, 0.9);
      schedule();
    }

    canvas.addEventListener("pointerenter", function () {
      cachedRect = canvas.getBoundingClientRect();
    });
    canvas.addEventListener("pointerdown", function (e) {
      cachedRect = canvas.getBoundingClientRect();
      if (canvas.setPointerCapture) {
        try {
          canvas.setPointerCapture(e.pointerId);
        } catch (_e) {}
      }
      updateFromPointer(e);
    });
    canvas.addEventListener("pointermove", updateFromPointer);

    if (rangeInput) {
      rangeInput.addEventListener("input", function () {
        targetSplit = clamp(Number(rangeInput.value) / 100, 0.1, 0.9);
        schedule();
      });
    }

    contextEventHandlers.push({
      onLost: function () {
        updateEngineTag();
        drawFrame();
      },
      onRestored: function () {
        prog = engine ? engine.getProgram("fluted", FLUTED_GLASS_FS) : null;
        tex = engine && prog ? engine.gl.createTexture() : null;
        bindUniforms();
        if (engine && tex) uploadCanvasTexture(engine.gl, tex, bgCanvas);
        updateEngineTag();
        drawFrame();
      }
    });

    fontRedrawCallbacks.push(updateSizeAndBackdrop);
    reducedMotionCallbacks.push(function () {
      if (prefersReducedMotion()) {
        curSplit = targetSplit;
        vel = 0;
        drawFrame();
      }
    });

    if (typeof ResizeObserver === "function") {
      new ResizeObserver(updateSizeAndBackdrop).observe(canvas);
    }
    window.addEventListener("theodic:langchange", function () {
      paintFlutedBackdrop(bgCanvas, width, height, dpr);
      if (engine && !engine.lost && tex) uploadCanvasTexture(engine.gl, tex, bgCanvas);
      drawFrame();
    });
    watchVisibility(canvas, function (vis) {
      isVisible = vis;
      if (!vis && rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
        setLoopActive("fluted", false);
      } else if (vis && !isSettled()) {
        schedule();
      }
    });

    updateSizeAndBackdrop();
  }

  /* =========================================================================
     3. Elastic Node-Graph Cubic Bézier Wires (Locked horizontal spans + sin(u*π) faded signal dots)
     ========================================================================= */
  function initBezierNodeGraph(root) {
    if (!root) return;
    var canvas = root.querySelector("canvas");
    if (!canvas) return;
    var ctx = canvas.getContext("2d");
    if (!ctx) return;

    var resetBtn = root.querySelector("[data-graph-reset]");

    function getDefaultNodes() {
      var lang = getLang();
      return [
        {
          id: "intake",
          rx: 0.14,
          ry: 0.46,
          tone: "#1B4F9C",
          label:
            lang === "zh-HK"
              ? "01 採集鎖定"
              : lang === "zh-CN"
                ? "01 采集锁定"
                : "01 Intake Lock"
        },
        {
          id: "route",
          rx: 0.50,
          ry: 0.23,
          tone: "#0EA5E9",
          label:
            lang === "zh-HK"
              ? "02 FinOps 路由"
              : lang === "zh-CN"
                ? "02 FinOps 路由"
                : "02 FinOps Route"
        },
        {
          id: "policy",
          rx: 0.50,
          ry: 0.77,
          tone: "#B87412",
          label:
            lang === "zh-HK"
              ? "03 策略佇列"
              : lang === "zh-CN"
                ? "03 策略队列"
                : "03 Policy Queue"
        },
        {
          id: "outbox",
          rx: 0.86,
          ry: 0.46,
          tone: "#1E6F4E",
          label:
            lang === "zh-HK"
              ? "04 摘要與回讀"
              : lang === "zh-CN"
                ? "04 摘要与回读"
                : "04 Outbox & RLS"
        }
      ];
    }

    var edges = [
      { from: 0, to: 1, speed: 0.46, phase: 0.0, color: "#38BDF8" },
      { from: 0, to: 2, speed: 0.38, phase: 0.33, color: "#6EA3F2" },
      { from: 1, to: 3, speed: 0.42, phase: 0.55, color: "#38BDF8" },
      { from: 2, to: 3, speed: 0.5, phase: 0.18, color: "#34D399" }
    ];

    var nodes = getDefaultNodes();
    var nodeOrder = [0, 1, 2, 3];
    var selectedIdx = 0;
    var w = 320;
    var h = 210;
    var dpr = 1;
    var activeDrag = null;
    var dragOffX = 0;
    var dragOffY = 0;
    var hoverNode = -1;
    var paused = false;
    var isVisible = true;
    var rafId = 0;
    var elapsed = 0;
    var lastNow = 0;

    function bringToFront(idx) {
      var pos = nodeOrder.indexOf(idx);
      if (pos !== -1) {
        nodeOrder.splice(pos, 1);
        nodeOrder.push(idx);
      }
      selectedIdx = idx;
    }

    function fit() {
      var rect = canvas.getBoundingClientRect();
      if (rect.width < 10 || rect.height < 10) return;
      w = rect.width;
      h = rect.height;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      render(elapsed);
    }

    function cubicPoint(p0, c1, c2, p1, u) {
      var m = 1 - u;
      var m2 = m * m;
      var u2 = u * u;
      return {
        x: m2 * m * p0.x + 3 * m2 * u * c1.x + 3 * m * u2 * c2.x + u2 * u * p1.x,
        y: m2 * m * p0.y + 3 * m2 * u * c1.y + 3 * m * u2 * c2.y + u2 * u * p1.y
      };
    }

    function nodeGeometry(n) {
      ctx.font = "600 10.5px 'JetBrains Mono', monospace";
      var labelW = ctx.measureText(n.label).width;
      var boxW = Math.max(clamp(w * 0.25, 92, 128), Math.ceil(labelW + 22));
      var boxH = 34;
      var padX = Math.min(w * 0.45, boxW * 0.5 + 8);
      var cx = clamp(n.rx * w, padX, w - padX);
      var cy = clamp(n.ry * h, boxH * 0.5 + 10, h - boxH * 0.5 - 10);
      return {
        cx: cx,
        cy: cy,
        x: cx - boxW * 0.5,
        y: cy - boxH * 0.5,
        bw: boxW,
        bh: boxH,
        inPort: { x: cx - boxW * 0.5, y: cy },
        outPort: { x: cx + boxW * 0.5, y: cy }
      };
    }

    function render(sec) {
      if (!w || !h) return;
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Subtle architectural blueprint canvas
      ctx.fillStyle = "#131311";
      ctx.fillRect(0, 0, w, h);

      ctx.fillStyle = "rgba(247, 244, 238, 0.14)";
      var step = 20;
      for (var gx = step * 0.5; gx < w; gx += step) {
        for (var gy = step * 0.5; gy < h; gy += step) {
          ctx.fillRect(gx, gy, 1, 1);
        }
      }

      var geoms = [];
      for (var i = 0; i < nodes.length; i++) {
        geoms.push(nodeGeometry(nodes[i]));
      }

      // 1. Cubic Bézier wires with locked horizontal control-handle spans
      for (var e = 0; e < edges.length; e++) {
        var edge = edges[e];
        var g0 = geoms[edge.from];
        var g1 = geoms[edge.to];
        var p0 = g0.outPort;
        var p1 = g1.inPort;
        var dx = p1.x - p0.x;
        var dxAbs = Math.abs(dx);
        var dy = Math.abs(p1.y - p0.y);
        // Smooth blend over dx in [-48, 0] so handle spans never snap mid-drag
        var fwdSpan = clamp(dxAbs * 0.48 + Math.min(28, dy * 0.16), 18, 82);
        var backSpan = clamp(dxAbs * 0.35 + 36 + Math.min(24, dy * 0.18), 46, 96);
        var backRaw = clamp(-dx / 48, 0, 1);
        var backT = backRaw * backRaw * (3 - 2 * backRaw);
        var handleSpan = lerp(fwdSpan, backSpan, backT);
        var c1 = { x: p0.x + handleSpan, y: p0.y };
        var c2 = { x: p1.x - handleSpan, y: p1.y };

        ctx.strokeStyle = "rgba(196, 189, 178, 0.28)";
        ctx.lineWidth = 1.75;
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, p1.x, p1.y);
        ctx.stroke();

        // Uniform parametric flowing signal pulses fading in/out via sin(u * π)
        var pulses = prefersReducedMotion() ? 1 : 2;
        for (var p = 0; p < pulses; p++) {
          var u = prefersReducedMotion()
            ? 0.5
            : (sec * edge.speed + edge.phase + p * 0.5) % 1;
          var pt = cubicPoint(p0, c1, c2, p1, u);
          var fade = prefersReducedMotion() ? 0.85 : Math.sin(u * Math.PI);

          ctx.globalAlpha = fade * 0.38;
          ctx.fillStyle = edge.color;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 7.5, 0, TAU);
          ctx.fill();

          ctx.globalAlpha = fade;
          ctx.fillStyle = "#F7F4EE";
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 2.8, 0, TAU);
          ctx.fill();
          ctx.globalAlpha = 1;
        }
      }

      // 2. Crisp Interactive Node Capsules & Ports (draw active/dragged node last on top)
      ctx.font = "600 10.5px 'JetBrains Mono', monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (var oi = 0; oi < nodeOrder.length; oi++) {
        var k = nodeOrder[oi];
        var g = geoms[k];
        var nd = nodes[k];
        var focused = document.activeElement === canvas && selectedIdx === k;
        var active = activeDrag === k || hoverNode === k || focused;

        ctx.fillStyle = active ? "#24231F" : "#1B1A17";
        ctx.strokeStyle = active ? "#6EA3F2" : "rgba(247, 244, 238, 0.24)";
        ctx.lineWidth = active ? 1.5 : 1;
        if (ctx.roundRect) {
          ctx.beginPath();
          ctx.roundRect(g.x, g.y, g.bw, g.bh, 8);
          ctx.fill();
          ctx.stroke();
        } else {
          ctx.fillRect(g.x, g.y, g.bw, g.bh);
          ctx.strokeRect(g.x, g.y, g.bw, g.bh);
        }

        // Left / right port dots
        ctx.fillStyle = nd.tone;
        ctx.beginPath();
        ctx.arc(g.inPort.x, g.inPort.y, 3.2, 0, TAU);
        ctx.arc(g.outPort.x, g.outPort.y, 3.2, 0, TAU);
        ctx.fill();

        ctx.fillStyle = "#F7F4EE";
        ctx.fillText(nd.label, g.cx, g.cy + 0.5);
      }

      ctx.restore();
    }

    function tick(now) {
      rafId = 0;
      if (!isVisible || paused || prefersReducedMotion()) return;
      var dt = lastNow ? Math.min(0.05, (now - lastNow) / 1000) : 0.016;
      lastNow = now;
      elapsed += dt;
      render(elapsed);
      rafId = requestAnimationFrame(tick);
    }

    function startLoop() {
      if (!rafId && isVisible && !paused && !prefersReducedMotion()) {
        lastNow = 0;
        setLoopActive("bezier", true);
        rafId = requestAnimationFrame(tick);
      }
    }

    function stopLoop() {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      setLoopActive("bezier", false);
    }

    function hitNode(clientX, clientY) {
      var rect = canvas.getBoundingClientRect();
      var x = clientX - rect.left;
      var y = clientY - rect.top;
      for (var oi = nodeOrder.length - 1; oi >= 0; oi--) {
        var i = nodeOrder[oi];
        var g = nodeGeometry(nodes[i]);
        if (x >= g.x - 6 && x <= g.x + g.bw + 6 && y >= g.y - 6 && y <= g.y + g.bh + 6) {
          return { idx: i, gx: x - g.cx, gy: y - g.cy, rect: rect };
        }
      }
      return { idx: -1, gx: 0, gy: 0, rect: rect };
    }

    canvas.addEventListener("pointerdown", function (e) {
      var hit = hitNode(e.clientX, e.clientY);
      if (hit.idx !== -1) {
        bringToFront(hit.idx);
        activeDrag = hit.idx;
        dragOffX = hit.gx;
        dragOffY = hit.gy;
        canvas.style.cursor = "grabbing";
        render(elapsed);
        if (canvas.setPointerCapture) {
          try {
            canvas.setPointerCapture(e.pointerId);
          } catch (_e) {}
        }
      }
    });

    canvas.addEventListener("pointermove", function (e) {
      var rect = canvas.getBoundingClientRect();
      if (activeDrag !== null && rect.width && rect.height) {
        var cx = e.clientX - rect.left - dragOffX;
        var cy = e.clientY - rect.top - dragOffY;
        nodes[activeDrag].rx = clamp(cx / rect.width, 0.12, 0.88);
        nodes[activeDrag].ry = clamp(cy / rect.height, 0.16, 0.84);
        render(elapsed);
        return;
      }
      var hit = hitNode(e.clientX, e.clientY);
      hoverNode = hit.idx;
      canvas.style.cursor = hoverNode !== -1 ? "grab" : "default";
    });

    function endDrag() {
      if (activeDrag !== null) {
        activeDrag = null;
        canvas.style.cursor = hoverNode !== -1 ? "grab" : "default";
      }
    }
    canvas.addEventListener("pointerup", endDrag);
    canvas.addEventListener("pointercancel", endDrag);
    canvas.addEventListener("pointerleave", function () {
      hoverNode = -1;
      if (activeDrag === null) canvas.style.cursor = "default";
    });

    canvas.addEventListener("keydown", function (e) {
      var step = e.shiftKey ? 0.08 : 0.025;
      if (e.key === "[" || e.key === "]") {
        e.preventDefault();
        var next = (selectedIdx + (e.key === "]" ? 1 : nodes.length - 1)) % nodes.length;
        bringToFront(next);
        render(elapsed);
        return;
      }
      if (e.key >= "1" && e.key <= "4") {
        e.preventDefault();
        bringToFront(Number(e.key) - 1);
        render(elapsed);
        return;
      }
      var nd = nodes[selectedIdx];
      if (!nd) return;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        nd.rx = clamp(nd.rx - step, 0.12, 0.88);
        render(elapsed);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        nd.rx = clamp(nd.rx + step, 0.12, 0.88);
        render(elapsed);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        nd.ry = clamp(nd.ry - step, 0.16, 0.84);
        render(elapsed);
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        nd.ry = clamp(nd.ry + step, 0.16, 0.84);
        render(elapsed);
      }
    });
    canvas.addEventListener("focus", function () {
      render(elapsed);
    });
    canvas.addEventListener("blur", function () {
      render(elapsed);
    });

    if (resetBtn) {
      resetBtn.addEventListener("click", function () {
        var defs = getDefaultNodes();
        for (var i = 0; i < nodes.length; i++) {
          nodes[i].rx = defs[i].rx;
          nodes[i].ry = defs[i].ry;
          nodes[i].label = defs[i].label;
        }
        render(elapsed);
      });
    }

    if (typeof ResizeObserver === "function") {
      new ResizeObserver(fit).observe(canvas);
    }
    window.addEventListener("theodic:langchange", function () {
      var defs = getDefaultNodes();
      for (var i = 0; i < nodes.length; i++) {
        nodes[i].label = defs[i].label;
      }
      render(elapsed);
    });
    fontRedrawCallbacks.push(fit);
    reducedMotionCallbacks.push(function () {
      if (prefersReducedMotion()) {
        stopLoop();
        render(elapsed);
      } else if (isVisible) {
        startLoop();
      }
    });
    watchVisibility(canvas, function (vis) {
      isVisible = vis;
      if (vis) startLoop();
      else stopLoop();
    });

    fit();
  }

  /* =========================================================================
     4. 7x7 Optical Color Loupe (7x7 pixel reader, 1px hairline grid, B/W center reticle, Hex pill)
     ========================================================================= */
  function paintLoupeSpecimen(ctx, w, h) {
    // High-contrast PO Receipt & Color Token Specimen
    ctx.fillStyle = "#FAF8F5";
    ctx.fillRect(0, 0, w, h);

    // Subtle blueprint frame
    ctx.strokeStyle = "rgba(23, 23, 23, 0.10)";
    ctx.lineWidth = 1;
    ctx.strokeRect(10.5, 10.5, w - 21, h - 21);

    // Top calibrated color swatches for rich pixel sampling
    var palette = [
      "#1B4F9C",
      "#0EA5E9",
      "#1E6F4E",
      "#B87412",
      "#9B3025",
      "#171717",
      "#6EA3F2"
    ];
    var swW = (w - 36) / palette.length;
    for (var i = 0; i < palette.length; i++) {
      ctx.fillStyle = palette[i];
      ctx.fillRect(18 + i * swW, 20, swW - 4, 24);
    }

    // Crisp micro-type and OCR bounding targets
    ctx.fillStyle = "#171717";
    ctx.font = "600 13px 'JetBrains Mono', monospace";
    ctx.fillText("PO-1043 · TEA-24 · QTY 08 CASE", 18, 72);

    ctx.fillStyle = "#5E5850";
    ctx.font = "500 10.5px 'JetBrains Mono', monospace";
    ctx.fillText("HBR-47  UNIT HK$412.50  CONF 99.4%", 18, 94);

    // Optical checkerboard & anti-aliased edge ring target
    var cx = w - 68;
    var cy = h - 54;
    ctx.strokeStyle = "#1B4F9C";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, 26, 0, TAU);
    ctx.stroke();

    ctx.fillStyle = "#B87412";
    ctx.beginPath();
    ctx.arc(cx, cy, 12, 0, TAU);
    ctx.fill();

    // OCR highlight bbox
    ctx.strokeStyle = "#B87412";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(16.5, 56.5, 198, 22);
    ctx.fillStyle = "rgba(184, 116, 18, 0.14)";
    ctx.fillRect(17, 57, 197, 21);

    // Checkerboard micro-cells near bottom-left for 7x7 sharp grid inspection
    var cell = 6;
    for (var r = 0; r < 6; r++) {
      for (var c = 0; c < 14; c++) {
        ctx.fillStyle = (r + c) % 2 === 0 ? "#171717" : "#F3EFE9";
        ctx.fillRect(18 + c * cell, h - 58 + r * cell, cell, cell);
      }
    }
  }

  function toHexByte(n) {
    var s = clamp(Math.round(n), 0, 255).toString(16).toUpperCase();
    return s.length < 2 ? "0" + s : s;
  }

  function initOpticalLoupe(root) {
    if (!root) return;
    var srcCanvas = root.querySelector("[data-loupe-source]");
    var lensCanvas = root.querySelector("[data-loupe-lens]");
    var lensWrap = root.querySelector("[data-loupe-wrap]");
    var hexPill = root.querySelector("[data-loupe-hex]");
    var swatchEl = root.querySelector("[data-loupe-swatch]");
    if (!srcCanvas || !lensCanvas || !lensWrap) return;

    var sctx = srcCanvas.getContext("2d", { willReadFrequently: true });
    var lctx = lensCanvas.getContext("2d");
    if (!sctx || !lctx) return;

    var w = 320;
    var h = 190;
    var ptrX = 204;
    var ptrY = 67;
    var dpr = 1;

    function fitAndPaint() {
      var rect = srcCanvas.getBoundingClientRect();
      if (rect.width < 10 || rect.height < 10) return;
      w = Math.round(rect.width);
      h = Math.round(rect.height);
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      srcCanvas.width = Math.max(14, Math.round(w * dpr));
      srcCanvas.height = Math.max(14, Math.round(h * dpr));
      sctx.save();
      sctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      paintLoupeSpecimen(sctx, w, h);
      sctx.restore();

      var loupeSize = 112;
      lensCanvas.width = Math.round(loupeSize * dpr);
      lensCanvas.height = Math.round(loupeSize * dpr);

      ptrX = clamp(ptrX, 12, w - 12);
      ptrY = clamp(ptrY, 12, h - 12);
      sampleAt(ptrX, ptrY, false);
    }

    function sampleAt(x, y, isTouch) {
      if (!w || !h || srcCanvas.width < 7 || srcCanvas.height < 7) return;
      var pad = Math.ceil(4 / dpr);
      ptrX = clamp(Math.round(x), pad, w - pad - 1);
      ptrY = clamp(Math.round(y), pad, h - pad - 1);

      var sx = clamp(Math.round(ptrX * dpr) - 3, 0, srcCanvas.width - 7);
      var sy = clamp(Math.round(ptrY * dpr) - 3, 0, srcCanvas.height - 7);
      var imgData = sctx.getImageData(sx, sy, 7, 7);
      var data = imgData.data;

      var size = 112;
      var step = size / 7;
      lctx.save();
      lctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      lctx.clearRect(0, 0, size, size);

      // Circular mask clip
      lctx.beginPath();
      lctx.arc(size * 0.5, size * 0.5, size * 0.5 - 1, 0, TAU);
      lctx.clip();

      // Draw crisp 7x7 enlarged texels
      for (var row = 0; row < 7; row++) {
        for (var col = 0; col < 7; col++) {
          var off = (row * 7 + col) * 4;
          var r = data[off];
          var g = data[off + 1];
          var b = data[off + 2];
          lctx.fillStyle = "rgb(" + r + "," + g + "," + b + ")";
          lctx.fillRect(col * step, row * step, step + 0.5, step + 0.5);
        }
      }

      // 1px ultra-fine grid lines across 7x7 cells
      lctx.strokeStyle = "rgba(128, 128, 128, 0.34)";
      lctx.lineWidth = 1;
      for (var gIdx = 1; gIdx < 7; gIdx++) {
        var pos = Math.round(gIdx * step) + 0.5;
        lctx.beginPath();
        lctx.moveTo(pos, 0);
        lctx.lineTo(pos, size);
        lctx.moveTo(0, pos);
        lctx.lineTo(size, pos);
        lctx.stroke();
      }

      // Dual-layer black & white center pixel reticle around (3, 3)
      var cx = Math.round(3 * step);
      var cy = Math.round(3 * step);
      var cw = Math.round(step);
      lctx.strokeStyle = "#000000";
      lctx.lineWidth = 2.4;
      lctx.strokeRect(cx + 0.5, cy + 0.5, cw - 1, cw - 1);
      lctx.strokeStyle = "#FFFFFF";
      lctx.lineWidth = 1.2;
      lctx.strokeRect(cx + 1.5, cy + 1.5, cw - 3, cw - 3);
      lctx.restore();

      // Update live monospace Hex capsule & swatch without DOM churn
      var centerOff = (3 * 7 + 3) * 4;
      var cr = data[centerOff];
      var cg = data[centerOff + 1];
      var cb = data[centerOff + 2];
      var hex = "#" + toHexByte(cr) + toHexByte(cg) + toHexByte(cb);
      if (hexPill && hexPill.textContent !== hex) hexPill.textContent = hex;
      if (swatchEl) swatchEl.style.backgroundColor = hex;

      // Anchor circular lens center (58px down) directly on pointer, with room for Hex capsule below
      var lx = clamp(ptrX, 58, Math.max(58, w - 58));
      var ly = clamp(isTouch ? ptrY - 56 : ptrY, 58, Math.max(58, h - 94));
      lensWrap.style.transform =
        "translate3d(" + lx + "px, " + ly + "px, 0) translate(-50%, -58px)";
    }

    srcCanvas.addEventListener("pointermove", function (e) {
      var rect = srcCanvas.getBoundingClientRect();
      if (!rect.width) return;
      sampleAt(e.clientX - rect.left, e.clientY - rect.top, e.pointerType === "touch");
    });
    srcCanvas.addEventListener("pointerdown", function (e) {
      var rect = srcCanvas.getBoundingClientRect();
      if (!rect.width) return;
      sampleAt(e.clientX - rect.left, e.clientY - rect.top, e.pointerType === "touch");
    });
    srcCanvas.addEventListener("keydown", function (e) {
      var delta = e.shiftKey ? 8 : 2;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        sampleAt(ptrX - delta, ptrY, false);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        sampleAt(ptrX + delta, ptrY, false);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        sampleAt(ptrX, ptrY - delta, false);
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        sampleAt(ptrX, ptrY + delta, false);
      }
    });

    fontRedrawCallbacks.push(fitAndPaint);
    if (typeof ResizeObserver === "function") {
      new ResizeObserver(fitAndPaint).observe(srcCanvas);
    }
    fitAndPaint();
  }

  /* =========================================================================
     5. 3-Plane Spatial Depth Cards (900px, preserve-3d, 0 / 34 / 56px + inverse shadow)
     ========================================================================= */
  function initSpatialDepthCards() {
    var cards = document.querySelectorAll("[data-tilt], [data-depth-card]");
    if (!cards.length) return;

    var coarsePointer =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(pointer: coarse)").matches;
    if (coarsePointer) return;

    var tracked = [];
    for (var i = 0; i < cards.length; i++) {
      (function (card) {
        var st = {
          el: card,
          maxTilt: card.hasAttribute("data-depth-card") ? 11 : 6.5,
          tx: 0,
          ty: 0,
          rx: 0,
          ry: 0,
          hover: 0,
          targetHover: 0,
          mx: 50,
          my: 24,
          active: false,
          settled: true,
          cachedRect: null
        };
        tracked.push(st);

        card.addEventListener("pointerenter", function () {
          if (prefersReducedMotion()) return;
          st.cachedRect = card.getBoundingClientRect();
          st.active = true;
          st.settled = false;
          card.setAttribute("data-tilting", "true");
          st.targetHover = 1;
          scheduleDepthTick();
        });

        card.addEventListener("pointermove", function (e) {
          if (prefersReducedMotion()) return;
          var r = st.cachedRect || card.getBoundingClientRect();
          if (!r.width || !r.height) return;
          var x = clamp((e.clientX - r.left) / r.width, 0, 1);
          var y = clamp((e.clientY - r.top) / r.height, 0, 1);
          st.tx = (0.5 - y) * 2 * st.maxTilt;
          st.ty = (x - 0.5) * 2 * st.maxTilt;
          st.mx = x * 100;
          st.my = y * 100;
          st.settled = false;
          scheduleDepthTick();
        });

        card.addEventListener("pointerleave", function () {
          st.active = false;
          st.cachedRect = null;
          st.tx = 0;
          st.ty = 0;
          st.targetHover = 0;
          st.settled = false;
          scheduleDepthTick();
        });
      })(cards[i]);
    }

    window.addEventListener(
      "scroll",
      function () {
        for (var i = 0; i < tracked.length; i++) tracked[i].cachedRect = null;
      },
      { passive: true }
    );

    var depthRaf = 0;
    var depthLastT = 0;
    function scheduleDepthTick() {
      if (!depthRaf) {
        depthLastT = 0;
        setLoopActive("depth", true);
        depthRaf = requestAnimationFrame(stepDepth);
      }
    }

    function stepDepth(now) {
      depthRaf = 0;
      var dt = depthLastT ? Math.min(0.033, (now - depthLastT) / 1000) : 0.016;
      depthLastT = now;
      var anyMoving = false;

      for (var i = 0; i < tracked.length; i++) {
        var st = tracked[i];
        if (st.settled) continue;

        var rate = st.active ? 16 : 9;
        var factor = 1 - Math.exp(-dt * rate);
        st.rx = lerp(st.rx, st.tx, factor);
        st.ry = lerp(st.ry, st.ty, factor);
        st.hover = lerp(st.hover, st.targetHover, factor);

        var done =
          Math.abs(st.rx - st.tx) < 0.02 &&
          Math.abs(st.ry - st.ty) < 0.02 &&
          Math.abs(st.hover - st.targetHover) < 0.01;

        if (done) {
          st.rx = st.tx;
          st.ry = st.ty;
          st.hover = st.targetHover;
          st.settled = true;
          if (!st.active) {
            st.el.removeAttribute("data-tilting");
          }
        } else {
          anyMoving = true;
        }

        // Write normalized tilt units & shadow offsets once per rAF tick
        var rxUnit = st.rx / Math.max(1, st.maxTilt);
        var ryUnit = st.ry / Math.max(1, st.maxTilt);
        st.el.style.setProperty("--rx", st.rx.toFixed(2) + "deg");
        st.el.style.setProperty("--ry", st.ry.toFixed(2) + "deg");
        st.el.style.setProperty("--rx-unit", rxUnit.toFixed(3));
        st.el.style.setProperty("--ry-unit", ryUnit.toFixed(3));
        st.el.style.setProperty("--hover-y", (-3 * st.hover).toFixed(2) + "px");
        st.el.style.setProperty(
          "--depth",
          st.el.classList.contains("depth-showcase") ? "1" : st.hover.toFixed(3)
        );
        st.el.style.setProperty("--sheen-x", st.mx.toFixed(1) + "%");
        st.el.style.setProperty("--sheen-y", st.my.toFixed(1) + "%");
        st.el.style.setProperty("--sheen-o", (st.hover * 0.95).toFixed(3));
      }

      if (anyMoving) {
        depthRaf = requestAnimationFrame(stepDepth);
      } else {
        setLoopActive("depth", false);
      }
    }

    reducedMotionCallbacks.push(function () {
      if (prefersReducedMotion()) {
        for (var i = 0; i < tracked.length; i++) {
          var st = tracked[i];
          st.active = false;
          st.rx = 0;
          st.ry = 0;
          st.hover = 0;
          st.targetHover = 0;
          st.settled = true;
          st.el.removeAttribute("data-tilting");
          st.el.style.setProperty("--rx", "0deg");
          st.el.style.setProperty("--ry", "0deg");
          st.el.style.setProperty("--rx-unit", "0");
          st.el.style.setProperty("--ry-unit", "0");
          st.el.style.setProperty("--hover-y", "0px");
          st.el.style.setProperty("--depth", "0");
          st.el.style.setProperty("--sheen-o", "0");
        }
      }
    });
  }

  /* =========================================================================
     6. Magnetic Dot-Matrix Vector Field (Gaussian falloff + radial outward unit vector + sky blue highlight)
     ========================================================================= */
  function initMagneticFields() {
    var canvases = document.querySelectorAll("[data-magnetic-field]");
    for (var i = 0; i < canvases.length; i++) {
      attachMagneticField(canvases[i]);
    }
  }

  function attachMagneticField(canvas) {
    var ctx = canvas.getContext("2d");
    if (!ctx) return;

    var variant = canvas.getAttribute("data-magnetic-field") || "panel";
    var isHero = variant === "hero";
    var interactionHost = isHero
      ? canvas.closest(".hero") || canvas.parentElement
      : canvas;

    var w = 320;
    var h = 200;
    var dpr = 1;
    var dots = [];
    var targetPx = -9999;
    var targetPy = -9999;
    var ptrX = 0;
    var ptrY = 0;
    var presence = 0;
    var targetPresence = 0;
    var isVisible = true;
    var rafId = 0;
    var settled = true;

    function buildGrid() {
      var rect = canvas.getBoundingClientRect();
      if (rect.width < 10 || rect.height < 10) return;
      w = rect.width;
      h = rect.height;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);

      dots = [];
      var spacing = isHero ? 34 : 20;
      var cols = Math.max(4, Math.floor((w - spacing * 0.8) / spacing));
      var rows = Math.max(3, Math.floor((h - spacing * 0.8) / spacing));
      var offX = (w - (cols - 1) * spacing) * 0.5;
      var offY = (h - (rows - 1) * spacing) * 0.5;
      for (var r = 0; r < rows; r++) {
        for (var c = 0; c < cols; c++) {
          var bx = offX + c * spacing;
          var by = offY + r * spacing;
          dots.push({ bx: bx, by: by, x: bx, y: by, r: isHero ? 1.25 : 1.5, w: 0 });
        }
      }
      render();
    }

    function render() {
      if (!w || !h) return;
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      var baseR = isHero ? 210 : 190;
      var baseG = isHero ? 204 : 185;
      var baseB = isHero ? 196 : 176;
      var baseA = isHero ? 0.16 : 0.28;

      // Sky-blue highlight target RGB(56, 189, 248)
      var skyR = 56;
      var skyG = 189;
      var skyB = 248;

      for (var i = 0; i < dots.length; i++) {
        var d = dots[i];
        var t = d.w;
        if (t < 0.01) {
          ctx.fillStyle = "rgba(" + baseR + "," + baseG + "," + baseB + "," + baseA + ")";
        } else {
          var cr = Math.round(lerp(baseR, skyR, t));
          var cg = Math.round(lerp(baseG, skyG, t));
          var cb = Math.round(lerp(baseB, skyB, t));
          var ca = lerp(baseA, isHero ? 0.82 : 0.96, t).toFixed(3);
          ctx.fillStyle = "rgba(" + cr + "," + cg + "," + cb + "," + ca + ")";
        }
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.r, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }

    var lastT = 0;

    function step(now) {
      rafId = 0;
      if (!isVisible) return;

      var dt = lastT ? Math.min(0.06, (now - lastT) / 1000) : 0.016;
      lastT = now;

      if (prefersReducedMotion()) {
        targetPresence = 0;
      }

      var pK = 1 - Math.exp(-dt * 14);
      var ptrK = 1 - Math.exp(-dt * 22);
      var dotK = 1 - Math.exp(-dt * 18);

      presence = lerp(presence, targetPresence, pK);
      if (Math.abs(presence - targetPresence) <= 0.008) {
        presence = targetPresence;
      }
      if (targetPresence > 0.01) {
        ptrX = lerp(ptrX, targetPx, ptrK);
        ptrY = lerp(ptrY, targetPy, ptrK);
        if (Math.abs(ptrX - targetPx) <= 0.4) ptrX = targetPx;
        if (Math.abs(ptrY - targetPy) <= 0.4) ptrY = targetPy;
      }

      var sigma = isHero ? 132 : 76;
      var twoSigmaSq = 2 * sigma * sigma;
      var maxPush = isHero ? 18 : 13;
      var baseRadius = isHero ? 1.25 : 1.5;
      var maxExtraRadius = isHero ? 1.85 : 2.15;

      var stillMoving =
        presence !== targetPresence ||
        (targetPresence > 0.01 && (ptrX !== targetPx || ptrY !== targetPy));
      for (var i = 0; i < dots.length; i++) {
        var d = dots[i];
        var dx = d.bx - ptrX;
        var dy = d.by - ptrY;
        var dist2 = dx * dx + dy * dy;
        var targetW = presence > 0.005 ? Math.exp(-dist2 / twoSigmaSq) * presence : 0;

        var goalX = d.bx;
        var goalY = d.by;
        if (targetW > 0.003 && dist2 > 0.01) {
          var dist = Math.sqrt(dist2);
          // Outward radial unit vector push away from pointer
          goalX = d.bx + (dx / dist) * maxPush * targetW;
          goalY = d.by + (dy / dist) * maxPush * targetW;
        }
        var goalR = baseRadius + maxExtraRadius * targetW;

        d.x = lerp(d.x, goalX, dotK);
        d.y = lerp(d.y, goalY, dotK);
        d.r = lerp(d.r, goalR, dotK);
        d.w = lerp(d.w, targetW, dotK);

        if (
          Math.abs(d.x - goalX) > 0.04 ||
          Math.abs(d.y - goalY) > 0.04 ||
          Math.abs(d.w - targetW) > 0.006
        ) {
          stillMoving = true;
        } else {
          d.x = goalX;
          d.y = goalY;
          d.r = goalR;
          d.w = targetW;
        }
      }

      render();

      if (stillMoving) {
        rafId = requestAnimationFrame(step);
      } else {
        settled = true;
        setLoopActive("mag-" + variant, false);
      }
    }

    function wake() {
      if (prefersReducedMotion()) return;
      settled = false;
      if (!rafId && isVisible) {
        lastT = 0;
        setLoopActive("mag-" + variant, true);
        rafId = requestAnimationFrame(step);
      }
    }

    if (interactionHost) {
      interactionHost.addEventListener(
        "pointermove",
        function (e) {
          var rect = canvas.getBoundingClientRect();
          if (!rect.width) return;
          var x = e.clientX - rect.left;
          var y = e.clientY - rect.top;
          if (targetPresence < 0.05) {
            ptrX = x;
            ptrY = y;
          }
          targetPx = x;
          targetPy = y;
          targetPresence = 1;
          wake();
        },
        { passive: true }
      );
      interactionHost.addEventListener("pointerleave", function () {
        targetPresence = 0;
        wake();
      });
    }

    fontRedrawCallbacks.push(buildGrid);
    reducedMotionCallbacks.push(function () {
      if (prefersReducedMotion()) {
        targetPresence = 0;
        presence = 0;
        for (var i = 0; i < dots.length; i++) {
          dots[i].x = dots[i].bx;
          dots[i].y = dots[i].by;
          dots[i].w = 0;
          dots[i].r = isHero ? 1.25 : 1.5;
        }
        render();
      }
    });
    if (typeof ResizeObserver === "function") {
      new ResizeObserver(buildGrid).observe(canvas);
    }
    watchVisibility(canvas, function (vis) {
      isVisible = vis;
      if (!vis && rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
        setLoopActive("mag-" + variant, false);
      } else if (vis && !settled) {
        wake();
      }
    });

    buildGrid();
  }

  /* =========================================================================
     7. Shared Elastic WebGL2 Liquid-Glass Tab Pill on 5-Stage Pipeline
     ========================================================================= */
  var PILL_GLASS_FS =
    "#version 300 es\n" +
    "precision highp float;\n" +
    "in vec2 v_uv;\n" +
    "out vec4 fragColor;\n" +
    "uniform sampler2D u_bg;\n" +
    "uniform vec2 u_res;\n" +
    "uniform vec2 u_lensPos;\n" +
    "uniform vec2 u_lensHalf;\n" +
    "uniform float u_lensRadius;\n" +
    "uniform float u_dpr;\n" +
    "\n" +
    "float sdRoundBox(vec2 p, vec2 b, float r) {\n" +
    "  vec2 q = abs(p) - b + r;\n" +
    "  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;\n" +
    "}\n" +
    "\n" +
    "vec2 calcNormal(vec2 p, vec2 b, float r) {\n" +
    "  float e = 1.25 * u_dpr;\n" +
    "  vec2 g = vec2(\n" +
    "    sdRoundBox(p + vec2(e, 0.0), b, r) - sdRoundBox(p - vec2(e, 0.0), b, r),\n" +
    "    sdRoundBox(p + vec2(0.0, e), b, r) - sdRoundBox(p - vec2(0.0, e), b, r)\n" +
    "  );\n" +
    "  float l = length(g);\n" +
    "  return l > 1e-5 ? g / l : vec2(0.0);\n" +
    "}\n" +
    "\n" +
    "void main() {\n" +
    "  vec2 px = vec2(v_uv.x * u_res.x, (1.0 - v_uv.y) * u_res.y);\n" +
    "  vec2 p = px - u_lensPos;\n" +
    "  float d = sdRoundBox(p, u_lensHalf, u_lensRadius);\n" +
    "\n" +
    "  vec2 shadowOffset = vec2(2.0, 5.0) * u_dpr;\n" +
    "  float dShadow = sdRoundBox(p - shadowOffset, u_lensHalf, u_lensRadius);\n" +
    "  float shadowAlpha = (1.0 - smoothstep(-1.0 * u_dpr, 13.0 * u_dpr, dShadow)) * 0.14;\n" +
    "  if (d > 1.2 * u_dpr) {\n" +
    "    fragColor = vec4(vec3(0.07, 0.09, 0.14) * shadowAlpha, shadowAlpha);\n" +
    "    return;\n" +
    "  }\n" +
    "\n" +
    "  vec2 n = calcNormal(p, u_lensHalf, u_lensRadius);\n" +
    "  float bevel = min(u_lensRadius, min(u_lensHalf.x, u_lensHalf.y)) * 0.72;\n" +
    "  float edgeBand = smoothstep(-bevel, 0.0, d);\n" +
    "  float convex = pow(clamp(edgeBand, 0.0, 1.0), 1.45);\n" +
    "  float strength = min(10.5 * u_dpr, bevel * 0.45);\n" +
    "  vec2 uvDisp = (n * convex * strength) / u_res;\n" +
    "  vec2 shift = vec2(uvDisp.x, -uvDisp.y);\n" +
    "\n" +
    "  // RGB chromatic dispersion [1.12, 1.00, 0.88] along lens edge curvature\n" +
    "  vec3 refracted = vec3(\n" +
    "    texture(u_bg, clamp(v_uv - shift * 1.12, vec2(0.002), vec2(0.998))).r,\n" +
    "    texture(u_bg, clamp(v_uv - shift * 1.00, vec2(0.002), vec2(0.998))).g,\n" +
    "    texture(u_bg, clamp(v_uv - shift * 0.88, vec2(0.002), vec2(0.998))).b\n" +
    "  );\n" +
    "\n" +
    "  vec2 keyDir = normalize(vec2(-0.707, -0.707));\n" +
    "  vec2 fillDir = normalize(vec2(0.707, 0.707));\n" +
    "  float fresnel = pow(smoothstep(-4.5 * u_dpr, 0.0, d), 2.2);\n" +
    "  float keySpec = pow(max(dot(n, keyDir), 0.0), 2.5);\n" +
    "  float fillSpec = pow(max(dot(n, fillDir), 0.0), 3.3);\n" +
    "  float rim = fresnel * (0.24 + 0.56 * keySpec + 0.34 * fillSpec);\n" +
    "\n" +
    "  vec3 tint = mix(refracted, vec3(0.92, 0.96, 1.0), 0.14);\n" +
    "  tint += vec3(0.45, 0.72, 1.0) * rim * 0.78;\n" +
    "  float aa = 1.0 - smoothstep(-1.0 * u_dpr, 1.0 * u_dpr, d);\n" +
    "  float alpha = clamp(aa * mix(0.24, 0.76, edgeBand), 0.0, 0.90);\n" +
    "  fragColor = vec4(tint * alpha, alpha);\n" +
    "}\n";

  function initPipelineGlassIndicator() {
    var track = document.querySelector(".pipeline__steps");
    if (!track) return;

    var canvas = document.createElement("canvas");
    canvas.className = "pipeline__glass-canvas";
    canvas.setAttribute("aria-hidden", "true");
    track.appendChild(canvas);

    var dispCtx = canvas.getContext("2d");
    var engine = dispCtx ? getSharedWebGL2() : null;
    var prog = engine ? engine.getProgram("pill", PILL_GLASS_FS) : null;
    var bgCanvas = document.createElement("canvas");
    var tex = engine && prog ? engine.gl.createTexture() : null;

    var pillFallback = null;
    var uBg = null,
      uRes = null,
      uLensPos = null,
      uLensHalf = null,
      uLensRadius = null,
      uDpr = null;

    function bindUniforms() {
      if (!engine || !prog) return;
      var gl = engine.gl;
      uBg = gl.getUniformLocation(prog, "u_bg");
      uRes = gl.getUniformLocation(prog, "u_res");
      uLensPos = gl.getUniformLocation(prog, "u_lensPos");
      uLensHalf = gl.getUniformLocation(prog, "u_lensHalf");
      uLensRadius = gl.getUniformLocation(prog, "u_lensRadius");
      uDpr = gl.getUniformLocation(prog, "u_dpr");
    }
    bindUniforms();

    function ensureFallbackEl() {
      if (!pillFallback) {
        pillFallback = document.createElement("span");
        pillFallback.className = "pipeline__glass-pill";
        pillFallback.setAttribute("aria-hidden", "true");
        track.appendChild(pillFallback);
      }
      canvas.style.display = "none";
    }

    function updateEngineTag() {
      if (engine && !engine.lost && prog && tex && dispCtx) {
        canvas.setAttribute("data-engine", "webgl2-pill");
        canvas.style.display = "";
        if (pillFallback) pillFallback.style.display = "none";
      } else {
        ensureFallbackEl();
        if (pillFallback) pillFallback.style.display = "";
      }
    }
    updateEngineTag();

    var w = 600;
    var h = 92;
    var dpr = 1;
    var curLeft = 0;
    var curWidth = 100;
    var targetLeft = 0;
    var targetWidth = 100;
    var rafId = 0;
    var lastT = 0;

    function paintTrackSnapshot() {
      if (!engine || engine.lost || !tex || !w || !h) return;
      bgCanvas.width = Math.max(2, Math.round(w * dpr));
      bgCanvas.height = Math.max(2, Math.round(h * dpr));
      var bctx = bgCanvas.getContext("2d");
      if (!bctx) return;
      bctx.save();
      bctx.scale(dpr, dpr);
      bctx.fillStyle = "#FAF8F5";
      bctx.fillRect(0, 0, w, h);

      var steps = track.querySelectorAll(".step");
      var tRect = track.getBoundingClientRect();
      bctx.strokeStyle = "rgba(27, 79, 156, 0.12)";
      bctx.lineWidth = 1;
      bctx.beginPath();
      bctx.moveTo(6, 3.5);
      bctx.lineTo(w - 6, 3.5);
      bctx.moveTo(6, h - 3.5);
      bctx.lineTo(w - 6, h - 3.5);
      bctx.stroke();

      bctx.strokeStyle = "rgba(27, 79, 156, 0.24)";
      for (var i = 0; i < steps.length; i++) {
        var r = steps[i].getBoundingClientRect();
        var sx = r.left - tRect.left + track.scrollLeft;
        if (i > 0) {
          bctx.beginPath();
          bctx.moveTo(sx + 0.5, 4);
          bctx.lineTo(sx + 0.5, h - 4);
          bctx.stroke();
        }
      }
      bctx.restore();
      uploadCanvasTexture(engine.gl, tex, bgCanvas);
    }

    function drawPill() {
      if (!engine || engine.lost || !prog || !tex || !dispCtx) {
        ensureFallbackEl();
        pillFallback.style.transform = "translate3d(" + curLeft.toFixed(1) + "px, 0, 0)";
        pillFallback.style.width = curWidth.toFixed(1) + "px";
        return;
      }
      if (!w || !h || !canvas.width || !canvas.height) return;
      var gl = engine.gl;
      engine.ensureSize(canvas.width, canvas.height);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.disable(gl.BLEND);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(prog);
      engine.bindQuad(prog);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(uBg, 0);
      gl.uniform2f(uRes, canvas.width, canvas.height);
      var cx = (curLeft + curWidth * 0.5) * dpr;
      var cy = h * 0.5 * dpr;
      var hw = Math.max(18, curWidth * 0.5 - 6) * dpr;
      var hh = Math.max(14, h * 0.5 - 6) * dpr;
      gl.uniform2f(uLensPos, cx, cy);
      gl.uniform2f(uLensHalf, hw, hh);
      gl.uniform1f(uLensRadius, 12 * dpr);
      gl.uniform1f(uDpr, dpr);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      engine.copyTo2D(dispCtx, canvas.width, canvas.height);
    }

    function resize() {
      var rect = track.getBoundingClientRect();
      if (rect.width < 10 || rect.height < 10) return;
      var steps = track.querySelectorAll(".step");
      var lastStep = steps.length ? steps[steps.length - 1] : null;
      var contentW = lastStep ? lastStep.offsetLeft + lastStep.offsetWidth : 0;
      w = Math.max(rect.width, contentW);
      h = rect.height;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (dispCtx) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
        canvas.style.width = w + "px";
        canvas.style.height = h + "px";
        paintTrackSnapshot();
      }
      sync(true);
    }

    function sync(instant) {
      var activeBtn = track.querySelector(".step.is-active") || track.querySelector(".step");
      if (!activeBtn) return;
      var tRect = track.getBoundingClientRect();
      var bRect = activeBtn.getBoundingClientRect();
      targetLeft = bRect.left - tRect.left + track.scrollLeft;
      targetWidth = bRect.width;

      if (instant || prefersReducedMotion()) {
        curLeft = targetLeft;
        curWidth = targetWidth;
        drawPill();
        return;
      }

      if (!rafId) {
        lastT = 0;
        setLoopActive("pill", true);
        rafId = requestAnimationFrame(step);
      }
    }

    function step(now) {
      rafId = 0;
      var dt = lastT ? Math.min(0.033, (now - lastT) / 1000) : 0.016;
      lastT = now;
      var movingRight = targetLeft > curLeft;
      var leftRate = movingRight ? 12 : 21;
      var rightRate = movingRight ? 21 : 12;
      var leftFactor = 1 - Math.exp(-dt * leftRate);
      var rightFactor = 1 - Math.exp(-dt * rightRate);
      var curRight = curLeft + curWidth;
      var targetRight = targetLeft + targetWidth;
      curLeft = lerp(curLeft, targetLeft, leftFactor);
      curRight = lerp(curRight, targetRight, rightFactor);
      curWidth = Math.max(24, curRight - curLeft);

      drawPill();

      if (Math.abs(targetLeft - curLeft) > 0.35 || Math.abs(targetRight - curRight) > 0.35) {
        rafId = requestAnimationFrame(step);
      } else {
        curLeft = targetLeft;
        curWidth = targetWidth;
        drawPill();
        setLoopActive("pill", false);
      }
    }

    contextEventHandlers.push({
      onLost: function () {
        updateEngineTag();
        drawPill();
      },
      onRestored: function () {
        prog = engine ? engine.getProgram("pill", PILL_GLASS_FS) : null;
        tex = engine && prog ? engine.gl.createTexture() : null;
        bindUniforms();
        if (engine && tex) paintTrackSnapshot();
        updateEngineTag();
        drawPill();
      }
    });

    fontRedrawCallbacks.push(resize);
    window.addEventListener("theodic:langchange", function () {
      requestAnimationFrame(resize);
    });
    var obs = new MutationObserver(function () {
      sync(false);
    });
    obs.observe(track, {
      subtree: true,
      attributes: true,
      attributeFilter: ["class", "aria-selected"]
    });
    if (typeof ResizeObserver === "function") {
      new ResizeObserver(resize).observe(track);
    }
    requestAnimationFrame(resize);
  }

  /* =========================================================================
     Bootstrap All Optical & Continuity Modules
     ========================================================================= */
  function boot() {
    initLiquidGlassLens(document.querySelector("[data-webgl-lens]"));
    initFlutedGlassCurtain(document.querySelector("[data-webgl-fluted]"));
    initBezierNodeGraph(document.querySelector("[data-bezier-graph]"));
    initOpticalLoupe(document.querySelector("[data-optical-loupe]"));
    initSpatialDepthCards();
    initMagneticFields();
    initPipelineGlassIndicator();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot, { once: true });
  } else {
    boot();
  }
})();
