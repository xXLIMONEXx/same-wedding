(function () {
  var DEF_SRC = "./figure_sheet.webp";
  var FW = 1400, FH = 950, COLS = 2, ROWS = 4, N = 8;

  function define() {
    if (window.customElements && customElements.get('glass-figure')) return;

    class GF extends HTMLElement {
      constructor() {
        super();
        var root = this.attachShadow({ mode: 'open' });
        var stage = document.createElement('div');
        Object.assign(stage.style, {
          position: 'relative', display: 'block', width: '100%', height: '100%',
          overflow: 'hidden', backgroundColor: '#ffffff',
          cursor: 'grab', touchAction: 'none',
          userSelect: 'none', webkitUserSelect: 'none'
        });
        // layer 是"精确单帧视窗"：尺寸恒等于一帧缩放后的大小，
        // 自身 overflow hidden 保证雪碧图里相邻帧永远不会露出来。
        var layer = document.createElement('div');
        Object.assign(layer.style, {
          position: 'absolute', overflow: 'hidden',
          backgroundRepeat: 'no-repeat', pointerEvents: 'none'
        });
        stage.appendChild(layer);
        root.appendChild(stage);

        this._stage = stage; this._layer = layer;
        this._idx = 0; this._s = 1; this._fw = FW; this._fh = FH;
        this._ready = false; this._drag = false; this._auto = true;
        this._raf = 0; this._interval = 900; this._fit = 'contain';

        this._down = this._down.bind(this);
        this._move = this._move.bind(this);
        this._up = this._up.bind(this);
        this._vis = this._vis.bind(this);
        this._resize = this._resize.bind(this);
      }

      static get observedAttributes() { return ['src', 'auto-rotate', 'speed', 'frame', 'fit']; }
      attributeChangedCallback(name, o, v) {
        if (name === 'speed' && this._ready) this._interval = parseFloat(v) || 900;
        if (name === 'frame' && this._ready) this._set(parseInt(v, 10) || 0);
        if (name === 'fit' && this._ready) { this._fit = (v === 'cover' ? 'cover' : 'contain'); this._layout(); }
        if (name === 'auto-rotate' && this._ready) {
          this._auto = v !== 'off' && !matchMedia('(prefers-reduced-motion: reduce)').matches;
          this._start();
        }
      }

      connectedCallback() {
        this._interval = parseFloat(this.getAttribute('speed')) || 900;
        this._auto = this.getAttribute('auto-rotate') !== 'off' &&
                     !matchMedia('(prefers-reduced-motion: reduce)').matches;
        this._fit = this.getAttribute('fit') === 'cover' ? 'cover' : 'contain';
        if (this.hasAttribute('frame')) this._idx = parseInt(this.getAttribute('frame'), 10) || 0;

        var self = this;
        var src = this.getAttribute('src') || DEF_SRC;
        var img = new Image();
        img.decoding = 'async';
        img.onload = function () {
          var go = function () {
            self._layer.style.backgroundImage = 'url("' + img.src + '")';
            self._ready = true;
            self._layout();
            self._start();
          };
          if (img.decode) img.decode().then(go, go); else go();  // 先解码完再首绘，避免白闪
        };
        img.onerror = function () {
          if (src !== DEF_SRC) { img.onerror = null; img.src = DEF_SRC; }  // 外链失败回退内嵌
        };
        img.src = src;

        this._stage.addEventListener('pointerdown', this._down);
        window.addEventListener('pointermove', this._move);
        window.addEventListener('pointerup', this._up);
        window.addEventListener('pointercancel', this._up);
        document.addEventListener('visibilitychange', this._vis);
        if (window.ResizeObserver) {
          this._ro = new ResizeObserver(this._resize);
          this._ro.observe(this);
        } else {
          window.addEventListener('resize', this._resize);
        }
      }

      disconnectedCallback() {
        cancelAnimationFrame(this._raf);
        this._stage.removeEventListener('pointerdown', this._down);
        window.removeEventListener('pointermove', this._move);
        window.removeEventListener('pointerup', this._up);
        window.removeEventListener('pointercancel', this._up);
        document.removeEventListener('visibilitychange', this._vis);
        window.removeEventListener('resize', this._resize);
        if (this._ro) this._ro.disconnect();
      }

      // contain: 人形完整居中（默认，任意容器都不裁头脚，留白融进纯白底）
      // cover  : 等比铺满容器（需要满屏背景时用 fit="cover"）
      _layout() {
        if (!this._ready) return;
        var r = this.getBoundingClientRect();
        var cw = r.width || this.clientWidth || FW;
        var ch = r.height || this.clientHeight || FH;
        var s = this._fit === 'cover'
          ? Math.max(cw / FW, ch / FH)
          : Math.min(cw / FW, ch / FH);
        var fw = FW * s, fh = FH * s;
        this._s = s; this._fw = fw; this._fh = fh;

        var L = this._layer.style;
        L.width = fw + 'px';
        L.height = fh + 'px';
        L.left = (cw - fw) / 2 + 'px';
        L.top = (ch - fh) / 2 + 'px';
        L.backgroundSize = (FW * COLS * s) + 'px ' + (FH * ROWS * s) + 'px';
        this._render();
      }
      _resize() { this._layout(); }

      // 切帧 = 只改一个 background-position，零解码、零重排、无闪白
      _render() {
        var i = ((this._idx % N) + N) % N;
        var col = i % COLS, row = Math.floor(i / COLS);
        this._layer.style.backgroundPosition =
          (-col * this._fw) + 'px ' + (-row * this._fh) + 'px';
      }
      _set(n) {
        n = ((n % N) + N) % N;
        if (n === ((this._idx % N) + N) % N) return;
        this._idx = n;
        this._render();  // 仅帧号变化时才写样式，拖动天然节流
      }

      // requestAnimationFrame + 时间戳累加：比 setInterval 更平滑，后台标签页自动暂停
      _start() {
        cancelAnimationFrame(this._raf);
        if (!this._auto) return;
        var self = this, last = 0, acc = 0;
        var tick = function (t) {
          if (document.hidden) { last = 0; self._raf = requestAnimationFrame(tick); return; }
          if (last) {
            acc += t - last;
            if (acc >= self._interval) { acc = 0; if (!self._drag) self._set(self._idx + 1); }
          }
          last = t;
          self._raf = requestAnimationFrame(tick);
        };
        this._raf = requestAnimationFrame(tick);
      }
      _vis() { if (document.hidden) cancelAnimationFrame(this._raf); else this._start(); }

      // Pointer Events 统一鼠标 / 触摸 / 触控笔，一套代码全覆盖
      _down(e) {
        this._drag = true;
        this._startX = e.clientX;
        this._startIdx = this._idx;
        this._auto = false;
        cancelAnimationFrame(this._raf);
        this._stage.style.cursor = 'grabbing';
        try { this._stage.setPointerCapture(e.pointerId); } catch (err) {}
        e.preventDefault();
      }
      _move(e) {
        if (!this._drag) return;
        this._set(this._startIdx + Math.round(-(e.clientX - this._startX) / 45));
      }
      _up(e) {
        if (!this._drag) return;
        this._drag = false;
        this._stage.style.cursor = 'grab';
        /* 轻点检测：按下与抬起之间几乎没有位移 → 派发 figuretap（冒泡），供宿主页绑定交互 */
        if (e && e.type === 'pointerup' &&
            this._startX !== undefined &&
            Math.abs(e.clientX - this._startX) < 10) {
          this.dispatchEvent(new CustomEvent('figuretap', { bubbles: true }));
        }
      }
    }
    customElements.define('glass-figure', GF);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', define);
  } else { define(); }
})();
