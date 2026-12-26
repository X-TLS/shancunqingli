/* ==========================================================================
   张豪全防.sh 液态玻璃全解页 — 独立交互脚本
   特性：
     1. 全局海报大底 + 青音真实折射（sharedBackdrop 共享全页背景采样）
     2. 防导航颤动：跳转锁定期 + 单一镜片同步路径（不与滚动高亮抢控制权）
     3. 液态玻璃参数实时调节 + JSON 导出（固定默认值改下面 USER_DEFAULT_GLASS）
     4. 深色 / 浅色主题切换（localStorage 记忆）
   ========================================================================== */
(function () {
  'use strict';

  /* ========================= 在这里固定你的默认参数 =========================
     在网页“调参”面板里调好效果后，点“复制参数 JSON”，把内容替换到下面即可。
     ========================================================================= */
  var USER_DEFAULT_GLASS = {
    material: 0.78,
    frost: 0.85,
    thickness: 1.0,
    refraction: 1.05,
    shine: 1.0,
    elasticity: 1.0,
    opacity: 1.0,
    bgDim: 0.62,
    reflection: 'soft',
    quality: 'auto',
    reduceMotion: false
  };

  var STORAGE_PARAMS_KEY = 'zhf-glass-params-v1';
  var STORAGE_THEME_KEY = 'zhf-theme';

  var reduceMotionMedia = window.matchMedia('(prefers-reduced-motion: reduce)');
  var desktopMedia = window.matchMedia('(min-width: 768px)');

  var state = {
    theme: readInitialTheme(),
    params: loadParams(),
    tabsLockUntil: 0,
    scrollDebounceTimer: null,
    currentDiff: 'orig'
  };

  function readInitialTheme() {
    try {
      var saved = localStorage.getItem(STORAGE_THEME_KEY);
      if (saved === 'light' || saved === 'dark') return saved;
    } catch (e) {}
    return document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
  }

  function loadParams() {
    var p = {};
    for (var k in USER_DEFAULT_GLASS) if (Object.prototype.hasOwnProperty.call(USER_DEFAULT_GLASS, k)) p[k] = USER_DEFAULT_GLASS[k];
    if (reduceMotionMedia.matches) p.reduceMotion = true;
    var hasSaved = false;
    try {
      var raw = localStorage.getItem(STORAGE_PARAMS_KEY);
      hasSaved = !!raw;
      if (raw) {
        var saved = JSON.parse(raw);
        for (var key in p) if (saved && Object.prototype.hasOwnProperty.call(saved, key) && saved[key] !== undefined) p[key] = saved[key];
      }
    } catch (e) {}
    if (!hasSaved) p.bgDim = readInitialTheme() === 'light' ? 0.78 : 0.62;
    return p;
  }

  function saveParams() {
    try { localStorage.setItem(STORAGE_PARAMS_KEY, JSON.stringify(state.params)); } catch (e) {}
  }

  /* -------------------------- 通用小工具 -------------------------- */
  function $(s, r) { return (r || document).querySelector(s); }
  function $all(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }

  var toastTimer = null;
  function showToast(msg) {
    var t = $('#toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('is-visible'); }, 2100);
  }

  /* -------------------------- 全局背景绘制（供 CSS 与青音折射共用） -------------------------- */
  var posterVertical = new Image();
  var posterHorizontal = new Image();
  posterVertical.src = './assets/poster-vertical.jpg';
  posterHorizontal.src = './assets/poster-horizontal.jpg';
  posterVertical.addEventListener('load', invalidateBackdrop);
  posterHorizontal.addEventListener('load', invalidateBackdrop);
  // 浅色冰蓝柔光大底
  var bgLightDesktop = new Image(), bgLightMobile = new Image();
  bgLightDesktop.src = './assets/bg-light-soft.jpg';
  bgLightMobile.src = './assets/bg-light-soft-mobile.jpg';
  bgLightDesktop.addEventListener('load', invalidateBackdrop);
  bgLightMobile.addEventListener('load', invalidateBackdrop);

  function drawGlobalBackdrop(ctx, w, h) {
    var desktop = desktopMedia.matches;
    var isLight = state.theme === 'light';

    if (isLight) {
      // 浅色模式：直接绘制干净的冰蓝柔光图（无网格、无海报字轮廓）
      ctx.fillStyle = '#e6f2ff';
      ctx.fillRect(0, 0, w, h);
      var lim = desktop ? bgLightDesktop : bgLightMobile;
      if (lim.complete && lim.naturalWidth > 0) {
        var lscale = Math.max(w / lim.naturalWidth, h / lim.naturalHeight);
        var ldw = lim.naturalWidth * lscale, ldh = lim.naturalHeight * lscale;
        ctx.drawImage(lim, (w - ldw) * 0.5, (h - ldh) * 0.3, ldw, ldh);
      }
      ctx.fillStyle = 'rgba(240,248,255,0.16)';
      ctx.fillRect(0, 0, w, h);
      return true;
    }

    ctx.fillStyle = '#040b1c';
    ctx.fillRect(0, 0, w, h);

    var im = desktop ? posterHorizontal : posterVertical;
    if (im.complete && im.naturalWidth > 0) {
      var posY = desktop ? 0.2 : 0.14;
      var scale = Math.max(w / im.naturalWidth, h / im.naturalHeight);
      var dw = im.naturalWidth * scale, dh = im.naturalHeight * scale;
      var dx = (w - dw) * 0.5, dy = (h - dh) * posY;
      ctx.save();
      ctx.globalAlpha = 0.94;
      ctx.drawImage(im, dx, dy, dw, dh);
      ctx.restore();
    }

    var dim = state.params.bgDim;
    var rgb = '4,11,28';
    var g1 = ctx.createLinearGradient(0, 0, w, h * 0.3);
    g1.addColorStop(0, 'rgba(' + rgb + ',' + dim + ')');
    g1.addColorStop(0.5, 'rgba(' + rgb + ',' + (dim * 0.88) + ')');
    g1.addColorStop(1, 'rgba(' + rgb + ',' + (dim * 0.8) + ')');
    ctx.fillStyle = g1;
    ctx.fillRect(0, 0, w, h);

    var g2 = ctx.createLinearGradient(0, 0, 0, h);
    g2.addColorStop(0, 'rgba(' + rgb + ',' + (dim * 0.72) + ')');
    g2.addColorStop(0.6, 'rgba(' + rgb + ',' + (dim * 0.82) + ')');
    g2.addColorStop(1, 'rgba(' + rgb + ',' + dim + ')');
    ctx.fillStyle = g2;
    ctx.fillRect(0, 0, w, h);
    return true;
  }

  var sharedBackdrop = null;
  var glassSurfaces = [];
  var glassButtons = [];
  var glassButtonsCrystal = [];
  var tabsHandle = null;
  var switchHandle = null;

  function glassThemeOpts(extra) {
    var p = state.params;
    var base = {
      material: p.material,
      frost: p.frost,
      thickness: p.thickness,
      refraction: p.refraction,
      shine: p.shine,
      opacity: p.opacity,
      reflection: p.reflection,
      quality: p.quality
    };
    for (var k in extra) if (Object.prototype.hasOwnProperty.call(extra, k)) base[k] = extra[k];
    return base;
  }

  function initGlass() {
    var Q = window.QyinGlass;
    applyReduceMotionClass();
    applyThemeUI(false);

    if (!Q) {
      // 青音未加载时，原生 switch 仍可用
      var sw = $('#motion-switch');
      if (sw) {
        sw.checked = state.params.reduceMotion;
        sw.addEventListener('change', function () {
          state.params.reduceMotion = sw.checked;
          applyReduceMotionClass();
          saveParams();
        });
      }
      bindNativeTabsFallback();
      return;
    }

    Q.configure({
      theme: state.theme,
      reflection: state.params.reflection,
      quality: state.params.quality,
      reduceMotion: state.params.reduceMotion
    });

    // 全局背景：固定全屏视口层，所有玻璃共享同一份采样
    var bgEl = $('#global-bg');
    if (bgEl && Q.sharedBackdrop) {
      try {
        sharedBackdrop = Q.sharedBackdrop(bgEl, drawGlobalBackdrop);
        Q.configure({ backdrop: sharedBackdrop });
      } catch (e) {
        sharedBackdrop = null;
      }
    }

    // 挂载 surface 容器
    $all('[data-glass-surface]').forEach(function (el) {
      try {
        var h = Q.surface(el, glassThemeOpts({ glint: !state.params.reduceMotion }));
        glassSurfaces.push(h);
      } catch (e) {}
    });

    // 挂载 button（主 CTA 与次级按钮给各自基础折射风格，但跟随全局调节）
    $all('[data-glass-btn]').forEach(function (el) {
      var isC = el.getAttribute('data-glass-btn') === 'crystal';
      var opts = glassThemeOpts({
        elasticity: state.params.elasticity,
        contentMotion: 'subtle',
        material: state.theme === 'light' ? 0.22 : state.params.material,
        darkInk: state.theme === 'light' ? true : false
      });
      if (isC) opts.reflection = state.params.reflection === 'subtle' ? 'soft' : 'crystal';
      try {
        var hb = Q.button(el, opts);
        (isC ? glassButtonsCrystal : glassButtons).push(hb);
      } catch (e) {}
    });

    // 挂载分段切换栏（tabs）
    initSectionTabs();

    // 挂载减少动态开关（switch）
    var sw = $('#motion-switch');
    if (sw) {
      sw.checked = state.params.reduceMotion;
      if (Q.switch) {
        try {
          switchHandle = Q.switch(sw, { material: 0.25, reflection: 'soft' });
        } catch (e) {}
      }
      sw.addEventListener('change', function () {
        state.params.reduceMotion = sw.checked;
        applyReduceMotionClass();
        Q.configure({ reduceMotion: state.params.reduceMotion });
        refreshGlass();
        saveParams();
        updateJsonPreview();
      });
    }
    refreshGlass();
  }

  function invalidateBackdrop() {
    if (sharedBackdrop) sharedBackdrop.invalidate();
    refreshGlass();
  }
  function refreshGlass() {
    if (window.QyinGlass) window.QyinGlass.refresh();
  }

  function applyReduceMotionClass() {
    document.body.classList.toggle('reduce-motion', !!state.params.reduceMotion);
    if (state.params.reduceMotion) {
      $all('.reveal').forEach(function (el) { el.classList.add('is-inview'); });
    }
  }

  /* ============================ 主题切换 ============================ */
  function applyThemeUI(save) {
    document.documentElement.setAttribute('data-theme', state.theme);
    var metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', state.theme === 'light' ? '#dbeafe' : '#040b1c');
    applyBgDimCSS();
    if (window.QyinGlass) {
      window.QyinGlass.configure({ theme: state.theme });
      glassSurfaces.forEach(function (h) { try { h.update({ theme: state.theme }); } catch (e) {} });
      glassButtons.forEach(function (h) { try { h.update({ theme: state.theme }); } catch (e) {} });
      glassButtonsCrystal.forEach(function (h) { try { h.update({ theme: state.theme }); } catch (e) {} });
      if (tabsHandle) { try { tabsHandle.update({ theme: state.theme }); } catch (e) {} }
      invalidateBackdrop();
    }
    if (save) {
      try { localStorage.setItem(STORAGE_THEME_KEY, state.theme); } catch (e) {}
    }
  }

  function applyBgDimCSS() {
    var r = document.documentElement.style;
    var isLight = state.theme === 'light';
    r.setProperty('--overlay-rgb', isLight ? '232, 244, 255' : '4, 11, 28');
    r.setProperty('--bg-dim', String(state.params.bgDim));
  }

  var themeBtn = $('#theme-toggle');
  if (themeBtn) {
    themeBtn.addEventListener('click', function () {
      state.theme = state.theme === 'dark' ? 'light' : 'dark';
      applyThemeUI(true);
      if (tabsHandle) {
        try { tabsHandle.update({ accent: state.theme === 'light' ? '#0060b0' : '#4cc3ff' }); } catch (e) {}
      }
      showToast(state.theme === 'light' ? '已切换到浅色主题' : '已切换到深色主题');
    });
  }

  /* ============================ 参数调参台 ============================ */
  var PARAM_BINDINGS = [
    { id: 'material', slider: '#sl-material', out: '#out-material' },
    { id: 'frost', slider: '#sl-frost', out: '#out-frost' },
    { id: 'thickness', slider: '#sl-thickness', out: '#out-thickness' },
    { id: 'refraction', slider: '#sl-refraction', out: '#out-refraction' },
    { id: 'shine', slider: '#sl-shine', out: '#out-shine' },
    { id: 'elasticity', slider: '#sl-elasticity', out: '#out-elasticity' },
    { id: 'opacity', slider: '#sl-opacity', out: '#out-opacity' },
    { id: 'bgDim', slider: '#sl-bg-dim', out: '#out-bg-dim' }
  ];

  function syncParamInputs() {
    var p = state.params;
    PARAM_BINDINGS.forEach(function (b) {
      var sl = $(b.slider), out = $(b.out);
      if (sl) sl.value = p[b.id];
      if (out) out.textContent = Number(p[b.id]).toFixed(2);
    });
    var ref = $('#sel-reflection'), q = $('#sel-quality'), sw = $('#motion-switch');
    if (ref) ref.value = p.reflection;
    if (q) q.value = p.quality;
    if (sw) {
      sw.checked = p.reduceMotion;
      if (switchHandle && switchHandle.sync) switchHandle.sync();
    }
    updateJsonPreview();
  }

  function applyParamsLive() {
    var p = state.params;
    applyBgDimCSS();

    if (window.QyinGlass) {
      window.QyinGlass.configure({
        reflection: p.reflection,
        quality: p.quality,
        reduceMotion: p.reduceMotion
      });
      // 批量更新挂载实例（update 为浅合并，不会重建弹簧）
      glassSurfaces.forEach(function (h) {
        try { h.update(glassThemeOpts({ glint: !p.reduceMotion })); } catch (e) {}
      });
      glassButtons.forEach(function (h) {
        try { h.update(glassThemeOpts({ elasticity: p.elasticity, material: state.theme === 'light' ? 0.22 : p.material, darkInk: state.theme === 'light' })); } catch (e) {}
      });
      glassButtonsCrystal.forEach(function (h) {
        try { h.update(glassThemeOpts({ elasticity: p.elasticity, material: state.theme === 'light' ? 0.18 : p.material, darkInk: state.theme === 'light', reflection: p.reflection === 'subtle' ? 'soft' : 'crystal' })); } catch (e) {}
      });
      if (tabsHandle) {
        try { tabsHandle.update({ material: p.material, reflection: p.reflection, quality: p.quality }); } catch (e) {}
      }
      if (switchHandle) {
        try { switchHandle.update({ reflection: p.reflection }); } catch (e) {}
      }
      invalidateBackdrop();
    }
  }

  function updateJsonPreview() {
    var pre = $('#tuner-json-preview');
    if (pre) pre.textContent = JSON.stringify(state.params, null, 2);
  }

  PARAM_BINDINGS.forEach(function (b) {
    var sl = $(b.slider), out = $(b.out);
    if (!sl) return;
    sl.addEventListener('input', function () {
      var v = parseFloat(sl.value);
      state.params[b.id] = v;
      if (out) out.textContent = v.toFixed(2);
      applyParamsLive();
      saveParams();
      updateJsonPreview();
    });
  });

  var selRef = $('#sel-reflection');
  if (selRef) selRef.addEventListener('change', function () {
    state.params.reflection = selRef.value;
    applyParamsLive(); saveParams(); updateJsonPreview();
  });
  var selQ = $('#sel-quality');
  if (selQ) selQ.addEventListener('change', function () {
    state.params.quality = selQ.value;
    applyParamsLive(); saveParams(); updateJsonPreview();
  });

  var resetBtn = $('#reset-params-btn');
  if (resetBtn) resetBtn.addEventListener('click', function () {
    for (var k in USER_DEFAULT_GLASS) state.params[k] = USER_DEFAULT_GLASS[k];
    applyParamsLive();
    applyReduceMotionClass();
    syncParamInputs();
    try { localStorage.removeItem(STORAGE_PARAMS_KEY); } catch (e) {}
    showToast('已恢复默认玻璃参数');
  });

  var copyParamsBtn = $('#copy-params-btn');
  if (copyParamsBtn) copyParamsBtn.addEventListener('click', function () {
    copyText(JSON.stringify(state.params, null, 2)).then(function () {
      showToast('已复制参数 JSON，可替换 script.js 顶部 USER_DEFAULT_GLASS');
    }).catch(function () { showToast('复制失败，请手动复制下方文本'); });
  });

  // 弹窗打开时锁定背景滚动（防止滚轮穿透改变背景位置）
  var scrollLockY = 0;
  function setBodyScrollLock(locked) {
    if (locked) {
      if (document.body.classList.contains('modal-open')) return;
      scrollLockY = window.scrollY;
      document.body.classList.add('modal-open');
      document.body.style.position = 'fixed';
      document.body.style.top = (-scrollLockY) + 'px';
      document.body.style.left = '0';
      document.body.style.right = '0';
      document.body.style.width = '100%';
    } else {
      if (!document.body.classList.contains('modal-open')) return;
      document.body.classList.remove('modal-open');
      document.body.style.position = '';
      document.body.style.top = '';
      document.body.style.left = '';
      document.body.style.right = '';
      document.body.style.width = '';
      window.scrollTo(0, scrollLockY);
    }
  }

  // 打开 / 关闭调参抽屉
  var tunerDialog = $('#tuner-dialog');
  var openTunerBtn = $('#open-tuner-btn');
  var lastTunerTrigger = null;

  function closeTuner() {
    if (!tunerDialog) return;
    if (typeof tunerDialog.close === 'function' && tunerDialog.open) tunerDialog.close();
    else tunerDialog.removeAttribute('open');
  }
  if (openTunerBtn && tunerDialog) {
    openTunerBtn.addEventListener('click', function () {
      lastTunerTrigger = openTunerBtn;
      syncParamInputs();
      if (typeof tunerDialog.showModal === 'function') tunerDialog.showModal();
      else tunerDialog.setAttribute('open', '');
      setBodyScrollLock(true);
    });
    ['#close-tuner-btn', '#done-tuner-btn'].forEach(function (sel) {
      var b = $(sel);
      if (b) b.addEventListener('click', closeTuner);
    });
    tunerDialog.addEventListener('click', function (e) {
      var r = tunerDialog.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) closeTuner();
    });
    tunerDialog.addEventListener('close', function () {
      setBodyScrollLock(false);
      if (lastTunerTrigger) lastTunerTrigger.focus({ preventScroll: true });
    });
  }

  /* ============================================================================
     防导航颤动核心实现
     原则：一次跳转只指定一个目标；镜片运动由青音 tabs 自己完成，
     滚动过程中只做“只读监测”，绝不中途反向改变选中项。
     ============================================================================ */
  var tabButtons = $all('#section-tabs button[data-qg-tab]');
  // 把不在分段栏里的章节映射到对应的分段项，避免滚动经过中间小节时选中项乱跳
  // 0:概览  1:四层壳  2:行为链路(含detection)  3:参数  4:净化(含deploy)  5:FAQ
  var SECTION_TO_TAB = [
    ['#overview', 0],
    ['#architecture', 1],
    ['#capabilities', 2],
    ['#detection', 2],
    ['#specs', 3],
    ['#cleanroom', 4],
    ['#faq', 5]
  ].map(function (pair) {
    return { el: $(pair[0]), tabIndex: pair[1], id: pair[0] };
  }).filter(function (x) { return !!x.el; });

  function markSelectedTab(index) {
    tabButtons.forEach(function (b, i) {
      b.setAttribute('aria-current', i === index ? 'true' : 'false');
    });
  }

  function getActualSelectedIndex() {
    for (var i = 0; i < tabButtons.length; i++) {
      if (tabButtons[i].getAttribute('aria-current') === 'true') return i;
    }
    return 0;
  }

  function syncTabsLensOnly() {
    if (tabsHandle && tabsHandle.sync) tabsHandle.sync();
  }

  function computeTargetScrollY(target) {
    var headerH = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--header-h'), 10) || 64;
    var tabsH = window.innerWidth >= 768 ? 78 : 78;
    var offset = headerH + tabsH + 8;
    var maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    var y = target.getBoundingClientRect().top + window.scrollY - offset;
    return Math.min(maxScroll, Math.max(0, Math.round(y)));
  }

  var scrollIdleTimer = null;
  var navLockUntil = 0;        // 锁定截止时间：点击跳转或用户滚轮接管前，不按位置重算高亮
  var lastIntentTab = 0;

  // ====== 时间驱动、可随时打断的平滑滚动引擎 ======
  var activeScrollAnim = null;

  function cancelScrollAnim() {
    if (activeScrollAnim) {
      cancelAnimationFrame(activeScrollAnim.rafId);
      var done = activeScrollAnim.resolve;
      activeScrollAnim = null;
      if (done) done(false);
    }
  }

  function animateScrollTo(targetY, durationMs) {
    cancelScrollAnim();
    var startY = window.scrollY;
    var dist = targetY - startY;
    if (state.params.reduceMotion || Math.abs(dist) < 2) {
      window.scrollTo(0, targetY);
      return Promise.resolve(true);
    }
    var dur = durationMs || Math.min(780, Math.max(360, Math.abs(dist) * 0.22));
    var startTime = performance.now();

    return new Promise(function (resolve) {
      var token = { rafId: 0, resolve: resolve };
      activeScrollAnim = token;
      function frame(now) {
        if (activeScrollAnim !== token) return;
        var t = Math.min(1, (now - startTime) / dur);
        var eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
        window.scrollTo(0, startY + dist * eased);
        if (t < 1) token.rafId = requestAnimationFrame(frame);
        else { activeScrollAnim = null; resolve(true); }
      }
      token.rafId = requestAnimationFrame(frame);
    });
  }

  var navLockUntil = 0;
  var currentToken = 0;
  var scrollIdleTimer = null;

  function goToSection(selector, targetTabIndex) {
    var target = $(selector);
    if (!target) return Promise.resolve(false);
    var myToken = ++currentToken;

    if (typeof targetTabIndex === 'number' && targetTabIndex >= 0) {
      lastIntentTab = targetTabIndex;
      markSelectedTab(targetTabIndex);
      syncTabsLensOnly();
    }
    navLockUntil = performance.now() + 100000;

    return animateScrollTo(computeTargetScrollY(target)).then(function (completed) {
      if (myToken !== currentToken) return false;
      navLockUntil = performance.now();
      if (completed) {
        if (typeof targetTabIndex === 'number' && targetTabIndex >= 0) markSelectedTab(targetTabIndex);
      } else {
        settleNavHighlight(false);
      }
      return completed;
    });
  }

  function settleNavHighlight() {
    var maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    if (window.scrollY >= maxScroll - 6) { applyTabAndNav(5, '#faq'); return; }
    var line = window.scrollY + window.innerHeight * 0.36;
    var bestTab = 0, bestId = '#overview';
    SECTION_TO_TAB.forEach(function (item) {
      if (item.el.offsetTop <= line) { bestTab = item.tabIndex; bestId = item.id; }
    });
    applyTabAndNav(bestTab, bestId);
  }

  function applyTabAndNav(tabIdx, hash) {
    if (getActualSelectedIndex() !== tabIdx) {
      markSelectedTab(tabIdx);
      syncTabsLensOnly();
    }
    if (hash) markNavCurrent(hash);
  }

  function initSectionTabs() {
    var tabsEl = $('#section-tabs');
    if (!tabsEl) return;
    var Q = window.QyinGlass;

    if (Q && Q.tabs) {
      try {
        tabsHandle = Q.tabs(tabsEl, {
          keyboard: false,
          tabMode: 'smooth',
          accent: state.theme === 'light' ? '#0077d9' : '#4cc3ff',
          material: 0.15,
          reflection: 'crystal',
          getSelected: getActualSelectedIndex,
          onSelect: function (index, node) {
            // 不再调 sync/select，青音手势自己会移动镜片到 index，这里只负责页面滚动
            var targetSel = node.getAttribute('data-target');
            markSelectedTab(index);
            goToSection(targetSel, index);
          }
        });
      } catch (e) {
        tabsHandle = null;
      }
    }

    if (!tabsHandle) {
      tabButtons.forEach(function (b, idx) {
        b.addEventListener('click', function () {
          markSelectedTab(idx);
          goToSection(b.getAttribute('data-target'), idx);
        });
      });
    }

    // 拦截所有页内锚点链接，统一受控平滑滚动
    $all('a[href^="#"]').forEach(function (a) {
      var href = a.getAttribute('href');
      if (!href || href === '#' || href.length < 2) return;
      a.addEventListener('click', function (e) {
        var target = $(href);
        if (!target) return;
        e.preventDefault();
        setMenu(false);
        var tabIdx = -1;
        tabButtons.forEach(function (tb, i) {
          if (tb.getAttribute('data-target') === href) tabIdx = i;
        });
        markNavCurrent(href);
        if (tabIdx >= 0) {
          goToSection(href, tabIdx);
        } else {
          navLockUntil = performance.now() + 100000;
          var myT = ++currentToken;
          animateScrollTo(computeTargetScrollY(target)).then(function (done) {
            if (myT !== currentToken) return;
            navLockUntil = performance.now();
            if (!done) settleNavHighlight(false);
          });
        }
        try { history.replaceState(null, '', href); } catch (err) {}
      });
    });
  }

  function bindNativeTabsFallback() {
    initSectionTabs();
  }

  function markNavCurrent(hash) {
    $all('[data-nav-link], .mobile-nav a').forEach(function (a) {
      if (a.getAttribute('href') === hash) a.setAttribute('aria-current', 'true');
      else a.removeAttribute('aria-current');
    });
  }

  // 被动滚动：平滑滚动期间锁定不动，只有非程序滚动停稳后才更新高亮
  window.addEventListener('scroll', function () {
    updateHeaderState();
    if (navLockUntil > performance.now()) return;
    clearTimeout(scrollIdleTimer);
    scrollIdleTimer = setTimeout(function () {
      if (navLockUntil > performance.now()) return;
      settleNavHighlight(false);
    }, 140);
  }, { passive: true });

  function userTakesOverScroll() {
    if (activeScrollAnim) {
      currentToken++;
      cancelScrollAnim();
      navLockUntil = performance.now();
      settleNavHighlight(false);
    }
  }
  window.addEventListener('wheel', userTakesOverScroll, { passive: true });
  window.addEventListener('touchstart', userTakesOverScroll, { passive: true });
  window.addEventListener('keydown', function (e) {
    if (['PageDown', 'PageUp', 'Home', 'End', 'ArrowDown', 'ArrowUp'].indexOf(e.key) !== -1) userTakesOverScroll();
  });

  var siteHeader = $('#site-header');
  function updateHeaderState() {
    if (siteHeader) siteHeader.classList.toggle('is-scrolled', window.scrollY > 30);
  }
  updateHeaderState();

  /* -------------------------- 四层壳交互 -------------------------- */
  var LAYERS = [
    {
      badge: 'LAYER 01', title: 'makeself 自解压 Shell 外壳',
      meta: [['起始位置', '文件第 1 – 45 行（纯文本 sh）'], ['数据偏移', '第 46 行 / 字节偏移 955 (0x3bb)'], ['压缩算法', '标准 gzip（zlib deflate）'], ['解压产物', '6,836,464 B AArch64 ELF']],
      desc: '外壳是一段经典的 makeself 自解压脚本：先检查非 root 时用 su -c 重新执行自身；接着把自身第 46 行起的数据通过管道送给 gzip -cd，写入 /tmp 下 mktemp 创建的临时文件，赋可执行权限后直接运行。',
      code: 'if [ "$(id -u)" -ne 0 ]; then\n    exec su -c "sh \'$0\'"\nfi\nskip=46\numask 77\ngztmpdir=$(mktemp -d "${TMPDIR}gztmpXXXXXXXXX")\ngztmp=$(mktemp "$gztmpdir/XXXXXXXXXX"); rm -f "$gztmp"\ntail -n +$skip <"$0" | gzip -cd > "$gztmp"\nchmod 700 "$gztmp"\n"$gztmp" "$@"',
      points: [
        'gzip 流恰好覆盖文件剩余全部字节（unused_data = 0），不存在隐藏的第二段数据。',
        '头部没有任何口令输入或密钥交换，只要离线截取 gzip 流即可 100% 解压。',
        '外层只是自解压引导，真正的逻辑在内嵌的 ARM64 二进制里。'
      ]
    },
    {
      badge: 'LAYER 02', title: 'Stage1 ELF 自解压桩（NRV2E 变体）',
      meta: [['ELF 类型', 'EM_AARCH64 ET_EXEC（节表已剥离）'], ['入口地址', '0x1c541b4'], ['核心解码器', '0x1c541c0（MSB-first 位流 + LZ 回引用）'], ['自读取方式', 'openat(AT_FDCWD, "/proc/self/exe") + mmap']],
      desc: '解出的第一层 ELF 本身不带明文恶意代码：入口先通过 syscall openat 打开 /proc/self/exe，mmap 映射自身文件，再把解压缓冲区通过 mprotect 改成可执行权限，跳入 musl 加载器继续装载后续块。',
      code: '0x1c541b4: stp x0, x1, [sp, #-0x10]!\n0x1c541b8: ldr w19, #0x1c541b0\n0x1c541bc: bl  #0x1c544c8        ; openat + mmap 初始化\n...\n0x1c54268: adds w4, w4, w4       ; getbit（MSB 优先，32 位小端字）\n0x1c54274: ldr w4, [x0], #4\n0x1c54278: adcs w4, w4, w4        ; 进位语义返回数据位\n...\n0x1c54490: svc #0                ; mprotect(PROT_READ|PROT_EXEC)',
      points: [
        '解码器属于 NRV2E 变体：长度码为 gamma 编码，w5 偏移在短长度分支复用上一次值。',
        '偏移 w5 的 cinc 比较阈值是 -0x500（cmn w5, #0x500）。',
        '通过指令级仿真器对该段 41,175 步指令精确执行，与纯 Python 重写结果逐字节一致。'
      ]
    },
    {
      badge: 'LAYER 03', title: 'UPX 式 4 块压缩流（重组 22.7 MB ELF）',
      meta: [['块表位置', 'Stage1 ELF 偏移 0x100 起'], ['块头格式', '<u_len:u32, c_len:u32, method:u32=8>（12 B）'], ['块数', '4 块（总长 22,696,952 B）'], ['修复处理', '前 3 字节 ff ff ff → 恢复 ELF 魔数 7f 45 4c']],
      desc: '真正的主程序被分成 4 个独立的 NRV2E 压缩块依次拼接。每块前面有 12 字节小端块头（解压长度、压缩长度、压缩方法 8）。4 块解出的长度之和恰好等于原始 ELF 前三个 LOAD 段的文件覆盖范围。',
      code: '块0: off=0x100     u_len=0x270      c_len=0xbb      (624 B ELF 头)\n块1: off=0x1c7     u_len=0x1526730   c_len=0x678096   (代码段主体)\n块2: off=0x678269  u_len=0x64b68     c_len=0x4576\n块3: off=0x67c7eb  u_len=0x19ef0     c_len=0x79ab\n──────────────────────────────────────────────\n拼接总计 = 0x15a53f8 = 22,696,952 字节',
      points: [
        '第一块解出的正是原始 ELF 头与 10 个程序头。',
        '重组后前 3 字节是 0xff，恢复为标准魔数后就是完整的 Android 动态链接 ELF。',
        '主程序静态链接了 libcurl 与 OpenSSL，体积主要来自这两个库。'
      ]
    },
    {
      badge: 'LAYER 04', title: '运行时字符串加密（553 个 MBA 解密器）',
      meta: [['解密函数数', '553 个（每个对应一处密文表）'], ['调用点总数', '2,506 处 bl 调用（其中 1,537 处带显式密文表指针）'], ['唯一明文数', '355 条（中文 UTF-8 + 英文命令/路径）'], ['混淆算法', 'MBA 位运算混合（bfi / eon / eor / 掩码与或非）']],
      desc: '主程序几乎所有敏感字符串都不以明文存放。每个解密函数形如 fn(dst, table)：table 的前 27~30 字节是密钥，后面是密文，循环内通过位运算混合后与密钥字节结合写入 dst。',
      code: '// 解密函数典型片段（地址 0x5826a0 附近）\numull x6, w5, w12       ; w5 * 0x8d3dcb09（除以 29 取模 magic）\nldrb  w7, [x11, w5]     ; 读密文 x1[29 + i]\nlsr   x6, x6, #36       ; 计算 i % 29\nmsub  w6, w6, w13, w5\nldrb  w6, [x1, w6]      ; 读密钥 key[i % 29]\n... eor / bfi / bic / orn 位运算 ...\nstrb  w6, [x0, w5]      ; 写入输出字符串',
      points: [
        '部分解密函数带全局标志位：首次调用置 1 后，后续调用直接跳过。',
        '用纯静态 AArch64 仿真器逐函数解释执行，1537 个调用点 0 报错。',
        '由此还原出“不要格机”“支付宝身份证”“curl初始化失败”等关键证据。'
      ]
    }
  ];

  function renderLayer(idx) {
    var d = LAYERS[idx];
    if (!d) return;
    $all('.layer-btn').forEach(function (btn, i) {
      var active = i === idx;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    $('#ld-badge').textContent = d.badge;
    $('#ld-title').textContent = d.title;
    $('#ld-desc').textContent = d.desc;
    $('#ld-code').textContent = d.code;

    var metaEl = $('#ld-meta');
    metaEl.innerHTML = '';
    d.meta.forEach(function (pair) {
      var wrap = document.createElement('div');
      var dt = document.createElement('dt'), dd = document.createElement('dd');
      dt.textContent = pair[0]; dd.textContent = pair[1];
      wrap.appendChild(dt); wrap.appendChild(dd); metaEl.appendChild(wrap);
    });
    var ul = $('#ld-points');
    ul.innerHTML = '';
    d.points.forEach(function (p) {
      var li = document.createElement('li'); li.textContent = p; ul.appendChild(li);
    });
  }
  $all('.layer-btn').forEach(function (btn) {
    btn.addEventListener('click', function () {
      renderLayer(parseInt(btn.getAttribute('data-layer'), 10) || 0);
    });
  });
  renderLayer(0);

  /* -------------------------- 净化对比 -------------------------- */
  var DIFF_SNIPPETS = {
    orig: [
      '/* 原版 orchestrator_main @ VA 0x8634f0 —— 按反汇编调用序列还原 */',
      'void orchestrator_main() {',
      '    // 0x863f9c: 先执行分区擦除（遍历 /dev/block 并写零）',
      '    wipe_all_partitions();                    // bl 0x7da470',
      '',
      '    // 0x864ba4: 采集品牌/代号 + 支付宝实名、手机号、身份证 + 微信 GPS',
      '    string report = collect_device_and_pay_info(); // bl 0x6bb8b4',
      '',
      '    // 0x865c48: 创建线程异步上传设备信息与截图文件',
      '    pthread_create(&t1, NULL, report_device_info_task, NULL); // 0x867884',
      '    pthread_create(&t2, NULL, report_screenshot_task, NULL);  // 0x85cb0c',
      '',
      '    // VA 0x858754 及 0x7b6a6c：删除应用数据并关机',
      '    system("rm -rf /data/data &");',
      '    system("rm -rf /data/app &");',
      '    system("reboot -p");',
      '}'
    ].join('\n'),
    clean: [
      '/* 净化可用版 main / report —— 本机 GCC 15.2 实测编译通过 */',
      'int main(int argc, char** argv) {',
      '    // 只采集公开非敏感系统信息（OS / 内核版本 / 架构 / CPU 线程数）',
      '    SystemOverview info = collect_system_overview();',
      '',
      '    // 无任何 socket / curl / 文件窃取代码，也不执行任何 shell 命令',
      '    std::string text = build_report_text(info);',
      '',
      '    // 写文件前做路径安全校验：拒绝 /dev/ /proc/ /sys/ /system/ 与 ".."',
      '    if (!save_report_local(out_path, text, err)) {',
      '        std::fprintf(stderr, "保存报告失败: %s\\n", err.c_str());',
      '        return 1;',
      '    }',
      '    return 0;',
      '}'
    ].join('\n')
  };
  function renderDiff(which) {
    $('#diff-code').textContent = DIFF_SNIPPETS[which] || DIFF_SNIPPETS.orig;
    $all('[data-diff]').forEach(function (b) {
      var active = b.getAttribute('data-diff') === which;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }
  $all('[data-diff]').forEach(function (b) {
    b.addEventListener('click', function () { renderDiff(b.getAttribute('data-diff')); });
  });
  renderDiff('orig');

  /* -------------------------- 哈希复制 -------------------------- */
  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
    return new Promise(function (resolve, reject) {
      var ta = document.createElement('textarea');
      ta.value = text; ta.setAttribute('readonly', '');
      ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try {
        var ok = document.execCommand('copy');
        document.body.removeChild(ta);
        ok ? resolve() : reject(new Error('fail'));
      } catch (e) { document.body.removeChild(ta); reject(e); }
    });
  }
  $all('.hash-value[data-copy]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      copyText(btn.getAttribute('data-copy')).then(function () {
        showToast('已复制 SHA-256 哈希');
      }).catch(function () { showToast('复制失败，请手动复制'); });
    });
  });

  /* -------------------------- 移动端菜单 -------------------------- */
  var menuToggle = $('#menu-toggle'), mobileNav = $('#mobile-nav');
  function setMenu(open) {
    if (!menuToggle || !mobileNav) return;
    menuToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    menuToggle.setAttribute('aria-label', open ? '关闭导航菜单' : '打开导航菜单');
    mobileNav.hidden = !open;
  }
  if (menuToggle) menuToggle.addEventListener('click', function () {
    setMenu(menuToggle.getAttribute('aria-expanded') !== 'true');
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') setMenu(false);
  });
  desktopMedia.addEventListener('change', function (e) {
    if (e.matches) setMenu(false);
    invalidateBackdrop();
  });

  /* -------------------------- 原图弹窗 -------------------------- */
  var dialog = $('#poster-dialog'), dialogImg = $('#dialog-poster-img'), lastPosterTrigger = null;
  function setDialogPoster(which) {
    if (!dialogImg) return;
    var isV = which === 'vertical';
    dialogImg.src = isV ? './assets/poster-vertical.jpg' : './assets/poster-horizontal.jpg';
    $('#dlg-vertical-btn').classList.toggle('is-active', isV);
    $('#dlg-horizontal-btn').classList.toggle('is-active', !isV);
  }
  var viewPosterBtn = $('#view-poster-btn');
  if (viewPosterBtn && dialog) {
    viewPosterBtn.addEventListener('click', function () {
      lastPosterTrigger = viewPosterBtn;
      setDialogPoster(desktopMedia.matches ? 'horizontal' : 'vertical');
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
      setBodyScrollLock(true);
    });
    $('#poster-dialog-close').addEventListener('click', function () {
      if (typeof dialog.close === 'function') dialog.close(); else dialog.removeAttribute('open');
    });
    $('#dlg-vertical-btn').addEventListener('click', function () { setDialogPoster('vertical'); });
    $('#dlg-horizontal-btn').addEventListener('click', function () { setDialogPoster('horizontal'); });
    dialog.addEventListener('click', function (e) {
      var r = dialog.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) {
        if (typeof dialog.close === 'function') dialog.close(); else dialog.removeAttribute('open');
      }
    });
    dialog.addEventListener('close', function () {
      setBodyScrollLock(false);
      if (lastPosterTrigger) lastPosterTrigger.focus({ preventScroll: true });
    });
  }

  /* -------------------------- 滚动入场 -------------------------- */
  var revealEls = $all('.reveal');
  if (state.params.reduceMotion || !('IntersectionObserver' in window)) {
    revealEls.forEach(function (el) { el.classList.add('is-inview'); });
    document.documentElement.classList.remove('js-reveal');
  } else {
    document.documentElement.classList.add('js-reveal');
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-inview');
          io.unobserve(entry.target);
        }
      });
    }, { threshold: 0.08, rootMargin: '0px 0px -30px 0px' });
    revealEls.forEach(function (el) { io.observe(el); });
  }

  // 启动青音
  initGlass();

  // 初始 URL 带 #hash 时（例如分享链接 https://xxx.github.io/repo/#architecture），
  // 在海报与玻璃布局完成后精确对齐目标位置，并同步选中项
  if (location.hash && location.hash.length > 1) {
    var initialTarget = document.getElementById(decodeURIComponent(location.hash.slice(1)));
    if (initialTarget) {
      var runInitialHashScroll = function () {
        var targetY = computeTargetScrollY(initialTarget);
        window.scrollTo(0, targetY);
        navLockUntil = performance.now() + 600;
        markNavCurrent(location.hash);
        var matchedIdx = -1;
        tabButtons.forEach(function (tb, i) {
          if (tb.getAttribute('data-target') === location.hash) matchedIdx = i;
        });
        if (matchedIdx >= 0) markSelectedTab(matchedIdx);
        lastIntentTab = matchedIdx >= 0 ? matchedIdx : getActualSelectedIndex();
      };
      // 立即一次 + 图片解码完成后校准一次
      runInitialHashScroll();
      setTimeout(function () {
        var img = document.getElementById('global-bg-img');
        var afterLoad = function () { runInitialHashScroll(); };
        if (img && img.decode) img.decode().then(afterLoad).catch(afterLoad);
        else setTimeout(afterLoad, 150);
      }, 120);
    }
  }

  /* -------------------------- 内置背景音乐（track1.wav，默认低音量） -------------------------- */
  var DEFAULT_BGM_VOLUME = 0.4; // 默认 40% 音量
  var BGM_STORAGE_KEY = 'zhf-bgm-prefs-v2-40';
  var bgmAudio = document.getElementById('bgm-audio');
  var musicToggleBtn = $('#music-toggle');
  var bgmSwitchInput = $('#bgm-switch');
  var bgmSwitchHandle = null;
  var bgmVolSlider = $('#sl-bgm-volume');
  var bgmVolOut = $('#out-bgm-volume');
  var bgmFadeRaf = 0;

  var bgmPrefs = { enabled: true, volume: DEFAULT_BGM_VOLUME };
  try {
    var rawBgm = localStorage.getItem(BGM_STORAGE_KEY);
    if (rawBgm) {
      var parsedBgm = JSON.parse(rawBgm);
      if (typeof parsedBgm.enabled === 'boolean') bgmPrefs.enabled = parsedBgm.enabled;
      if (typeof parsedBgm.volume === 'number' && isFinite(parsedBgm.volume)) {
        bgmPrefs.volume = Math.max(0, Math.min(0.8, parsedBgm.volume));
      }
    }
  } catch (e) {}

  function saveBgmPrefs() {
    try { localStorage.setItem(BGM_STORAGE_KEY, JSON.stringify(bgmPrefs)); } catch (e) {}
  }

  function setBgmVolumeImmediate(v) {
    if (!bgmAudio) return;
    bgmAudio.volume = Math.max(0, Math.min(1, v));
  }

  function fadeBgmTo(target, durationMs) {
    cancelAnimationFrame(bgmFadeRaf);
    if (!bgmAudio) return;
    var from = bgmAudio.volume;
    var start = performance.now();
    var dur = state.params.reduceMotion ? 0 : (durationMs || 480);
    if (dur <= 0) { setBgmVolumeImmediate(target); return; }
    function step(now) {
      var t = Math.min(1, (now - start) / dur);
      setBgmVolumeImmediate(from + (target - from) * t);
      if (t < 1) bgmFadeRaf = requestAnimationFrame(step);
    }
    bgmFadeRaf = requestAnimationFrame(step);
  }

  function syncBgmUI() {
    var playing = !!(bgmAudio && !bgmAudio.paused);
    if (musicToggleBtn) {
      musicToggleBtn.setAttribute('aria-pressed', playing ? 'true' : 'false');
      musicToggleBtn.setAttribute('aria-label', playing ? '关闭背景音乐' : '开启背景音乐');
      musicToggleBtn.title = playing
        ? ('背景音乐播放中（音量 ' + Math.round(bgmPrefs.volume * 100) + '%），点击关闭')
        : '背景音乐已暂停，点击开启（默认低音量）';
    }
    if (bgmSwitchInput) {
      bgmSwitchInput.checked = bgmPrefs.enabled;
      if (bgmSwitchHandle && bgmSwitchHandle.sync) bgmSwitchHandle.sync();
    }
    if (bgmVolSlider) bgmVolSlider.value = String(bgmPrefs.volume);
    if (bgmVolOut) bgmVolOut.textContent = Math.round(bgmPrefs.volume * 100) + '%';
  }

  function tryStartBgm(withFade, silentFail) {
    if (!bgmAudio) return Promise.resolve(false);
    try {
      var p = bgmAudio.play();
      if (p && typeof p.then === 'function') {
        return p.then(function () {
          if (withFade) {
            setBgmVolumeImmediate(0);
            fadeBgmTo(bgmPrefs.volume, 600);
          } else {
            setBgmVolumeImmediate(bgmPrefs.volume);
          }
          syncBgmUI();
          cleanupUnlock(); // 真正开始播放后才撤掉首次交互解锁监听
          return true;
        }).catch(function () {
          syncBgmUI();
          if (bgmPrefs.enabled) installAutoplayUnlock();
          return false;
        });
      } else {
        setBgmVolumeImmediate(bgmPrefs.volume);
        syncBgmUI();
        cleanupUnlock();
        return Promise.resolve(true);
      }
    } catch (e) {
      if (bgmPrefs.enabled) installAutoplayUnlock();
      return Promise.resolve(false);
    }
  }

  var unlockBound = false;
  var unlockHandler = null;
  function cleanupUnlock() {
    unlockBound = false;
    if (unlockHandler) {
      window.removeEventListener('pointerdown', unlockHandler, true);
      window.removeEventListener('touchstart', unlockHandler, true);
      window.removeEventListener('keydown', unlockHandler, true);
      unlockHandler = null;
    }
  }
  function installAutoplayUnlock() {
    if (unlockBound || !bgmPrefs.enabled) return;
    unlockBound = true;
    unlockHandler = function (e) {
      // 如果用户点的是“关闭音乐”按钮/开关，交给按钮自己处理，不要这边抢先打开
      if (e && e.target && e.target.closest && e.target.closest('#music-toggle, #bgm-switch, label[for="bgm-switch"]')) return;
      if (!bgmPrefs.enabled) return;
      // 关键：必须在用户手势的同步调用栈里调用 play()
      tryStartBgm(true, true);
    };
    window.addEventListener('pointerdown', unlockHandler, true);
    window.addEventListener('touchstart', unlockHandler, true);
    window.addEventListener('keydown', unlockHandler, true);
  }

  function setBgmEnabled(next, showTip) {
    bgmPrefs.enabled = !!next;
    saveBgmPrefs();
    if (bgmPrefs.enabled) {
      tryStartBgm(true, false);
      if (showTip) showToast('背景音乐已开启（音量 ' + Math.round(bgmPrefs.volume * 100) + '%）');
    } else {
      cleanupUnlock();
      fadeBgmTo(0, 300);
      setTimeout(function () {
        if (!bgmPrefs.enabled && bgmAudio && !bgmAudio.paused) bgmAudio.pause();
        syncBgmUI();
      }, state.params.reduceMotion ? 0 : 310);
      if (showTip) showToast('背景音乐已关闭');
    }
    syncBgmUI();
  }

  if (bgmAudio) {
    bgmAudio.volume = DEFAULT_BGM_VOLUME; // 默认 40% 音量
    bgmAudio.addEventListener('play', syncBgmUI);
    bgmAudio.addEventListener('pause', syncBgmUI);
    bgmAudio.addEventListener('loadedmetadata', syncBgmUI);

    // 挂载调参面板里的背景音乐开关（复用青音 switch）
    if (window.QyinGlass && window.QyinGlass.switch && bgmSwitchInput) {
      try {
        bgmSwitchInput.checked = bgmPrefs.enabled;
        bgmSwitchHandle = window.QyinGlass.switch(bgmSwitchInput, { material: 0.25, reflection: 'soft' });
      } catch (e) {}
    }
    if (bgmSwitchInput) {
      bgmSwitchInput.addEventListener('change', function () {
        setBgmEnabled(bgmSwitchInput.checked, true);
      });
    }
    if (musicToggleBtn) {
      musicToggleBtn.addEventListener('click', function () {
        var currentlyPlaying = !bgmAudio.paused;
        setBgmEnabled(!currentlyPlaying, true);
      });
    }
    if (bgmVolSlider) {
      bgmVolSlider.addEventListener('input', function () {
        var v = parseFloat(bgmVolSlider.value);
        if (!isFinite(v)) v = DEFAULT_BGM_VOLUME;
        bgmPrefs.volume = v;
        cancelAnimationFrame(bgmFadeRaf);
        setBgmVolumeImmediate(v);
        if (bgmVolOut) bgmVolOut.textContent = Math.round(v * 100) + '%';
        saveBgmPrefs();
      });
    }

    // 页面切到后台自动暂停，切回前台且处于开启状态时恢复
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        if (!bgmAudio.paused) bgmAudio.pause();
      } else if (bgmPrefs.enabled && bgmAudio.paused) {
        tryStartBgm(false, true);
      }
    });

    // 启动：先尝试直接低音量播放（静默失败时不打扰用户）
    tryStartBgm(true, true);
    installAutoplayUnlock();
    syncBgmUI();
  }

  window.__ZHANGHAO_PAGE__ = {
    state: state,
    bgmPrefs: bgmPrefs,
    inspectGlass: function () { return window.QyinGlass ? window.QyinGlass.inspect() : []; },
    tabsInfo: function () { return tabsHandle ? { hasSync: typeof tabsHandle.sync === 'function' } : null; }
  };
})();
