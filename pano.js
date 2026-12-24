// 360° photo viewer: draws an equirectangular photo with one WebGL2 shader.
class Pano {
  constructor(canvas, onTurn) {
    this.c = canvas; this.onTurn = onTurn; this.yaw = this.pitch = 0; this.fov = 85; this.token = 0; this.frozen = false;
    const g = this.g = canvas.getContext('webgl2');
    if (!g) return;
    this.setup();
    canvas.addEventListener('webglcontextlost', e => e.preventDefault());
    canvas.addEventListener('webglcontextrestored', () => { this.setup(); if (this.img) this.upload(this.img); });
    const pts = new Map(); let gap = 0;
    canvas.addEventListener('pointerdown', e => { canvas.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); gap = 0; });
    canvas.addEventListener('pointermove', e => {
      const p = pts.get(e.pointerId); if (!p) return;
      const dx = e.clientX - p[0], dy = e.clientY - p[1];
      pts.set(e.pointerId, [e.clientX, e.clientY]);
      if (pts.size === 1) { const k = this.fov / canvas.clientHeight; this.turn(-dx * k, dy * k); }
      else { const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (gap) this.zoom((gap - d) * .2); gap = d; }
    });
    const up = e => { pts.delete(e.pointerId); gap = 0; };
    canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('wheel', e => { e.preventDefault(); this.zoom(Math.sign(e.deltaY) * 4); }, { passive: false });
    canvas.addEventListener('keydown', e => {
      const k = { ArrowLeft: [-8, 0], ArrowRight: [8, 0], ArrowUp: [0, 6], ArrowDown: [0, -6] }[e.key];
      if (k) { e.preventDefault(); this.turn(...k); }
      if (e.key === '+' || e.key === '=') this.zoom(-8);
      if (e.key === '-') this.zoom(8);
    });
    new ResizeObserver(() => this.draw()).observe(canvas);
  }
  setup() {
    const g = this.g, p = g.createProgram();
    const sh = (t, s) => { const x = g.createShader(t); g.shaderSource(x, s); g.compileShader(x); g.attachShader(p, x); };
    sh(g.VERTEX_SHADER, `#version 300 es
      out vec2 v; void main(){ v = vec2(gl_VertexID==1?3.:-1., gl_VertexID==2?3.:-1.); gl_Position = vec4(v,0,1); }`);
    sh(g.FRAGMENT_SHADER, `#version 300 es
      precision highp float; in vec2 v; out vec4 o; uniform sampler2D t; uniform vec4 u;
      void main(){ vec3 d = normalize(vec3(v.x*u.z*u.w, v.y*u.z, 1.));
        float c=cos(u.y), s=sin(u.y); d = vec3(d.x, d.y*c+d.z*s, d.z*c-d.y*s);
        float lon = atan(d.x,d.z)+u.x;
        o = vec4(texture(t, vec2(fract(lon/6.2831853+.5), .5-asin(clamp(d.y,-1.,1.))/3.14159265)).rgb,1.); }`);
    g.linkProgram(p); g.useProgram(p);
    this.u = g.getUniformLocation(p, 'u');
    g.bindTexture(g.TEXTURE_2D, g.createTexture());
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
  }
  upload(img) {
    const g = this.g, max = Math.min(4096, g.getParameter(g.MAX_TEXTURE_SIZE)); let src = img;
    if (img.naturalWidth > max) {
      src = document.createElement('canvas'); src.width = max; src.height = Math.round(max * img.naturalHeight / img.naturalWidth);
      src.getContext('2d').drawImage(img, 0, 0, src.width, src.height);
    }
    g.texImage2D(g.TEXTURE_2D, 0, g.RGB, g.RGB, g.UNSIGNED_BYTE, src);
    this.img = img; this.draw();
  }
  load(url, keep) {   // keep: when walking, hold the pitch and zoom and turn to keep.yaw()
    if (!this.g) return Promise.reject(new Error('no-webgl'));
    const token = ++this.token;
    return new Promise((ok, no) => {
      const img = new Image(); img.crossOrigin = 'anonymous';
      const t = setTimeout(() => { no(new Error('slow')); img.src = ''; }, 30000);
      img.onload = () => { clearTimeout(t); if (token !== this.token) return; if (keep) this.yaw = (keep.yaw() % 360 + 360) % 360; else { this.yaw = this.pitch = 0; this.fov = 85; } try { this.upload(img); ok(); } catch (e) { no(e); } };
      img.onerror = () => { clearTimeout(t); if (token === this.token) no(new Error('photo')); };
      img.src = url;
    });
  }
  turn(x, y) { if (this.frozen) return; this.yaw = (this.yaw + x + 360) % 360; this.pitch = Math.max(-85, Math.min(85, this.pitch + y)); this.draw(); }
  zoom(d) { if (this.frozen) return; this.fov = Math.max(25, Math.min(100, this.fov + d)); this.draw(); }
  draw() {
    if (this.queued) return; this.queued = true;
    requestAnimationFrame(() => {
      this.queued = false; const c = this.c, g = this.g, r = Math.min(devicePixelRatio || 1, 2);
      if (!this.img || !c.clientWidth || g.isContextLost()) return;
      const w = Math.round(c.clientWidth * r), h = Math.round(c.clientHeight * r);
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
      g.viewport(0, 0, w, h);
      g.uniform4f(this.u, this.yaw * Math.PI / 180, this.pitch * Math.PI / 180, Math.tan(this.fov * Math.PI / 360), w / h);
      g.drawArrays(g.TRIANGLES, 0, 3); this.onTurn?.(this.yaw);
    });
  }
}
