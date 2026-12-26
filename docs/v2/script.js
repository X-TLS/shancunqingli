/* 张豪全防.sh 重构版 UI — 工作台交互脚本 */
(function () {
  'use strict';

  // 调参后在这里固定默认参数
  var USER_DEFAULT_GLASS = {
    material: 0.78, frost: 0.85, thickness: 1.0, refraction: 1.05,
    shine: 1.0, elasticity: 1.0, opacity: 1.0, bgDim: 0.62,
    reflection: 'soft', quality: 'auto', reduceMotion: false
  };
  var STORAGE_KEY = 'zhf-glass-params-v2-workbench';
  var THEME_KEY = 'zhf-theme';
  var BGM_KEY = 'zhf-bgm-prefs-v2-40';

  function $(s, r) { return (r || document).querySelector(s); }
  function $all(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }

  var reduceMedia = window.matchMedia('(prefers-reduced-motion: reduce)');
  var desktopMedia = window.matchMedia('(min-width: 900px)');

  var state = {
    view: 'overview',
    theme: document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark',
    params: loadParams(),
    currentLayer: 0,
    currentStep: 0
  };

  function loadParams() {
    var p = {}, k;
    for (k in USER_DEFAULT_GLASS) if (Object.prototype.hasOwnProperty.call(USER_DEFAULT_GLASS, k)) p[k] = USER_DEFAULT_GLASS[k];
    if (reduceMedia.matches) p.reduceMotion = true;
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw) { var s = JSON.parse(raw); for (k in p) if (s && s[k] !== undefined) p[k] = s[k]; }
    } catch (e) {}
    return p;
  }
  function saveParams() { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state.params)); } catch (e) {} }

  var toastTimer = null;
  function showToast(msg) {
    var t = $('#toast'); if (!t) return;
    t.textContent = msg; t.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('is-visible'); }, 2000);
  }

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
    return new Promise(function (resolve, reject) {
      var ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy') ? resolve() : reject(); } catch (e) { reject(e); }
      document.body.removeChild(ta);
    });
  }

  /* ---------------------- 视图切换（工作台核心：切换面板不滚动长页） ---------------------- */
  var VIEW_TITLES = {
    overview: ['总览与海报', '张豪全防.sh · 闪存清理样本拆解'],
    layers: ['四层壳结构', 'makeself → NRV2E 自解压桩 → 四块流 → MBA 混淆'],
    flow: ['行为链路', '环境检测、信息采集、上传与分区擦除顺序'],
    specs: ['指纹与检测', 'SHA-256 哈希、ELF 参数与特征开关文件'],
    compare: ['原版 vs 净化对照', '原版反汇编伪码与可编译净化源码左右对照']
  };

  var VIEW_HASH_ALIAS = {
    '#overview': 'overview', '#poster': 'overview',
    '#architecture': 'layers', '#layers': 'layers',
    '#capabilities': 'flow', '#flow': 'flow',
    '#specs': 'specs', '#detection': 'specs',
    '#cleanroom': 'compare', '#compare': 'compare'
  };

  function setView(view, pushHash) {
    if (!VIEW_TITLES[view]) view = 'overview';
    state.view = view;
    $all('.view-link').forEach(function (b) {
      var active = b.getAttribute('data-view') === view;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-current', active ? 'page' : 'false');
    });
    $all('[data-view-panel]').forEach(function (p) {
      var active = p.getAttribute('data-view-panel') === view;
      p.hidden = !active;
      p.classList.toggle('is-active', active);
      if (active && !state.params.reduceMotion) {
        p.classList.remove('is-entering');
        void p.offsetWidth;
        p.classList.add('is-entering');
      }
    });
    var titles = VIEW_TITLES[view];
    $('#crumb-current').textContent = titles[0];
    $('#crumb-sub').textContent = titles[1];
    var stage = $('#stage');
    if (stage) stage.scrollTop = 0;
    closeSidebar();
    try { history.replaceState(null, '', '#' + view); } catch (e) {}
    refreshGlass();
  }

  $all('.view-link').forEach(function (b) {
    b.addEventListener('click', function () { setView(b.getAttribute('data-view')); });
  });
  $all('[data-go-view]').forEach(function (b) {
    b.addEventListener('click', function () { setView(b.getAttribute('data-go-view')); });
  });
  window.addEventListener('hashchange', function () {
    var v = VIEW_HASH_ALIAS[location.hash] || (location.hash ? location.hash.slice(1) : '');
    if (VIEW_TITLES[v]) setView(v, false);
  });

  // 支持从旧版带 hash 跳过来时对应到重构版面板
  (function () {
    var initV = VIEW_HASH_ALIAS[location.hash] || (location.hash ? location.hash.slice(1) : '');
    setView(VIEW_TITLES[initV] ? initV : 'overview', false);
  })();

  /* ---------------------- 移动端侧边栏抽屉 ---------------------- */
  function openSidebar() {
    $('#sidebar').classList.add('is-open'); $('#sidebar-backdrop').hidden = false;
    $('#app-shell').classList.add('has-open-drawer');
    $('#sidebar-open').setAttribute('aria-expanded', 'true');
  }
  function closeSidebar() {
    $('#sidebar').classList.remove('is-open'); $('#sidebar-backdrop').hidden = true;
    $('#app-shell').classList.remove('has-open-drawer');
    $('#sidebar-open').setAttribute('aria-expanded', 'false');
  }
  $('#sidebar-open').addEventListener('click', function () {
    $('#sidebar').classList.contains('is-open') ? closeSidebar() : openSidebar();
  });
  $('#sidebar-close').addEventListener('click', closeSidebar);
  $('#sidebar-backdrop').addEventListener('click', closeSidebar);
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') closeSidebar();
  });
  desktopMedia.addEventListener('change', function () { closeSidebar(); invalidateBackdrop(); });

  /* ---------------------- 海报切换与弹窗 ---------------------- */
  var posterMode = 'auto';
  var posterImg = $('#poster-main-img'), posterBox = posterImg.closest('.poster-hero__img');
  function updatePosterDisplay() {
    var vertical = posterMode === 'vertical' || (posterMode === 'auto' && !desktopMedia.matches);
    posterImg.src = vertical ? '../assets/poster-vertical.jpg' : '../assets/poster-horizontal.jpg';
    posterBox.classList.toggle('is-vertical', vertical);
    $('#poster-prev-btn').classList.toggle('is-active', !vertical);
    $('#poster-prev-btn').setAttribute('aria-pressed', !vertical ? 'true' : 'false');
    $('#poster-next-btn').classList.toggle('is-active', vertical);
    $('#poster-next-btn').setAttribute('aria-pressed', vertical ? 'true' : 'false');
    $('#poster-mode-label').textContent = vertical ? '当前显示竖版海报（1080×1920）' : '当前显示横版海报（1920×1080）';
    invalidateBackdrop();
  }
  $('#poster-prev-btn').addEventListener('click', function () { posterMode = 'horizontal'; updatePosterDisplay(); });
  $('#poster-next-btn').addEventListener('click', function () { posterMode = 'vertical'; updatePosterDisplay(); });
  updatePosterDisplay();

  var posterDialog = $('#poster-dialog'), lastPosterBtn = null;
  $('#open-poster-dialog').addEventListener('click', function (e) {
    lastPosterBtn = e.currentTarget;
    var vertical = posterMode === 'vertical' || (posterMode === 'auto' && !desktopMedia.matches);
    $('#dialog-poster-img').src = vertical ? '../assets/poster-vertical.jpg' : '../assets/poster-horizontal.jpg';
    posterDialog.showModal();
  });
  $('#close-poster-dialog').addEventListener('click', function () { posterDialog.close(); });
  posterDialog.addEventListener('close', function () { if (lastPosterBtn) lastPosterBtn.focus({ preventScroll: true }); });

  /* ---------------------- 四层壳数据 ---------------------- */
  var LAYERS = [
    {
      badge: 'LAYER 01', title: 'makeself 自解压 Shell 外壳',
      meta: [['位置', '第 1 – 45 行明文 shell'], ['数据偏移', '第 46 行 / 字节偏移 955'], ['算法', '标准 gzip'], ['解压产物', '6,836,464 B ELF']],
      desc: '非 root 时用 su -c 提权重跑自身；把第 46 行起的尾部字节通过 tail 管道喂给 gzip -cd 解压到 /tmp 临时目录，赋权后直接执行。',
      code: 'if [ "$(id -u)" -ne 0 ]; then exec su -c "sh \'$0\'"; fi\nskip=46\ngztmpdir=$(mktemp -d "${TMPDIR}gztmpXXXXXXXXX")\ntail -n +$skip <"$0" | gzip -cd > "$gztmp"\nchmod 700 "$gztmp"\n"$gztmp" "$@"',
      points: ['gzip 流恰好覆盖文件全部剩余字节，后面没有藏别的包。', '没有任何口令密钥，离线解 gzip 就能拿到下一层 ELF。']
    },
    {
      badge: 'LAYER 02', title: 'Stage1 ELF 自解压桩（NRV2E 变体）',
      meta: [['类型', 'AArch64 ET_EXEC（无节表）'], ['入口', '0x1c541b4'], ['解码器', '0x1c541c0'], ['方式', 'openat("/proc/self/exe") + mmap']],
      desc: '先 mmap 自身文件，在内存中执行 NRV2E 变体解码器（MSB 优先位流），解到匿名内存后用 mprotect 改为可执行权限，跳到 musl 加载器。',
      code: '0x1c541b4: stp x0, x1, [sp, #-0x10]!\n0x1c541bc: bl  #0x1c544c8        ; openat + mmap\n0x1c54268: adds w4, w4, w4       ; getbit\n0x1c54278: adcs w4, w4, w4\n...\n0x1c54490: svc #0                ; mprotect(PROT_READ|PROT_EXEC)',
      points: ['偏移 w5 在短长度路径复用，cinc 阈值为 -0x500。', '指令级仿真执行 41,175 步，与纯 Python 重写结果逐字节一致。']
    },
    {
      badge: 'LAYER 03', title: 'UPX 式 4 块压缩流（22.7 MB ELF）',
      meta: [['块表', '偏移 0x100'], ['块头', '<u_len, c_len, method=8>'], ['块数', '4 块'], ['总大小', '22,696,952 字节']],
      desc: '主程序被切成 4 个独立压缩块，每块带 12 字节小端头，解压后顺序拼成一个完整的 22.7 MB ELF。',
      code: '块0: off=0x100     u_len=0x270      c_len=0xbb\n块1: off=0x1c7     u_len=0x1526730   c_len=0x678096\n块2: off=0x678269  u_len=0x64b68     c_len=0x4576\n块3: off=0x67c7eb  u_len=0x19ef0     c_len=0x79ab',
      points: ['前 3 字节被壳改写为 ff ff ff，恢复 7f 45 4c 后即为标准 ELF 魔数。', '主程序静态链接了 libcurl 与 OpenSSL，因此体积达到 22.7 MB。']
    },
    {
      badge: 'LAYER 04', title: '运行时字符串加密（553 个 MBA 解密器）',
      meta: [['解密函数', '553 个'], ['调用点', '1,537 处显式密文表'], ['唯一明文', '355 条'], ['算法', 'MBA 位运算混合']],
      desc: '每个解密函数带一段内嵌密钥（前 27~30 字节）与密文，通过 eor / bfi / orn 等位运算混合循环写入输出缓冲。',
      code: '// 典型解密片段（VA 0x5826a0）\numull x6, w5, w12\nldrb  w7, [x11, w5]\nlsr   x6, x6, #36\nmsub  w6, w6, w13, w5\nldrb  w6, [x1, w6]\n... eor / bfi / bic / orn ...\nstrb  w6, [x0, w5]',
      points: ['部分函数带全局标志位，首次调用后直接跳过防止重复解密。', '用静态仿真逐个执行解密函数，还原出 355 条中文与命令字符串。']
    }
  ];

  function renderLayer(idx) {
    var d = LAYERS[idx]; if (!d) return;
    state.currentLayer = idx;
    $all('.rail-item').forEach(function (b, i) {
      b.classList.toggle('is-active', i === idx);
      b.setAttribute('aria-pressed', i === idx ? 'true' : 'false');
    });
    $('#v2-ld-badge').textContent = d.badge;
    $('#v2-ld-title').textContent = d.title;
    $('#v2-ld-desc').textContent = d.desc;
    $('#v2-ld-code').textContent = d.code;
    var meta = $('#v2-ld-meta'); meta.innerHTML = '';
    d.meta.forEach(function (p) {
      var div = document.createElement('div'), dt = document.createElement('dt'), dd = document.createElement('dd');
      dt.textContent = p[0]; dd.textContent = p[1];
      div.appendChild(dt); div.appendChild(dd); meta.appendChild(div);
    });
    var ul = $('#v2-ld-points'); ul.innerHTML = '';
    d.points.forEach(function (t) { var li = document.createElement('li'); li.textContent = t; ul.appendChild(li); });
  }
  $all('.rail-item').forEach(function (b) {
    b.addEventListener('click', function () { renderLayer(parseInt(b.getAttribute('data-layer'), 10) || 0); });
  });
  $('#copy-layer-code-btn').addEventListener('click', function () {
    copyText($('#v2-ld-code').textContent).then(function () { showToast('已复制当前层代码'); });
  });
  renderLayer(0);

  /* ---------------------- 行为步进器 ---------------------- */
  var STEPS = [
    {
      title: '1. 环境检测与开关判断',
      desc: '先检查 VPN 网卡和作者白名单，命中自己人或特定分析环境就直接退出。',
      outcome: '非白名单、无 VPN、或指定目录不存在 /data/linuxnhe/不要格机 时继续往下走。',
      code: '/sys/class/net/tun0                  -> “检测到VPN，程序退出”\n0x52e950 (白名单函数)                -> “白名单用户，程序已自动退出”\n/data/linuxnhe/不检查虚拟环境\n/data/linuxnhe/不检查重定向\n/data/linuxnhe/不要格机                -> “[模拟] 验证通过”'
    },
    {
      title: '2. 关闭 ADB 与加载内核模块',
      desc: '通过 system 调用 settings put global adb_enabled 0 关闭 USB 调试，随后准备 KernelPatch 内核模块。',
      outcome: 'SUPERKEY 鉴权失败则退出；通过后执行 kpm load 装载 /data/kpatch。',
      code: 'system("settings put global adb_enabled 0")   ; 调用点 VA 0x519734\n读取并解码 /data/kpatch\napd kpm load ...\n“超级密钥鉴权失败，程序退出”'
    },
    {
      title: '3. 采集支付宝与微信账户信息',
      desc: '利用 root 权限读取支付宝和微信的私有数据库与配置文件，提取实名、身份证号和位置。',
      outcome: '汇总为带“- 支付宝实名：”“- 支付宝身份证：”“- 微信GPS：”标签的文本报告。',
      code: '主采集函数 VA: 0x6bb8b4\n支付宝 XML/DB (0x6e1cb4): startup_reserved.xml, alipayclient.db\nKV 扫描 (0x721f80): originOwnerName / originCertNo (.antkv)\n手机号正则: \\b1[3-9]\\d{9}\\b\n微信位置: __T_Last_Gps_Cell__'
    },
    {
      title: '4. 远程上传与截图分发',
      desc: '用静态链接的 libcurl 向远端接口发 JSON 文本和 multipart 文件，并解析返回的 media_id 二次发送。',
      outcome: '上传前若发现 tun0 VPN 会取消截图和设备信息发送。',
      code: '文本构造 0x4f45f4: {"msgtype":"text","text":{"content":"..."}}\n文件上传 0x5bf484: multipart 字段 media -> media_id\n文件发送 0x5c8838: {"msgtype":"file","file":{"media_id":"..."}}\nURL 参数附带 &sign=\n“[统计]/[发送] 检测到VPN，取消...”'
    },
    {
      title: '5. 分区擦除、删数据与关机',
      desc: '遍历 /dev/block 分区先卸载再 mmap 写零，同时后台执行 rm -rf 删除数据和应用，最后重启或关机。',
      outcome: '提示“120秒后自动重启”，最终执行 reboot 或 reboot -p。',
      code: '擦除主函数 VA 0x7da470 / 单分区写零 VA 0x81b178\n“擦除完成,擦除总分区 %d 个，成功 %d 个，失败 %d 个”\nVA 0x858754: system("rm -rf /data/data &")\nsystem("rm -rf /data/app &")\nsystem("reboot -p")'
    }
  ];

  function renderStep(idx) {
    var n = STEPS.length;
    idx = ((idx % n) + n) % n;
    state.currentStep = idx;
    var d = STEPS[idx];
    $('#flow-title').textContent = d.title;
    $('#flow-desc').textContent = d.desc;
    $('#flow-outcome').textContent = d.outcome;
    $('#flow-code').textContent = d.code;
    $('#flow-indicator').textContent = (idx + 1) + ' / ' + n;
    $all('.flow-step-btn').forEach(function (b, i) {
      b.classList.toggle('is-active', i === idx);
    });
  }
  $all('.flow-step-btn').forEach(function (b) {
    b.addEventListener('click', function () { renderStep(parseInt(b.getAttribute('data-step'), 10) || 0); });
  });
  $('#flow-prev').addEventListener('click', function () { renderStep(state.currentStep - 1); });
  $('#flow-next').addEventListener('click', function () { renderStep(state.currentStep + 1); });
  renderStep(0);

  /* ---------------------- 哈希复制 ---------------------- */
  $all('.hash-value[data-copy]').forEach(function (b) {
    b.addEventListener('click', function () {
      copyText(b.getAttribute('data-copy')).then(function () { showToast('已复制 SHA-256'); });
    });
  });

  /* ======================= 主题切换 ======================= */
  var themeBtn = $('#theme-toggle');
  function applyTheme() {
    document.documentElement.setAttribute('data-theme', state.theme);
    var lbl = themeBtn.querySelector('.theme-label');
    if (lbl) lbl.textContent = state.theme === 'light' ? '浅色' : '深色';
    var meta = $('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', state.theme === 'light' ? '#e6f2ff' : '#040b1c');
    var r = document.documentElement.style;
    r.setProperty('--overlay-rgb', state.theme === 'light' ? '232,244,255' : '4,11,28');
    r.setProperty('--bg-dim', String(state.params.bgDim));
    if (window.QyinGlass) {
      window.QyinGlass.configure({ theme: state.theme });
      surfaces.forEach(function (h) { try { h.update({ theme: state.theme, material: state.theme === 'light' ? 0.85 : state.params.material }); } catch (e) {} });
      invalidateBackdrop();
    }
    try { localStorage.setItem(THEME_KEY, state.theme); } catch (e) {}
  }
  themeBtn.addEventListener('click', function () {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    applyTheme();
  });

  /* ======================= 背景音乐（40% 默认） ======================= */
  var bgmAudio = $('#bgm-audio'), musicBtn = $('#music-toggle'), musicLbl = $('#music-label');
  var bgmSwitchInput = $('#bgm-switch'), bgmSwitchHandle = null;
  var bgmVolSlider = $('#sl-bgm-volume'), bgmVolOut = $('#out-bgm-volume');
  var bgmPrefs = { enabled: true, volume: 0.4 };
  try {
    var rb = localStorage.getItem(BGM_KEY);
    if (rb) { var ob = JSON.parse(rb); if (typeof ob.enabled === 'boolean') bgmPrefs.enabled = ob.enabled; if (typeof ob.volume === 'number') bgmPrefs.volume = ob.volume; }
  } catch (e) {}

  function saveBgm() { try { localStorage.setItem(BGM_KEY, JSON.stringify(bgmPrefs)); } catch (e) {} }

  function syncBgmUI() {
    var playing = bgmAudio && !bgmAudio.paused;
    musicBtn.setAttribute('aria-pressed', playing ? 'true' : 'false');
    musicLbl.textContent = playing ? '音乐:开' : '音乐:关';
    if (bgmSwitchInput) { bgmSwitchInput.checked = bgmPrefs.enabled; if (bgmSwitchHandle && bgmSwitchHandle.sync) bgmSwitchHandle.sync(); }
    if (bgmVolSlider) bgmVolSlider.value = String(bgmPrefs.volume);
    if (bgmVolOut) bgmVolOut.textContent = Math.round(bgmPrefs.volume * 100) + '%';
  }

  var unlockBound = false, unlockHandler = null;
  function cleanupUnlock() {
    unlockBound = false;
    if (unlockHandler) {
      window.removeEventListener('pointerdown', unlockHandler, true);
      window.removeEventListener('keydown', unlockHandler, true);
      unlockHandler = null;
    }
  }
  function tryPlayBgm() {
    if (!bgmAudio) return;
    try {
      var p = bgmAudio.play();
      if (p && p.then) p.then(function () { bgmAudio.volume = bgmPrefs.volume; syncBgmUI(); cleanupUnlock(); }).catch(function () { syncBgmUI(); installUnlock(); });
    } catch (e) { installUnlock(); }
  }
  function installUnlock() {
    if (unlockBound || !bgmPrefs.enabled) return;
    unlockBound = true;
    unlockHandler = function (e) {
      if (e && e.target && e.target.closest && e.target.closest('#music-toggle, #bgm-switch, label[for="bgm-switch"]')) return;
      if (bgmPrefs.enabled) tryPlayBgm();
    };
    window.addEventListener('pointerdown', unlockHandler, true);
    window.addEventListener('keydown', unlockHandler, true);
  }
  function setBgmEnabled(next, tip) {
    bgmPrefs.enabled = !!next; saveBgm();
    if (bgmPrefs.enabled) { tryPlayBgm(); if (tip) showToast('背景音乐已开启'); }
    else { cleanupUnlock(); if (bgmAudio) bgmAudio.pause(); if (tip) showToast('背景音乐已关闭'); }
    syncBgmUI();
  }

  if (bgmAudio) {
    bgmAudio.volume = 0.4;
    bgmAudio.addEventListener('play', syncBgmUI);
    bgmAudio.addEventListener('pause', syncBgmUI);
    musicBtn.addEventListener('click', function () { setBgmEnabled(bgmAudio.paused, true); });
    bgmSwitchInput.addEventListener('change', function () { setBgmEnabled(bgmSwitchInput.checked, true); });
    bgmVolSlider.addEventListener('input', function () {
      bgmPrefs.volume = parseFloat(bgmVolSlider.value);
      bgmAudio.volume = bgmPrefs.volume;
      bgmVolOut.textContent = Math.round(bgmPrefs.volume * 100) + '%';
      saveBgm();
    });
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) { if (!bgmAudio.paused) bgmAudio.pause(); }
      else if (bgmPrefs.enabled && bgmAudio.paused) tryPlayBgm();
    });
    if (window.QyinGlass && window.QyinGlass.switch) {
      try { bgmSwitchHandle = window.QyinGlass.switch(bgmSwitchInput, { material: 0.25 }); } catch (e) {}
    }
    tryPlayBgm();
    installUnlock();
    syncBgmUI();
  }

  /* ======================= 青音液态玻璃挂载 ======================= */
  var sharedBackdrop = null, surfaces = [];

  function drawBackdrop(ctx, w, h) {
    if (state.theme === 'light') {
      ctx.fillStyle = '#e6f2ff'; ctx.fillRect(0, 0, w, h);
      var li = desktopMedia.matches ? $('#global-bg-light-img') : $('#global-bg-light-img');
      if (li && li.complete && li.naturalWidth) {
        var ls = Math.max(w / li.naturalWidth, h / li.naturalHeight);
        ctx.drawImage(li, (w - li.naturalWidth * ls) / 2, (h - li.naturalHeight * ls) / 2, li.naturalWidth * ls, li.naturalHeight * ls);
      }
      return true;
    }
    ctx.fillStyle = '#040b1c'; ctx.fillRect(0, 0, w, h);
    var im = desktopMedia.matches ? posterHorizontal : posterVertical;
    if (im.complete && im.naturalWidth) {
      var s = Math.max(w / im.naturalWidth, h / im.naturalHeight);
      ctx.drawImage(im, (w - im.naturalWidth * s) / 2, (h - im.naturalHeight * s) * 0.25, im.naturalWidth * s, im.naturalHeight * s);
    }
    var d = state.params.bgDim;
    ctx.fillStyle = 'rgba(4,11,28,' + (d * 0.9) + ')';
    ctx.fillRect(0, 0, w, h);
    return true;
  }

  var posterVertical = new Image(), posterHorizontal = new Image();
  posterVertical.src = '../assets/poster-vertical.jpg';
  posterHorizontal.src = '../assets/poster-horizontal.jpg';
  posterVertical.addEventListener('load', invalidateBackdrop);
  posterHorizontal.addEventListener('load', invalidateBackdrop);
  $('#global-bg-light-img').addEventListener('load', invalidateBackdrop);

  function glassOpts(extra) {
    var p = state.params;
    var o = {
      material: state.theme === 'light' ? Math.max(0.85, p.material) : p.material,
      frost: p.frost, thickness: p.thickness, refraction: p.refraction,
      shine: p.shine, opacity: p.opacity, reflection: p.reflection, quality: p.quality,
      theme: state.theme
    };
    for (var k in extra) if (Object.prototype.hasOwnProperty.call(extra, k)) o[k] = extra[k];
    return o;
  }

  function initGlass() {
    document.body.classList.toggle('reduce-motion', state.params.reduceMotion);
    applyTheme();
    var Q = window.QyinGlass;
    if (!Q) {
      var sw = $('#motion-switch');
      if (sw) { sw.checked = state.params.reduceMotion; sw.addEventListener('change', function () { state.params.reduceMotion = sw.checked; document.body.classList.toggle('reduce-motion', state.params.reduceMotion); saveParams(); }); }
      return;
    }
    Q.configure({ theme: state.theme, reduceMotion: state.params.reduceMotion, quality: state.params.quality, reflection: state.params.reflection });
    try {
      sharedBackdrop = Q.sharedBackdrop($('#global-bg'), drawBackdrop);
      Q.configure({ backdrop: sharedBackdrop });
    } catch (e) {}

    // 给主要面板挂玻璃，但舞台长文阅读区保留稳定磨砂底色
    $all('.layer-stage, .flow-card, .compare-col, .poster-hero, .inline-metrics').forEach(function (el) {
      try { surfaces.push(Q.surface(el, glassOpts({}))); } catch (e) {}
    });
    // 减少动态开关
    var sw = $('#motion-switch');
    if (sw) {
      sw.checked = state.params.reduceMotion;
      if (Q.switch) { try { Q.switch(sw, { material: 0.25 }); } catch (e) {} }
      sw.addEventListener('change', function () {
        state.params.reduceMotion = sw.checked;
        document.body.classList.toggle('reduce-motion', state.params.reduceMotion);
        Q.configure({ reduceMotion: state.params.reduceMotion });
        saveParams(); refreshGlass();
      });
    }
  }

  function invalidateBackdrop() { if (sharedBackdrop) sharedBackdrop.invalidate(); refreshGlass(); }
  function refreshGlass() { if (window.QyinGlass) window.QyinGlass.refresh(); }

  /* ======================= 调参面板 ======================= */
  var BND = [
    ['material', '#sl-material', '#out-material'],
    ['frost', '#sl-frost', '#out-frost'],
    ['thickness', '#sl-thickness', '#out-thickness'],
    ['refraction', '#sl-refraction', '#out-refraction'],
    ['shine', '#sl-shine', '#out-shine'],
    ['elasticity', '#sl-elasticity', '#out-elasticity'],
    ['opacity', '#sl-opacity', '#out-opacity'],
    ['bgDim', '#sl-bg-dim', '#out-bg-dim']
  ];
  function updatePreview() { $('#tuner-json-preview').textContent = JSON.stringify(state.params, null, 2); }
  function applyParamsLive() {
    var p = state.params;
    document.body.classList.toggle('reduce-motion', p.reduceMotion);
    document.documentElement.style.setProperty('--bg-dim', String(p.bgDim));
    if (window.QyinGlass) {
      window.QyinGlass.configure({ reflection: p.reflection, quality: p.quality, reduceMotion: p.reduceMotion });
      surfaces.forEach(function (h) { try { h.update(glassOpts({})); } catch (e) {} });
      invalidateBackdrop();
    }
  }
  BND.forEach(function (b) {
    var sl = $(b[1]), out = $(b[2]);
    sl.addEventListener('input', function () {
      var v = parseFloat(sl.value); state.params[b[0]] = v;
      out.textContent = v.toFixed(2); applyParamsLive(); saveParams(); updatePreview();
    });
  });
  $('#sel-reflection').addEventListener('change', function (e) { state.params.reflection = e.target.value; applyParamsLive(); saveParams(); updatePreview(); });
  $('#sel-quality').addEventListener('change', function (e) { state.params.quality = e.target.value; applyParamsLive(); saveParams(); updatePreview(); });

  function syncTunerInputs() {
    var p = state.params;
    BND.forEach(function (b) { $(b[1]).value = p[b[0]]; $(b[2]).textContent = Number(p[b[0]]).toFixed(2); });
    $('#sel-reflection').value = p.reflection; $('#sel-quality').value = p.quality;
    $('#motion-switch').checked = p.reduceMotion;
    updatePreview();
    syncBgmUI();
  }

  var tuner = $('#tuner-dialog');
  $('#open-tuner-btn').addEventListener('click', function () {
    syncTunerInputs();
    tuner.showModal();
  });
  ['#close-tuner-btn', '#done-tuner-btn'].forEach(function (s) { $(s).addEventListener('click', function () { tuner.close(); }); });
  $('#reset-params-btn').addEventListener('click', function () {
    for (var k in USER_DEFAULT_GLASS) state.params[k] = USER_DEFAULT_GLASS[k];
    applyParamsLive(); syncTunerInputs();
    try { localStorage.removeItem(STORAGE_KEY); } catch (e) {}
    showToast('已恢复默认玻璃参数');
  });
  $('#copy-params-btn').addEventListener('click', function () {
    copyText(JSON.stringify(state.params, null, 2)).then(function () { showToast('已复制参数 JSON'); });
  });

  initGlass();

  window.__V2_WORKBENCH__ = {
    state: state,
    bgmPrefs: bgmPrefs,
    setView: setView,
    inspectGlass: function () { return window.QyinGlass ? window.QyinGlass.inspect() : []; }
  };
})();
