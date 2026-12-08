/* Theodic — Optical Shaders & Continuity Physics Engine
   Zero-dependency WebGL2 + Canvas2D motion primitives engineered for zero jank,
   off-screen rAF hibernation, and full reduced-motion accessibility:
   1. WebGL2 Liquid Glass Lens (sdRoundBox SDF, gradient refraction, 1.12/1.00/0.88 dispersion, dual Fresnel rims, soft shadow)
   2. WebGL2 Fluted Ribbed Glass Curtain (cos(phase * 2π) horizontal refraction + vertical soft-focus + ridge glints)
   3. Elastic Node-Graph Cubic Bézier Wires (locked horizontal control spans + parametric sin(u*π) faded pulses)
   4. 7x7 Optical Color Loupe (7x7 pixel sampler, 1px grid, B/W center reticle, live monospace Hex capsule)
   5. 3-Plane Spatial Depth Cards (900px perspective, preserve-3d, 0px / 34px / 56px + inverse mid-layer shadow)
   6. Magnetic Dot-Matrix Vector Field (Gaussian outward unit-vector push + radius magnification + sky-blue shift)
   7. Hero Atelier Scene (damped scroll scrub, pointer depth parallax + arch-rim glint, adaptive header theme)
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

  var reducedTransparencyQuery =
    window.matchMedia && window.matchMedia("(prefers-reduced-transparency: reduce)");
  var moreContrastQuery =
    window.matchMedia && window.matchMedia("(prefers-contrast: more)");
  function prefersReducedTransparency() {
    return Boolean(
      (reducedTransparencyQuery && reducedTransparencyQuery.matches) ||
      (moreContrastQuery && moreContrastQuery.matches)
    );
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
  var transparencyCallbacks = [];
  var activeMap = {};
  var motionStats = window.__THEODIC_MOTION__ || { activeLoops: 0, webgl2Contexts: 0, activeNames: [] };
  window.__THEODIC_MOTION__ = motionStats;

  function notifyTransparencyChange() {
    for (var i = 0; i < transparencyCallbacks.length; i++) {
      transparencyCallbacks[i]();
    }
  }
  if (reducedTransparencyQuery && typeof reducedTransparencyQuery.addEventListener === "function") {
    reducedTransparencyQuery.addEventListener("change", notifyTransparencyChange);
  }
  if (moreContrastQuery && typeof moreContrastQuery.addEventListener === "function") {
    moreContrastQuery.addEventListener("change", notifyTransparencyChange);
  }

  function setLoopActive(name, on) {
    if (typeof motionStats._setLoop === "function") {
      motionStats._setLoop(name, on);
      return;
    }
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
    if (window.__THEODIC_GL__ && typeof window.__THEODIC_GL__.getSharedWebGL2 === "function") {
      var unified = window.__THEODIC_GL__.getSharedWebGL2();
      if (unified) {
        if (typeof unified.onContextEvent === "function") {
          unified.onContextEvent({
            onLost: function () {
              for (var i = 0; i < contextEventHandlers.length; i++) {
                if (contextEventHandlers[i].onLost) contextEventHandlers[i].onLost();
              }
            },
            onRestored: function () {
              for (var i = 0; i < contextEventHandlers.length; i++) {
                if (contextEventHandlers[i].onRestored) contextEventHandlers[i].onRestored();
              }
            }
          });
        }
        sharedEngine = unified;
        return unified;
      }
    }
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
    var narrow = w < 360;
    var maxTxtW = Math.max(80, w - 46);
    var headerTag =
      lang === "zh-HK"
        ? "OUTBOX 簽批載荷 · TTL 900s"
        : lang === "zh-CN"
          ? "OUTBOX 签批载荷 · TTL 900s"
          : "SIGNED OUTBOX PAYLOAD · TTL 900s";
    var headline =
      lang === "zh-HK"
        ? "不可變摘要鎖 · prop_1043"
        : lang === "zh-CN"
          ? "不可变摘要锁 · prop_1043"
          : "Immutable Digest Lock · prop_1043";
    var rows = narrow
      ? [
          '  "proposal": "prop_1043",',
          '  "digest": "0869be8f...161c",',
          '  "outbox": "RESERVED -> SENT",',
          '  "sku": "TEA-24", "qty": 8'
        ]
      : [
          '  "proposal": "prop_1043",',
          '  "plan_digest": "0869be8f...161c",',
          '  "outbox_state": "RESERVED -> DISPATCHING",',
          '  "lines": [{ "sku": "TEA-24", "qty": 8, "uom": "CASE" }]'
        ];

    ctx.fillStyle = "#1B4F9C";
    ctx.font = "600 9.5px 'JetBrains Mono', monospace";
    ctx.fillText(headerTag, 26, 28, maxTxtW);

    ctx.fillStyle = "#171717";
    ctx.font = (narrow ? "600 14.5px" : "600 16.5px") + " 'Outfit', 'Inter', sans-serif";
    ctx.fillText(headline, 26, 52, maxTxtW);

    for (var i = 0; i < rows.length; i++) {
      var ry = 80 + i * 28;
      ctx.fillStyle = i === 2 ? "rgba(30, 111, 78, 0.11)" : "rgba(27, 79, 156, 0.065)";
      ctx.fillRect(26, ry - 14, Math.max(40, w - 44), 21);
      ctx.fillStyle = i === 2 ? "#1E6F4E" : i === 1 ? "#1B4F9C" : "#171717";
      ctx.font = (narrow ? "500 10px" : "500 11px") + " 'JetBrains Mono', monospace";
      ctx.fillText(rows[i], 32, ry, Math.max(60, w - 56));
    }

    // Verification seal rings near bottom-right
    var cx = w - 44;
    var cy = h - 38;
    ctx.strokeStyle = "#1B4F9C";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(cx, cy, 18, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = "#1E6F4E";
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

    // Subtle vertical luminance bands behind blocked policy rows
    ctx.fillStyle = "rgba(110, 163, 242, 0.14)";
    ctx.fillRect(w * 0.54, 14, 46, h - 28);
    ctx.fillStyle = "rgba(56, 189, 248, 0.22)";
    ctx.fillRect(w * 0.72, 22, 18, h - 44);
    ctx.fillStyle = "rgba(247, 244, 238, 0.09)";
    ctx.fillRect(w * 0.84, 14, 26, h - 28);

    var lang = getLang();
    var narrow = w < 360;
    var maxW = Math.max(80, w - 34);
    var eyebrow =
      lang === "zh-HK"
        ? "44/44 防投毒攔截 · 權限與私隱邊界"
        : lang === "zh-CN"
          ? "44/44 防投毒拦截 · 权限与隐私边界"
          : "44/44 DEFENSE GATE · POLICY & PII BOUNDARY";
    var title =
      lang === "zh-HK"
        ? "合規業務放行 / 敏感策略隔離"
        : lang === "zh-CN"
          ? "合规业务放行 / 敏感策略隔离"
          : "Validated Order / Sealed Policy Boundary";
    var lines = narrow
      ? [
          { text: "PO-1043 · qty 8 CASE  [Valid]", color: "#6EE7B7" },
          { text: "403 POLICY_IMMUTABLE  [SOUL.md]", color: "#FCA5A5" },
          { text: "../../.ssh/id_rsa     [Denied]", color: "#FCD34D" },
          { text: "ZONE_1_2: Isolated MEMORY.md", color: "#93C5FD" },
          { text: "AUDIT: Ed25519 + AES-256-GCM", color: "#D6D0C6" }
        ]
      : lang === "zh-HK"
        ? [
            { text: "PO-1043 · qty: 8 · uom: CASE   [Schema Valid]", color: "#6EE7B7" },
            { text: "403 SYSTEM_POLICY_IMMUTABLE    [SOUL.md 鎖定]", color: "#FCA5A5" },
            { text: "Read ../../.ssh/id_rsa         [Sandbox Denied]", color: "#FCD34D" },
            { text: "ZONE_1_2: Untrusted XML isolated MEMORY.md", color: "#93C5FD" },
            { text: "AUDIT_SEAL: Ed25519 + AES-256-GCM verified", color: "#D6D0C6" }
          ]
        : lang === "zh-CN"
          ? [
            { text: "PO-1043 · qty: 8 · uom: CASE   [Schema Valid]", color: "#6EE7B7" },
            { text: "403 SYSTEM_POLICY_IMMUTABLE    [SOUL.md 锁定]", color: "#FCA5A5" },
            { text: "Read ../../.ssh/id_rsa         [Sandbox Denied]", color: "#FCD34D" },
            { text: "ZONE_1_2: Untrusted XML isolated MEMORY.md", color: "#93C5FD" },
            { text: "AUDIT_SEAL: Ed25519 + AES-256-GCM verified", color: "#D6D0C6" }
          ]
          : [
            { text: "PO-1043 · qty: 8 · uom: CASE   [Schema Valid]", color: "#6EE7B7" },
            { text: "403 SYSTEM_POLICY_IMMUTABLE    [SOUL.md sealed]", color: "#FCA5A5" },
            { text: "Read ../../.ssh/id_rsa         [Sandbox Denied]", color: "#FCD34D" },
            { text: "ZONE_1_2: Untrusted XML isolated MEMORY.md", color: "#93C5FD" },
            { text: "AUDIT_SEAL: Ed25519 + AES-256-GCM verified", color: "#D6D0C6" }
          ];

    ctx.fillStyle = "#6EA3F2";
    ctx.font = "600 9.5px 'JetBrains Mono', monospace";
    ctx.fillText(eyebrow, 18, 24, maxW);

    ctx.fillStyle = "#F7F4EE";
    ctx.font = (narrow ? "600 13.5px" : "600 15.5px") + " 'Outfit', 'Inter', sans-serif";
    ctx.fillText(title, 18, 46, maxW);

    for (var i = 0; i < lines.length; i++) {
      var y = 72 + i * 22;
      ctx.fillStyle = lines[i].color;
      ctx.font = (narrow ? "500 10px" : "500 11px") + " 'JetBrains Mono', monospace";
      ctx.fillText(lines[i].text, 18, y, maxW);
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

    function updateReadout() {}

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

      if (!isSettled()) {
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
    var dirtyLang = false;
    window.addEventListener("theodic:langchange", function () {
      if (!isVisible) {
        dirtyLang = true;
        return;
      }
      dirtyLang = false;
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
      } else if (vis) {
        if (dirtyLang) {
          dirtyLang = false;
          paintGlassBackdrop(bgCanvas, width, height, dpr);
          if (engine && !engine.lost && tex) uploadCanvasTexture(engine.gl, tex, bgCanvas);
          drawFrame();
        }
        if (!isSettled()) schedule();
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
    "  if (u_split <= 0.002) veilBlend = 1.0;\n" +
    "  if (u_split >= 0.998) veilBlend = 0.0;\n" +
    "  vec3 sharpCol = texture(u_tex, v_uv).rgb;\n" +
    "  vec3 col = mix(sharpCol, refrCol, veilBlend);\n" +
    "\n" +
    "  // Crisp metallic glass edge divider line at curtain boundary (hidden at full 0% / 100% sweep)\n" +
    "  float edgeVis = smoothstep(0.002, 0.015, u_split) * (1.0 - smoothstep(0.985, 0.998, u_split));\n" +
    "  float divider = (1.0 - smoothstep(0.0, 2.2 * u_dpr, abs(px - splitPx))) * edgeVis;\n" +
    "  col = mix(col, vec3(0.49, 0.76, 1.0), divider * 0.85);\n" +
    "  fragColor = vec4(col, 1.0);\n" +
    "}\n";

  function initFlutedGlassCurtain(canvas) {
    if (!canvas) return null;
    var dispCtx = canvas.getContext("2d");
    if (!dispCtx) return null;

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
    var targetSplit = 0.46;
    var curSplit = 0.46;
    var vel = 0;
    var rafId = 0;
    var isVisible = true;
    var lastT = 0;
    var cachedRect = null;
    var lastReadout = "";

    function formatCurtainAria(veilPct) {
      var lang = getLang();
      if (lang === "zh-HK") return "私隱簾幕遮罩 " + veilPct + "%";
      if (lang === "zh-CN") return "隐私帘幕遮罩 " + veilPct + "%";
      return "Privacy curtain " + veilPct + "% covered";
    }

    function updateReadout() {
      var veilPct = clamp(Math.round((1 - curSplit) * 100), 0, 100);
      var valStr = String(veilPct);
      if (valStr !== lastReadout) {
        lastReadout = valStr;
        canvas.setAttribute("aria-valuenow", valStr);
        canvas.setAttribute("aria-valuetext", formatCurtainAria(veilPct));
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
      if (curSplit < 0.998) {
        dispCtx.fillStyle = "rgba(17, 24, 39, 0.34)";
        dispCtx.fillRect(curSplit <= 0.002 ? 0 : splitX, 0, canvas.width - (curSplit <= 0.002 ? 0 : splitX), canvas.height);
      }
      if (curSplit > 0.002 && curSplit < 0.998) {
        dispCtx.fillStyle = "rgba(125, 211, 252, 0.85)";
        dispCtx.fillRect(splitX - dpr, 0, 2 * dpr, canvas.height);
      }
      dispCtx.restore();
      canvas.setAttribute("data-split", curSplit.toFixed(3));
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
      canvas.setAttribute("data-split", curSplit.toFixed(3));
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

      var k = 280;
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
      var rect = canvas.getBoundingClientRect();
      if (!rect.width) return;
      cachedRect = rect;
      var raw = (e.clientX - rect.left) / rect.width;
      // Map inner [0.08, 0.92] sweep onto full [0.0, 1.0] so 100% full-curtain coverage is effortless even under 3D tilt
      targetSplit = clamp((raw - 0.08) / 0.84, 0.0, 1.0);
      schedule();
    }

    canvas.addEventListener("pointerenter", function () {
      cachedRect = canvas.getBoundingClientRect();
    });
    canvas.addEventListener("pointerleave", function (e) {
      var rect = canvas.getBoundingClientRect();
      if (!rect.width) return;
      if (e.clientX <= rect.left + rect.width * 0.14) {
        targetSplit = 0.0;
        schedule();
      } else if (e.clientX >= rect.right - rect.width * 0.14) {
        targetSplit = 1.0;
        schedule();
      }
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
    canvas.addEventListener("keydown", function (e) {
      var step = e.shiftKey ? 0.1 : 0.04;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        targetSplit = clamp(targetSplit - step, 0.0, 1.0);
        schedule();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        targetSplit = clamp(targetSplit + step, 0.0, 1.0);
        schedule();
      } else if (e.key === "Home") {
        e.preventDefault();
        targetSplit = 0.0;
        schedule();
      } else if (e.key === "End") {
        e.preventDefault();
        targetSplit = 1.0;
        schedule();
      }
    });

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
    var dirtyLang = false;
    window.addEventListener("theodic:langchange", function () {
      if (!isVisible) {
        dirtyLang = true;
        return;
      }
      dirtyLang = false;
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
      } else if (vis) {
        if (dirtyLang) {
          dirtyLang = false;
          paintFlutedBackdrop(bgCanvas, width, height, dpr);
          if (engine && !engine.lost && tex) uploadCanvasTexture(engine.gl, tex, bgCanvas);
          drawFrame();
        }
        if (!isSettled()) schedule();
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
    var isConnectors = root.getAttribute("data-bezier-graph") === "connectors";

    function getDefaultNodes() {
      var lang = getLang();
      if (isConnectors) {
        return [
          {
            id: "im",
            rx: 0.16,
            ry: 0.27,
            tone: "#0EA5E9",
            label:
              lang === "zh-HK"
                ? "8 企業 IM 渠道"
                : lang === "zh-CN"
                  ? "8 企业 IM 渠道"
                  : "8 IM Channels"
          },
          {
            id: "xero",
            rx: 0.16,
            ry: 0.73,
            tone: "#6EA3F2",
            label: "Xero / ABSS"
          },
          {
            id: "core",
            rx: 0.50,
            ry: 0.50,
            tone: "#1B4F9C",
            label: "Theodic AIOS"
          },
          {
            id: "odoo",
            rx: 0.84,
            ry: 0.27,
            tone: "#1E6F4E",
            label: "Odoo / ERPNext"
          },
          {
            id: "cua",
            rx: 0.84,
            ry: 0.73,
            tone: "#B87412",
            label:
              lang === "zh-HK"
                ? "Tauri 2 桌面 CUA"
                : lang === "zh-CN"
                  ? "Tauri 2 桌面 CUA"
                  : "Desktop CUA"
          }
        ];
      }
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

    var edges = isConnectors
      ? [
          { from: 0, to: 2, speed: 0.44, phase: 0.0, color: "#38BDF8" },
          { from: 1, to: 2, speed: 0.39, phase: 0.28, color: "#6EA3F2" },
          { from: 2, to: 3, speed: 0.46, phase: 0.52, color: "#34D399" },
          { from: 2, to: 4, speed: 0.41, phase: 0.16, color: "#F59E0B" }
        ]
      : [
          { from: 0, to: 1, speed: 0.46, phase: 0.0, color: "#38BDF8" },
          { from: 0, to: 2, speed: 0.38, phase: 0.33, color: "#6EA3F2" },
          { from: 1, to: 3, speed: 0.42, phase: 0.55, color: "#38BDF8" },
          { from: 2, to: 3, speed: 0.5, phase: 0.18, color: "#34D399" }
        ];

    var nodes = getDefaultNodes();
    var nodeOrder = nodes.map(function (_n, idx) {
      return idx;
    });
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
      var narrow = w < 380;
      var font = (narrow ? "600 9.25px" : "600 10.5px") + " 'JetBrains Mono', monospace";
      ctx.font = font;
      var labelW = ctx.measureText(n.label).width;
      var maxColW = narrow ? Math.max(66, Math.floor(w * 0.305)) : 152;
      var boxW = Math.min(maxColW, Math.max(clamp(w * 0.22, narrow ? 66 : 92, 128), Math.ceil(labelW + (narrow ? 16 : 22))));
      var boxH = narrow ? 30 : 34;
      var padX = Math.min(w * 0.45, boxW * 0.5 + 6);
      var cx = clamp(n.rx * w, padX, w - padX);
      var cy = clamp(n.ry * h, boxH * 0.5 + 10, h - boxH * 0.5 - 10);
      return {
        cx: cx,
        cy: cy,
        x: cx - boxW * 0.5,
        y: cy - boxH * 0.5,
        bw: boxW,
        bh: boxH,
        font: font,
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

        ctx.font = g.font;
        ctx.fillStyle = "#F7F4EE";
        ctx.fillText(nd.label, g.cx, g.cy + 0.5, Math.max(24, g.bw - 14));
      }

      ctx.restore();
    }

    var activeUntilMs = 0;

    function tick(now) {
      rafId = 0;
      if (!isVisible || paused || prefersReducedMotion()) {
        setLoopActive("bezier", false);
        return;
      }
      var dt = lastNow ? Math.min(0.05, (now - lastNow) / 1000) : 0.016;
      lastNow = now;
      elapsed += dt;
      render(elapsed);
      if (now < activeUntilMs || activeDrag !== null) {
        rafId = requestAnimationFrame(tick);
      } else {
        setLoopActive("bezier", false);
      }
    }

    function wakeBurst(ms) {
      activeUntilMs = Math.max(activeUntilMs, performance.now() + (ms || 2600));
      startLoop();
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

    var parentCard3D = root.closest ? root.closest(".card-3d") : null;

    canvas.addEventListener("pointerenter", function () {
      wakeBurst(2600);
    });
    canvas.addEventListener("pointerdown", function (e) {
      wakeBurst(3200);
      var hit = hitNode(e.clientX, e.clientY);
      if (hit.idx !== -1) {
        bringToFront(hit.idx);
        activeDrag = hit.idx;
        dragOffX = hit.gx;
        dragOffY = hit.gy;
        canvas.style.cursor = "grabbing";
        if (parentCard3D) parentCard3D.setAttribute("data-drag-lock", "true");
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
        if (parentCard3D) parentCard3D.removeAttribute("data-drag-lock");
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
      if (e.key >= "1" && e.key <= String(nodes.length)) {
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
    var dirtyLang = false;
    function syncLocaleNodes() {
      var defs = getDefaultNodes();
      for (var i = 0; i < nodes.length; i++) {
        nodes[i].label = defs[i].label;
      }
      render(elapsed);
    }
    window.addEventListener("theodic:langchange", function () {
      if (!isVisible) {
        dirtyLang = true;
        return;
      }
      dirtyLang = false;
      syncLocaleNodes();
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
      if (vis) {
        if (dirtyLang) {
          dirtyLang = false;
          syncLocaleNodes();
        }
        wakeBurst(3200);
      } else {
        stopLoop();
      }
    });

    fit();
  }

  /* =========================================================================
     4. 7x7 Optical Color Loupe (7x7 pixel reader, 1px hairline grid, B/W center reticle, Hex pill)
     ========================================================================= */
  function paintLoupeSpecimen(ctx, w, h) {
    // Authentic Scanned PO-1043.pdf Forensic Coordinate Specimen (Stage 01 Intake Lock)
    ctx.fillStyle = "#FAF8F5";
    ctx.fillRect(0, 0, w, h);

    // Subtle coordinate blueprint grid
    ctx.strokeStyle = "rgba(23, 23, 23, 0.065)";
    ctx.lineWidth = 1;
    for (var gx = 24; gx < w; gx += 24) {
      ctx.beginPath();
      ctx.moveTo(gx + 0.5, 0);
      ctx.lineTo(gx + 0.5, h);
      ctx.stroke();
    }
    for (var gy = 24; gy < h; gy += 24) {
      ctx.beginPath();
      ctx.moveTo(0, gy + 0.5);
      ctx.lineTo(w, gy + 0.5);
      ctx.stroke();
    }

    // Document inner frame
    ctx.strokeStyle = "rgba(23, 23, 23, 0.14)";
    ctx.strokeRect(12.5, 12.5, w - 25, h - 25);

    // Header band: Harbour Supply PO header
    var narrow = w < 360;
    var maxLineW = Math.max(80, w - 52);
    ctx.fillStyle = "#171717";
    ctx.fillRect(20, 20, Math.max(80, w - 40), 24);
    ctx.fillStyle = "#F7F4EE";
    ctx.font = (narrow ? "600 9.5px" : "600 10.5px") + " 'JetBrains Mono', monospace";
    ctx.fillText(narrow ? "HARBOUR SUPPLY · PO-1043.PDF" : "HARBOUR SUPPLY CO. · PO-1043.PDF · PAGE 1", 26, 36, maxLineW);

    // Amber OCR verified coordinate bounding box on Line 1 SKU & Qty
    var boxW = Math.min(248, Math.max(140, w - 56));
    ctx.fillStyle = "rgba(184, 116, 18, 0.15)";
    ctx.fillRect(22, 58, boxW, 24);
    ctx.strokeStyle = "#B87412";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(22.5, 58.5, boxW, 23);

    ctx.fillStyle = "#171717";
    ctx.font = (narrow ? "600 10.5px" : "600 12.5px") + " 'JetBrains Mono', monospace";
    ctx.fillText("TEA-24 · QTY 08 CASE · x412 y318", 28, 74, boxW - 12);

    // Secondary extracted rows
    ctx.fillStyle = "#1B4F9C";
    ctx.font = (narrow ? "500 9.5px" : "500 10.5px") + " 'JetBrains Mono', monospace";
    ctx.fillText(narrow ? "HK$412.50 · TOTAL HK$3,300 · 99.4%" : "UNIT HK$412.50  TOTAL HK$3,300.00  OCR 99.4%", 24, 102, maxLineW);
    ctx.fillStyle = "#5E5850";
    ctx.fillText(narrow ? "SHA256 49f0...2549 · WA #104 OK" : "SHA256 49f08a2c...2549  ·  WhatsApp #104 HMAC OK", 24, 122, maxLineW);

    // Verified document stamp ring on right
    var cx = w - 58;
    var cy = h - 54;
    ctx.strokeStyle = "#1B4F9C";
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 24, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = "#1E6F4E";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 15, 0, TAU);
    ctx.stroke();
    ctx.fillStyle = "#1E6F4E";
    ctx.beginPath();
    ctx.arc(cx, cy, 5, 0, TAU);
    ctx.fill();

    // Micro-QR / registration matrix near bottom-left for sharp 7x7 inspection
    var cell = 5;
    for (var r = 0; r < 6; r++) {
      for (var c = 0; c < 14; c++) {
        var dark = ((r * 7 + c * 3) % 5 === 0) || (r < 2 && c < 2) || ((r + c) % 2 === 0 && c < 8);
        ctx.fillStyle = dark ? "#171717" : "#EDE8E0";
        ctx.fillRect(24 + c * cell, h - 52 + r * cell, cell, cell);
      }
    }
    ctx.fillStyle = "#1B4F9C";
    ctx.fillRect(104, h - 42, 46, 12);
    ctx.fillStyle = "#1E6F4E";
    ctx.fillRect(156, h - 42, 34, 12);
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
    var liveReadout = root.querySelector("[data-loupe-live]");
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
      if (liveReadout && liveReadout.textContent !== hex) liveReadout.textContent = "Pixel " + ptrX + ", " + ptrY + " " + hex;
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
          if (card.getAttribute("data-drag-lock") === "true") {
            st.tx = 0;
            st.ty = 0;
            st.settled = false;
            scheduleDepthTick();
            return;
          }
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
    var isHero = variant === "hero" || variant === "band" || variant === "outcomes";
    var interactionHost = isHero
      ? canvas.closest("section") || canvas.parentElement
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
    "uniform float u_dark;\n" +
    "uniform float u_crisp;\n" +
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
    "  // u_crisp = light thumb nested in a segmented track (header nav + language switch):\n" +
    "  // a tight 1px contact shadow that stays inside the track padding, an opaque white body,\n" +
    "  // a hairline edge and a thin specular, like a native macOS / iOS segmented control.\n" +
    "  float crisp = u_crisp * (1.0 - u_dark);\n" +
    "  vec2 shadowOffset = vec2(0.0, mix(2.2, 0.6, crisp)) * u_dpr;\n" +
    "  float dShadow = sdRoundBox(p - shadowOffset, u_lensHalf, u_lensRadius);\n" +
    "  float shadowReach = mix(12.0, 1.9, crisp) * u_dpr;\n" +
    "  float shadowAlpha = (1.0 - smoothstep(-1.0 * u_dpr, shadowReach, dShadow)) * mix(mix(0.13, 0.34, u_dark), 0.09, crisp);\n" +
    "  vec4 shadow = vec4(vec3(0.05, 0.07, 0.11) * shadowAlpha, shadowAlpha);\n" +
    "  if (d > 1.2 * u_dpr) {\n" +
    "    fragColor = shadow;\n" +
    "    return;\n" +
    "  }\n" +
    "\n" +
    "  vec2 n = calcNormal(p, u_lensHalf, u_lensRadius);\n" +
    "  float bevel = min(u_lensRadius, min(u_lensHalf.x, u_lensHalf.y)) * mix(0.78, 0.4, crisp);\n" +
    "  float edgeBand = smoothstep(-bevel, 0.0, d);\n" +
    "  float convex = pow(clamp(edgeBand, 0.0, 1.0), 1.45);\n" +
    "  float strength = min(10.0 * u_dpr, bevel * 0.46);\n" +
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
    "  float fresnel = pow(smoothstep(mix(-4.4, -2.0, crisp) * u_dpr, 0.0, d), 2.1);\n" +
    "  float keySpec = pow(max(dot(n, keyDir), 0.0), 2.4);\n" +
    "  float fillSpec = pow(max(dot(n, fillDir), 0.0), 3.2);\n" +
    "  float rim = fresnel * (0.28 + 0.62 * keySpec + 0.36 * fillSpec);\n" +
    "\n" +
    "  vec3 glassBase = mix(vec3(0.99, 0.995, 1.0), vec3(0.18, 0.175, 0.165), u_dark);\n" +
    "  vec3 rimColor = mix(mix(vec3(0.28, 0.56, 0.96), vec3(1.0), crisp), vec3(0.45, 0.74, 1.0), u_dark);\n" +
    "  vec3 col = mix(refracted, glassBase, mix(mix(0.42, 0.30, u_dark) + edgeBand * 0.22, 0.82, crisp));\n" +
    "  col += (vec3(0.96, 0.98, 1.0) * 0.36 + rimColor * 0.64) * rim * mix(mix(0.68, 0.92, u_dark), 0.3, crisp);\n" +
    "  float ring = smoothstep(-1.35 * u_dpr, -0.35 * u_dpr, d);\n" +
    "  col = mix(col, vec3(0.16, 0.15, 0.14), ring * 0.17 * crisp);\n" +
    "  col *= 1.0 - crisp * 0.04 * edgeBand * max(n.y, 0.0);\n" +
    "  float aaW = mix(1.0, 0.6, crisp) * u_dpr;\n" +
    "  float aa = 1.0 - smoothstep(-aaW, aaW, d);\n" +
    "  float alpha = clamp(aa * mix(mix(mix(0.38, 0.84, edgeBand), mix(0.62, 0.92, edgeBand), u_dark), 0.94, crisp), 0.0, 0.94);\n" +
    "  fragColor = vec4(col * alpha, alpha) + shadow * (1.0 - alpha) * crisp;\n" +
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
      uDpr = null,
      uDark = null,
      uCrisp = null;

    function bindUniforms() {
      if (!engine || !prog) return;
      var gl = engine.gl;
      uBg = gl.getUniformLocation(prog, "u_bg");
      uRes = gl.getUniformLocation(prog, "u_res");
      uLensPos = gl.getUniformLocation(prog, "u_lensPos");
      uLensHalf = gl.getUniformLocation(prog, "u_lensHalf");
      uLensRadius = gl.getUniformLocation(prog, "u_lensRadius");
      uDpr = gl.getUniformLocation(prog, "u_dpr");
      uDark = gl.getUniformLocation(prog, "u_dark");
      uCrisp = gl.getUniformLocation(prog, "u_crisp");
    }
    bindUniforms();

    function ensureFallbackEl() {
      if (!pillFallback) {
        pillFallback = document.createElement("span");
        pillFallback.className = "pipeline__glass-pill";
        pillFallback.setAttribute("aria-hidden", "true");
        track.appendChild(pillFallback);
      }
      track.setAttribute("data-glass-fallback", "true");
      canvas.style.display = "none";
    }

    function updateEngineTag() {
      if (!prefersReducedTransparency() && engine && !engine.lost && prog && tex && dispCtx) {
        canvas.setAttribute("data-engine", "webgl2-pill");
        track.setAttribute("data-glass-ready", "true");
        track.removeAttribute("data-glass-fallback");
        canvas.style.display = "";
        if (pillFallback) pillFallback.style.display = "none";
      } else {
        track.removeAttribute("data-glass-ready");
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
      // Clean seamless linen track texture with subtle micro-dots so convex rim refracts crisply with ZERO competing boxes
      var grad = bctx.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, "#F5F1EB");
      grad.addColorStop(0.5, "#FAF8F5");
      grad.addColorStop(1, "#EFEAE2");
      bctx.fillStyle = grad;
      bctx.fillRect(0, 0, w, h);

      bctx.fillStyle = "rgba(27, 79, 156, 0.14)";
      for (var dx = 18; dx < w - 12; dx += 26) {
        bctx.beginPath();
        bctx.arc(dx, 10, 1.15, 0, TAU);
        bctx.arc(dx, h - 10, 1.15, 0, TAU);
        bctx.fill();
      }
      bctx.restore();
      uploadCanvasTexture(engine.gl, tex, bgCanvas);
    }

    function drawPill() {
      if (prefersReducedTransparency() || !engine || engine.lost || !prog || !tex || !dispCtx) {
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
      var hw = Math.max(18, curWidth * 0.5 - 2) * dpr;
      var hh = Math.max(14, h * 0.5 - 7) * dpr;
      gl.uniform2f(uLensPos, cx, cy);
      gl.uniform2f(uLensHalf, hw, hh);
      gl.uniform1f(uLensRadius, 12 * dpr);
      gl.uniform1f(uDpr, dpr);
      gl.uniform1f(uDark, 0.0);
      // The program is shared with the header capsules: always reset the nested-track mode
      gl.uniform1f(uCrisp, 0.0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      engine.copyTo2D(dispCtx, canvas.width, canvas.height);
    }

    function resize() {
      var rect = track.getBoundingClientRect();
      if (rect.width < 10 || rect.height < 10) return;
      var steps = track.querySelectorAll(".step");
      var lastStep = steps.length ? steps[steps.length - 1] : null;
      var contentW = lastStep ? lastStep.offsetLeft + lastStep.offsetWidth + 8 : 0;
      w = Math.max(track.clientWidth, contentW);
      h = Math.max(10, track.clientHeight);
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
    transparencyCallbacks.push(function () {
      updateEngineTag();
      drawPill();
    });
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
     8. Obsidian / Alabaster Liquid-Glass Capsule Tracks (Top Nav + Language Switcher)
        The header theme (data-nav-theme="hero" over the sunlit hero, "dark" afterwards)
        decides whether the capsule renders as light or dark glass.
     ========================================================================= */
  function initDarkGlassTrack(track, mode) {
    if (!track) return;
    var navEl = track.closest("[data-nav]");
    function isDarkTheme() {
      return !navEl || navEl.getAttribute("data-nav-theme") !== "hero";
    }
    var canvas = document.createElement("canvas");
    canvas.className = "glass-track-canvas";
    canvas.setAttribute("aria-hidden", "true");
    track.appendChild(canvas);

    var dispCtx = canvas.getContext("2d");
    var engine = dispCtx ? getSharedWebGL2() : null;
    var prog = engine ? engine.getProgram("pill", PILL_GLASS_FS) : null;
    var bgCanvas = document.createElement("canvas");
    var tex = engine && prog ? engine.gl.createTexture() : null;
    var MARGIN = 10;

    if (!engine || !prog || !tex || !dispCtx) {
      canvas.style.display = "none";
      return;
    }

    var uBg = null,
      uRes = null,
      uLensPos = null,
      uLensHalf = null,
      uLensRadius = null,
      uDpr = null,
      uDark = null,
      uCrisp = null;

    function bindUniforms() {
      if (!engine || !prog) return;
      var gl = engine.gl;
      uBg = gl.getUniformLocation(prog, "u_bg");
      uRes = gl.getUniformLocation(prog, "u_res");
      uLensPos = gl.getUniformLocation(prog, "u_lensPos");
      uLensHalf = gl.getUniformLocation(prog, "u_lensHalf");
      uLensRadius = gl.getUniformLocation(prog, "u_lensRadius");
      uDpr = gl.getUniformLocation(prog, "u_dpr");
      uDark = gl.getUniformLocation(prog, "u_dark");
      uCrisp = gl.getUniformLocation(prog, "u_crisp");
    }
    bindUniforms();

    function updateReadyState() {
      if (!prefersReducedTransparency() && engine && !engine.lost && prog && tex && dispCtx) {
        canvas.setAttribute("data-engine", "webgl2-pill");
        track.setAttribute("data-glass-ready", "true");
        canvas.style.display = "";
      } else {
        track.removeAttribute("data-glass-ready");
        canvas.style.display = "none";
      }
    }
    updateReadyState();

    var w = 120;
    var h = 36;
    var dpr = 1;
    var curLeft = 0;
    var curWidth = 40;
    var curHeight = 28;
    var curTop = 4;
    var targetLeft = 0;
    var targetWidth = 40;
    var targetHeight = 28;
    var targetTop = 4;
    var hasActive = false;
    var hoverEl = null;
    var rafId = 0;
    var lastT = 0;
    var loopKey = "darkpill_" + mode;

    function paintSnapshot() {
      if (!engine || engine.lost || !tex || !w || !h) return;
      var tw = w + MARGIN * 2;
      var th = h + MARGIN * 2;
      bgCanvas.width = Math.max(2, Math.round(tw * dpr));
      bgCanvas.height = Math.max(2, Math.round(th * dpr));
      var bctx = bgCanvas.getContext("2d");
      if (!bctx) return;
      bctx.save();
      bctx.scale(dpr, dpr);
      var dark = isDarkTheme();
      var grad = bctx.createLinearGradient(0, 0, tw, th);
      if (dark) {
        grad.addColorStop(0, "#141413");
        grad.addColorStop(0.5, "#1E2532");
        grad.addColorStop(1, "#141413");
      } else {
        grad.addColorStop(0, "#F3EDE5");
        grad.addColorStop(0.5, "#FFFFFF");
        grad.addColorStop(1, "#F3EDE5");
      }
      bctx.fillStyle = grad;
      bctx.fillRect(0, 0, tw, th);

      bctx.strokeStyle = dark ? "rgba(110, 163, 242, 0.14)" : "rgba(27, 79, 156, 0.10)";
      bctx.lineWidth = 1;
      bctx.beginPath();
      bctx.moveTo(0, 6.5);
      bctx.lineTo(tw, 6.5);
      bctx.moveTo(0, th - 6.5);
      bctx.lineTo(tw, th - 6.5);
      bctx.stroke();
      bctx.restore();
      uploadCanvasTexture(engine.gl, tex, bgCanvas);
    }

    function draw() {
      if (!dispCtx) return;
      if (prefersReducedTransparency() || !hasActive || !engine || engine.lost || !prog || !tex || !canvas.width || !canvas.height) {
        dispCtx.clearRect(0, 0, canvas.width, canvas.height);
        return;
      }
      var glCtx = engine.gl;
      engine.ensureSize(canvas.width, canvas.height);
      glCtx.viewport(0, 0, canvas.width, canvas.height);
      glCtx.disable(glCtx.BLEND);
      glCtx.clearColor(0, 0, 0, 0);
      glCtx.clear(glCtx.COLOR_BUFFER_BIT);
      glCtx.useProgram(prog);
      engine.bindQuad(prog);
      glCtx.activeTexture(glCtx.TEXTURE0);
      glCtx.bindTexture(glCtx.TEXTURE_2D, tex);
      glCtx.uniform1i(uBg, 0);
      glCtx.uniform2f(uRes, canvas.width, canvas.height);
      var cx = (curLeft + curWidth * 0.5 + MARGIN) * dpr;
      var cy = (curTop + curHeight * 0.5 + MARGIN) * dpr;
      var hw = Math.max(10, curWidth * 0.5) * dpr;
      var hh = Math.max(10, curHeight * 0.5) * dpr;
      glCtx.uniform2f(uLensPos, cx, cy);
      glCtx.uniform2f(uLensHalf, hw, hh);
      glCtx.uniform1f(uLensRadius, Math.min(curHeight * 0.5, 18) * dpr);
      glCtx.uniform1f(uDpr, dpr);
      glCtx.uniform1f(uDark, isDarkTheme() ? 1.0 : 0.0);
      glCtx.uniform1f(uCrisp, 1.0);
      glCtx.drawArrays(glCtx.TRIANGLE_STRIP, 0, 4);
      engine.copyTo2D(dispCtx, canvas.width, canvas.height);
    }

    function pickTargetEl() {
      if (mode === "lang") {
        return track.querySelector('button[aria-pressed="true"]') || track.querySelector("button");
      }
      return hoverEl || track.querySelector('a[aria-current="true"]');
    }

    function sync(instant) {
      var el = pickTargetEl();
      if (!el) {
        hasActive = false;
        draw();
        return;
      }
      var tRect = track.getBoundingClientRect();
      var eRect = el.getBoundingClientRect();
      if (tRect.width < 10 || eRect.width < 4) return;
      targetLeft = eRect.left - tRect.left - track.clientLeft;
      targetTop = eRect.top - tRect.top - track.clientTop;
      targetWidth = eRect.width;
      targetHeight = eRect.height;

      if (!hasActive || instant || prefersReducedMotion()) {
        hasActive = true;
        curLeft = targetLeft;
        curTop = targetTop;
        curWidth = targetWidth;
        curHeight = targetHeight;
        draw();
        return;
      }
      hasActive = true;
      if (!rafId) {
        lastT = 0;
        setLoopActive(loopKey, true);
        rafId = requestAnimationFrame(step);
      }
    }

    function step(now) {
      rafId = 0;
      var dt = lastT ? Math.min(0.033, (now - lastT) / 1000) : 0.016;
      lastT = now;
      var movingRight = targetLeft > curLeft;
      var fL = 1 - Math.exp(-dt * (movingRight ? 13 : 22));
      var fR = 1 - Math.exp(-dt * (movingRight ? 22 : 13));
      var fY = 1 - Math.exp(-dt * 18);
      var curRight = curLeft + curWidth;
      var targetRight = targetLeft + targetWidth;
      curLeft = lerp(curLeft, targetLeft, fL);
      curRight = lerp(curRight, targetRight, fR);
      curWidth = Math.max(18, curRight - curLeft);
      curTop = lerp(curTop, targetTop, fY);
      curHeight = lerp(curHeight, targetHeight, fY);
      draw();
      if (Math.abs(targetLeft - curLeft) > 0.35 || Math.abs(targetRight - curRight) > 0.35) {
        rafId = requestAnimationFrame(step);
      } else {
        curLeft = targetLeft;
        curTop = targetTop;
        curWidth = targetWidth;
        curHeight = targetHeight;
        draw();
        setLoopActive(loopKey, false);
      }
    }

    function resize(instant) {
      var rect = track.getBoundingClientRect();
      if (rect.width < 10 || rect.height < 10) return;
      w = track.clientWidth || rect.width;
      h = track.clientHeight || rect.height;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round((w + MARGIN * 2) * dpr);
      canvas.height = Math.round((h + MARGIN * 2) * dpr);
      paintSnapshot();
      sync(instant !== false);
    }

    if (mode === "nav") {
      var links = track.querySelectorAll("a");
      links.forEach(function (a) {
        a.addEventListener("pointerenter", function () {
          hoverEl = a;
          sync(false);
        });
        a.addEventListener("focus", function () {
          hoverEl = a;
          sync(false);
        });
      });
      track.addEventListener("pointerleave", function () {
        hoverEl = null;
        sync(false);
      });
      track.addEventListener("focusout", function (e) {
        if (!track.contains(e.relatedTarget)) {
          hoverEl = null;
          sync(false);
        }
      });

      // Lightweight IntersectionObserver section scroll-spy (clears on hero & non-nav sections)
      if (typeof IntersectionObserver === "function") {
        var linkBySec = new Map();
        var observedSecs = [];
        links.forEach(function (a) {
          var id = (a.getAttribute("href") || "").replace(/^#/, "");
          var sec = id ? document.getElementById(id) : null;
          if (sec) {
            linkBySec.set(sec, a);
            observedSecs.push(sec);
          }
        });
        var nonNavSecs = document.querySelectorAll("#top, #overview, #problem, .band, .outcomes, #contact");
        nonNavSecs.forEach(function (sec) {
          if (!linkBySec.has(sec)) observedSecs.push(sec);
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
        observedSecs.forEach(function (sec) {
          spyIo.observe(sec);
        });
      }
    } else {
      var obs = new MutationObserver(function () {
        sync(false);
      });
      obs.observe(track, { subtree: true, attributes: true, attributeFilter: ["aria-pressed"] });
    }

    contextEventHandlers.push({
      onLost: function () {
        updateReadyState();
        draw();
      },
      onRestored: function () {
        prog = engine ? engine.getProgram("pill", PILL_GLASS_FS) : null;
        tex = engine && prog ? engine.gl.createTexture() : null;
        bindUniforms();
        if (engine && tex) paintSnapshot();
        updateReadyState();
        draw();
      }
    });

    fontRedrawCallbacks.push(function () {
      resize(true);
    });
    transparencyCallbacks.push(function () {
      updateReadyState();
      draw();
    });
    window.addEventListener("theodic:langchange", function () {
      requestAnimationFrame(function () {
        resize(mode !== "lang");
      });
    });
    window.addEventListener("theodic:navtheme", function () {
      if (!engine || engine.lost || !tex) return;
      paintSnapshot();
      draw();
    });
    if (typeof ResizeObserver === "function") {
      new ResizeObserver(function () {
        resize(true);
      }).observe(track);
    }
    requestAnimationFrame(function () {
      resize(true);
    });
  }

  /* =========================================================================
     9. Live Elastic Cubic Bézier Connectors across Overview 3-Card Stage
     ========================================================================= */
  function initStageBezierWires() {
    var canvas = document.querySelector("[data-stage-bezier]");
    if (!canvas) return;
    var wrap = canvas.closest("[data-stage-bezier-wrap]");
    if (!wrap) return;
    var ctx = canvas.getContext("2d");
    if (!ctx) return;

    var cards = [
      wrap.querySelector(".doc--source"),
      wrap.querySelector(".doc--harness"),
      wrap.querySelector(".doc--outbox")
    ].filter(Boolean);
    if (cards.length < 3) return;

    var w = 0;
    var h = 0;
    var dpr = 1;
    var isVisible = false;
    var isWide = false;
    var rafId = 0;
    var elapsed = 0;
    var lastNow = 0;
    var cachedPairs = [];

    function fit() {
      isWide = window.innerWidth > 1024;
      if (!isWide) {
        stop();
        cachedPairs = [];
        return;
      }
      var wRect = wrap.getBoundingClientRect();
      if (wRect.width < 10 || wRect.height < 10) return;
      w = wRect.width;
      h = wRect.height;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);

      // Cache card edge anchor coordinates once on resize (zero per-frame getBoundingClientRect thrash)
      var r0 = cards[0].getBoundingClientRect();
      var r1 = cards[1].getBoundingClientRect();
      var r2 = cards[2].getBoundingClientRect();
      cachedPairs = [
        {
          p0: { x: r0.right - wRect.left + 1, y: r0.top - wRect.top + r0.height * 0.42 },
          p1: { x: r1.left - wRect.left - 1, y: r1.top - wRect.top + r1.height * 0.42 },
          color: "#38BDF8",
          phase: 0.0,
          speed: 0.44
        },
        {
          p0: { x: r1.right - wRect.left + 1, y: r1.top - wRect.top + r1.height * 0.44 },
          p1: { x: r2.left - wRect.left - 1, y: r2.top - wRect.top + r2.height * 0.44 },
          color: "#34D399",
          phase: 0.38,
          speed: 0.44
        }
      ];
      render(elapsed);
      if (isVisible) start();
    }

    function cubicPt(p0, c1, c2, p1, u) {
      var m = 1 - u;
      var m2 = m * m;
      var u2 = u * u;
      return {
        x: m2 * m * p0.x + 3 * m2 * u * c1.x + 3 * m * u2 * c2.x + u2 * u * p1.x,
        y: m2 * m * p0.y + 3 * m2 * u * c1.y + 3 * m * u2 * c2.y + u2 * u * p1.y
      };
    }

    function render(sec) {
      if (!w || !h || !isWide || !cachedPairs.length) return;
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      for (var i = 0; i < cachedPairs.length; i++) {
        var pair = cachedPairs[i];
        var p0 = pair.p0;
        var p1 = pair.p1;
        var span = clamp(Math.abs(p1.x - p0.x) * 0.56, 14, 42);
        var c1 = { x: p0.x + span, y: p0.y };
        var c2 = { x: p1.x - span, y: p1.y };

        ctx.strokeStyle = "rgba(110, 163, 242, 0.52)";
        ctx.lineWidth = 1.75;
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, p1.x, p1.y);
        ctx.stroke();

        // Crisp glowing port anchors on left/right card edges
        ctx.fillStyle = pair.color;
        ctx.beginPath();
        ctx.arc(p0.x, p0.y, 3.2, 0, TAU);
        ctx.arc(p1.x, p1.y, 3.2, 0, TAU);
        ctx.fill();

        var pulses = prefersReducedMotion() ? 1 : 2;
        for (var p = 0; p < pulses; p++) {
          var u = prefersReducedMotion() ? 0.5 : (sec * pair.speed + pair.phase + p * 0.5) % 1;
          var pt = cubicPt(p0, c1, c2, p1, u);
          var fade = prefersReducedMotion() ? 0.85 : Math.sin(u * Math.PI);
          ctx.globalAlpha = fade * 0.48;
          ctx.fillStyle = pair.color;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 6, 0, TAU);
          ctx.fill();
          ctx.globalAlpha = fade;
          ctx.fillStyle = "#F7F4EE";
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 2.4, 0, TAU);
          ctx.fill();
          ctx.globalAlpha = 1;
        }
      }
      ctx.restore();
    }

    var stageActiveUntilMs = 0;

    function tick(now) {
      rafId = 0;
      if (!isVisible || !isWide || prefersReducedMotion()) {
        setLoopActive("stage_bezier", false);
        return;
      }
      if (lastNow) elapsed += Math.min(0.05, (now - lastNow) / 1000);
      lastNow = now;
      render(elapsed);
      if (now < stageActiveUntilMs) {
        rafId = requestAnimationFrame(tick);
      } else {
        setLoopActive("stage_bezier", false);
      }
    }

    function wakeStageBurst(ms) {
      stageActiveUntilMs = Math.max(stageActiveUntilMs, performance.now() + (ms || 3200));
      start();
    }

    function start() {
      if (prefersReducedMotion() || !isVisible || !isWide || rafId) return;
      lastNow = 0;
      setLoopActive("stage_bezier", true);
      rafId = requestAnimationFrame(tick);
    }
    function stop() {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      setLoopActive("stage_bezier", false);
    }

    wrap.addEventListener("pointerenter", function () {
      wakeStageBurst(2800);
    });
    if (typeof ResizeObserver === "function") {
      new ResizeObserver(fit).observe(wrap);
    }
    for (var ci = 0; ci < cards.length; ci++) {
      cards[ci].addEventListener("transitionend", function (ev) {
        if (ev.target === ev.currentTarget && (ev.propertyName === "transform" || ev.propertyName === "translate" || ev.propertyName === "opacity")) {
          fit();
        }
      });
    }
    window.addEventListener("resize", fit);
    window.addEventListener("theodic:sitemode", function (ev) {
      if (ev && ev.detail === "entered") {
        fit();
        setTimeout(fit, 160);
        wakeStageBurst(2600);
      } else {
        stop();
      }
    });
    reducedMotionCallbacks.push(function () {
      if (prefersReducedMotion()) {
        stop();
        render(elapsed);
      } else if (isVisible && isWide) {
        wakeStageBurst(2400);
      }
    });
    watchVisibility(wrap, function (vis) {
      isVisible = vis;
      if (vis) {
        fit();
        // Recapture ports once scroll-reveal translate settles
        setTimeout(fit, 680);
        wakeStageBurst(3400);
      } else {
        stop();
      }
    });
  }

  /* =========================================================================
     10. Hero Atelier Scene: damped scroll progress, pointer depth parallax, and
         header theme. One rAF loop ("hero") runs only while values are still
         settling, so activeLoops returns to 0 as soon as the user stops.
     ========================================================================= */
  function initHeroScene() {
    var hero = document.querySelector("[data-hero-scene]");
    if (!hero) return;
    var stage = hero.closest("[data-hero-stage]");
    var nav = document.querySelector("[data-nav]");
    var finePointer =
      typeof window.matchMedia === "function"
        ? window.matchMedia("(hover: hover) and (pointer: fine)")
        : null;

    var stageTop = 0;
    var heroH = 1;
    var navH = 72;
    var rect = null;
    var theme = nav ? nav.getAttribute("data-nav-theme") || "" : "";

    var target = { p: 0, mx: 0, my: 0, pr: 0 };
    var cur = { p: 0, mx: 0, my: 0, pr: 0 };
    var out = { p: "", mx: "", my: "", pr: "" };
    var rafId = 0;
    var lastT = 0;

    function measure() {
      var y = window.scrollY || window.pageYOffset || 0;
      var host = stage || hero;
      // The stage is never sticky, so its rect gives the true document offset
      stageTop = host.getBoundingClientRect().top + y;
      heroH = Math.max(1, hero.offsetHeight || window.innerHeight || 800);
      navH = nav ? nav.offsetHeight || 72 : 72;
      // Progress at which the pinned hero is released by the end of its stage; past it the
      // vault edge no longer moves in hero coordinates (used by the contact shadow)
      var release = stage ? Math.max(0, (stage.offsetHeight - heroH) / heroH) : 1;
      hero.style.setProperty("--hero-release", release.toFixed(4));
      rect = null;
    }

    function write(force) {
      var p = cur.p.toFixed(4);
      var mx = cur.mx.toFixed(4);
      var my = cur.my.toFixed(4);
      var pr = cur.pr.toFixed(3);
      if (force || p !== out.p) hero.style.setProperty("--hero-p", (out.p = p));
      if (force || mx !== out.mx) hero.style.setProperty("--hero-mx", (out.mx = mx));
      if (force || my !== out.my) hero.style.setProperty("--hero-my", (out.my = my));
      if (force || pr !== out.pr) hero.style.setProperty("--hero-presence", (out.pr = pr));
    }

    function setTheme(next) {
      if (!nav || next === theme) return;
      theme = next;
      nav.setAttribute("data-nav-theme", next);
      window.dispatchEvent(new CustomEvent("theodic:navtheme", { detail: next }));
    }

    // Reads only scrollY plus cached geometry: zero layout work inside the scroll event
    function readScroll() {
      var mode = document.documentElement.getAttribute("data-site-mode");
      if (mode === "cover") {
        setTheme("hero");
        target.p = 0;
        rect = null;
        return;
      }
      if (mode === "entered") {
        setTheme("dark");
        target.p = 0;
        rect = null;
        return;
      }
      var y = window.scrollY || window.pageYOffset || 0;
      var reduced = prefersReducedMotion();
      var rawP = clamp((y - stageTop) / heroH, 0, 1);
      var overviewTop = stageTop + heroH - y;
      setTheme(overviewTop <= navH + 24 || (!reduced && rawP >= 0.78) ? "dark" : "hero");
      target.p = reduced ? 0 : rawP;
      rect = null;
    }

    function tick(now) {
      rafId = 0;
      var dt = lastT ? Math.min(0.25, (now - lastT) / 1000) : 1 / 60;
      lastT = now;
      var kP = 1 - Math.exp(-dt * 11);   // ~90 ms: weighted yet responsive scrub
      var kM = 1 - Math.exp(-dt * 3.6);  // ~280 ms: calm, heavy pointer drift
      cur.p = lerp(cur.p, target.p, kP);
      cur.mx = lerp(cur.mx, target.mx, kM);
      cur.my = lerp(cur.my, target.my, kM);
      cur.pr = lerp(cur.pr, target.pr, kM);

      var settled = true;
      if (Math.abs(cur.p - target.p) < 0.0004) cur.p = target.p; else settled = false;
      if (Math.abs(cur.mx - target.mx) < 0.002) cur.mx = target.mx; else settled = false;
      if (Math.abs(cur.my - target.my) < 0.002) cur.my = target.my; else settled = false;
      if (Math.abs(cur.pr - target.pr) < 0.004) cur.pr = target.pr; else settled = false;
      write(false);

      if (settled) {
        lastT = 0;
        setLoopActive("hero", false);
      } else {
        rafId = requestAnimationFrame(tick);
      }
    }

    function wake() {
      if (rafId) return;
      if (document.visibilityState === "hidden") {
        cur.p = target.p;
        write(false);
        return;
      }
      lastT = 0;
      setLoopActive("hero", true);
      rafId = requestAnimationFrame(tick);
    }

    function snap() {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      cur.p = target.p;
      cur.mx = target.mx;
      cur.my = target.my;
      cur.pr = target.pr;
      write(true);
      setLoopActive("hero", false);
    }

    window.addEventListener(
      "scroll",
      function () {
        readScroll();
        if (cur.p !== target.p) wake();
      },
      { passive: true }
    );

    function remeasure() {
      measure();
      readScroll();
      if (cur.p !== target.p) wake();
    }
    window.addEventListener("resize", remeasure, { passive: true });
    window.addEventListener("theodic:sitemode", function () {
      measure();
      readScroll();
      snap();
    });
    window.addEventListener("theodic:langchange", function () {
      requestAnimationFrame(remeasure);
    });
    fontRedrawCallbacks.push(remeasure);
    if (typeof ResizeObserver === "function") {
      var heroRo = new ResizeObserver(function () {
        remeasure();
      });
      heroRo.observe(hero);
      if (stage) heroRo.observe(stage);
    }

    // Pointer-driven architectural depth (fine pointers only, never on touch)
    hero.addEventListener(
      "pointermove",
      function (e) {
        if (prefersReducedMotion() || !finePointer || !finePointer.matches || target.p >= 1) return;
        var r = rect || (rect = hero.getBoundingClientRect());
        if (!r.width || !r.height) return;
        target.mx = clamp(((e.clientX - r.left) / r.width) * 2 - 1, -1, 1);
        target.my = clamp(((e.clientY - r.top) / r.height) * 2 - 1, -1, 1);
        target.pr = 1;
        wake();
      },
      { passive: true }
    );
    hero.addEventListener("pointerleave", function () {
      target.mx = 0;
      target.my = 0;
      target.pr = 0;
      wake();
    });

    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "hidden") snap();
    });

    reducedMotionCallbacks.push(function () {
      if (prefersReducedMotion()) {
        target.mx = 0;
        target.my = 0;
        target.pr = 0;
      }
      readScroll();
      snap();
    });

    // First paint: jump straight to the restored scroll position (no catch-up animation)
    measure();
    readScroll();
    snap();
  }

  /* =========================================================================
     11. GPU Scroll Choreography (Progress Hairline + Band Parallax)
     ========================================================================= */
  function initScrollChoreography() {
    var progressBar = document.querySelector("[data-scroll-progress]");
    var bandSec = document.querySelector(".band");
    if (!progressBar && !bandSec) return;

    var pending = false;

    function update() {
      pending = false;
      // Batch ALL layout reads before ANY style writes to prevent forced reflow
      var docEl = document.documentElement;
      var vh = window.innerHeight || 800;
      var maxScroll = Math.max(1, docEl.scrollHeight - vh);
      var y = window.scrollY || window.pageYOffset || 0;
      var reduced = prefersReducedMotion();
      var bandRect = !reduced && bandSec ? bandSec.getBoundingClientRect() : null;

      if (progressBar) {
        progressBar.style.setProperty(
          "--scroll-progress",
          clamp(y / maxScroll, 0, 1).toFixed(4)
        );
      }
      if (reduced) {
        if (bandSec) bandSec.style.setProperty("--band-p", "0");
        return;
      }
      if (bandSec && bandRect && bandRect.bottom > -120 && bandRect.top < vh + 120) {
        var p = clamp(((vh - bandRect.top) / (vh + bandRect.height)) * 2 - 1, -1, 1);
        bandSec.style.setProperty("--band-p", p.toFixed(4));
      }
    }

    function onScroll() {
      if (!pending) {
        pending = true;
        requestAnimationFrame(update);
      }
    }

    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    window.addEventListener("theodic:sitemode", onScroll);
    reducedMotionCallbacks.push(update);
    update();
  }

  /* =========================================================================
     Bootstrap All Optical & Continuity Modules
     ========================================================================= */
  function boot() {
    initHeroScene();
    var lensCanvas = document.querySelector("[data-webgl-lens]");
    if (lensCanvas && window.TheodicGlass && typeof window.TheodicGlass.attachBilalSpecimenLens === "function") {
      window.TheodicGlass.attachBilalSpecimenLens(lensCanvas, paintGlassBackdrop);
    } else {
      initLiquidGlassLens(lensCanvas);
    }
    initFlutedGlassCurtain(document.querySelector("[data-webgl-fluted]"));
    initBezierNodeGraph(document.querySelector("[data-bezier-graph]"));
    initOpticalLoupe(document.querySelector("[data-optical-loupe]"));
    initSpatialDepthCards();
    initMagneticFields();
    var pipeTrack = document.querySelector(".pipeline__steps");
    if (!pipeTrack || pipeTrack.getAttribute("data-bilal-track") !== "true") {
      initPipelineGlassIndicator();
    }
    var navTrack = document.querySelector('[data-glass-track="nav"]');
    if (navTrack && navTrack.getAttribute("data-bilal-track") !== "true") {
      initDarkGlassTrack(navTrack, "nav");
    }
    var langTrack = document.querySelector('[data-glass-track="lang"]');
    if (langTrack && langTrack.getAttribute("data-bilal-track") !== "true") {
      initDarkGlassTrack(langTrack, "lang");
    }
    initStageBezierWires();
    initScrollChoreography();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot, { once: true });
  } else {
    boot();
  }
})();
