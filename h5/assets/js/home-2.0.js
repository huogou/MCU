/* ============================================================
 * MCU Atlas 2.0 — 新版首页脚本（home-2.0.js）
 * ------------------------------------------------------------
 * 纪律：
 *   1. 数据源只用生产运行时真实数据：MCU.data.all / byRelease / byChrono /
 *      routes / routeById / expandRoute / counts / filmsOfChar / relationsOf，
 *      window.MCU_CHARACTERS / MCU_UPCOMING / MCU_NEWS / MCU_SPECIAL_ROUTES。
 *   2. 路线展开一律走 MCU.data.expandRoute()，不在本页重写路线排序/过滤算法。
 *   3. 不修改 app.js / components.js；不新增第二套数据；不改任何 data/*.js。
 *   4. 进度读写一律走 MCU.progress（键 mcu_nav_user_v1），本页不直接写
 *      localStorage；加载阶段不做任何写入（零记录用户不产生存储写入）。
 *   5. 不使用 MCU.progress.checkMilestone()（含跨设备文案且会写库），
 *      里程碑在本页只做只读展示。
 *   6. 初始化有全局守卫 + 事件全部走文档级委托，重复初始化不重复建节点、
 *      不重复绑事件。
 * ============================================================ */
(function (global) {
  'use strict';

  var MCU = global.MCU;
  if (!MCU || !MCU.ui || !MCU.data) {
    if (global.console) global.console.warn('[home] MCU 未就绪，home-2.0.js 需在 app.js 之后加载');
    return;
  }

  var doc = global.document;
  var esc = MCU.ui.esc;

  /* ── 内部核验用语过滤规则（可维护、集中定义）─────────────
     命中以下任一表述的资讯视为「内部核验口径」，不进入首页摘要区。
     仅影响首页渲染层，不改动 data/news.js，也不影响 news.html。 */
  var INTERNAL_VERIFY_TERMS = ['owner_group', '尚未核实', '爆料性质', '请谨慎参考'];
  function isPublishable(item) {
    if (!item) return false;
    var text = String(item.title || '') + ' ' + String(item.summary || '');
    for (var i = 0; i < INTERNAL_VERIFY_TERMS.length; i++) {
      if (text.indexOf(INTERNAL_VERIFY_TERMS[i]) >= 0) return false;
    }
    return true;
  }

  var CAMP_LABEL = {
    avengers: '复仇者', asgard: '阿斯加德', shield: '神盾局',
    wakanda: '瓦坎达', guardians: '银河护卫队', villain: '反派', mutant: '变种人'
  };
  var TYPE_LABEL = MCU.data.typeLabel || { movie: '电影', series: '剧集', special: '特别呈现', short: '短片' };
  var RAIL_ROUTES = ['newcomer', 'release', 'chrono'];
  var RAIL_CAP = 12;
  var LIB_CAP = 12;
  var HERO_PICKS = ['tony', 'steve', 'thor', 'natasha', 'strange', 'peter'];

  var state = {
    route: 'newcomer',
    libPhase: null,
    libType: 'all',
    libLimit: LIB_CAP,
    tlOrder: 'release',
    tlPhase: 1,
    hero: null,
    sheet: { phase: null, type: 'all' }
  };

  var els = {};
  function byId(id) { return doc.getElementById(id); }

  /* ── 数据读取（全部来自生产运行时）───────────────────── */
  function content() { return MCU.data.all; }
  function routes() { return MCU.data.routes; }
  function chars() { return global.MCU_CHARACTERS || []; }
  function upcoming() { return global.MCU_UPCOMING || []; }
  function news() { return global.MCU_NEWS || []; }
  function special() { return (global.MCU_SPECIAL_ROUTES || [])[0] || null; }
  function totalWorks() {
    var c = MCU.data.counts();
    return c.movie + c.series + c.special + c.short;
  }
  function maxPhase() {
    var m = 0;
    MCU.data.all.forEach(function (x) { if (x.phase > m) m = x.phase; });
    return m;
  }
  function routeList(id) {
    var r = MCU.data.routeById(id);
    return r ? MCU.data.expandRoute(r) : [];
  }
  function seenCount(list) {
    var n = 0;
    list.forEach(function (m) { if (MCU.progress.isSeen(m.id)) n++; });
    return n;
  }
  function nextOnRoute(routeId) {
    var list = routeList(routeId);
    for (var i = 0; i < list.length; i++) {
      if (!MCU.progress.isSeen(list[i].id)) {
        return { list: list, index: i, work: list[i], next: list[i + 1] || null };
      }
    }
    return { list: list, index: -1, work: null, next: null };
  }

  /* ── 09R2 统一当前路线解析与继续观看状态机（S1–S5）──────────
   * current_route 保存的是 savedRoute.id，不是 routeId；必须经
   * getCurrentRoute() → getSavedRoute() → .routeId 解析。
   * 首页 Hero / 02 继续观看 / 吸底条三处共用本函数，保证展示同一作品。 */
  function resolveContinue() {
    var p = MCU.progress;
    var seen = p.count();
    var total = p.total();
    var savedId = p.getCurrentRoute();
    var saved = savedId ? p.getSavedRoute(savedId) : null;
    var route = saved && MCU.data.routeById(saved.routeId) ? saved.routeId : null;
    var byRelease = routeList('release');
    var firstUnseenAll = null;
    for (var k = 0; k < byRelease.length; k++) {
      if (!p.isSeen(byRelease[k].id)) { firstUnseenAll = byRelease[k]; break; }
    }
    /* S4：全站完成 */
    if (seen >= total) {
      return { state: 'S4', route: route, saved: saved, list: [], work: null, next3: [], pct: 100, total: total };
    }
    /* S2：无有效路线 → 回退上映顺序 */
    if (!route) {
      return { state: 'S2', route: null, saved: null, list: byRelease,
               work: firstUnseenAll, next3: next3From(byRelease, firstUnseenAll), pct: 0 };
    }
    var r = nextOnRoute(route);
    var list = routeList(route);
    /* S3：当前路线看完但全站仍有未看 */
    if (!r.work) {
      return { state: 'S3', route: route, saved: saved, list: list, work: null,
               next3: [], pct: 100, fallbackWork: firstUnseenAll };
    }
    /* S5：零进度（有路线） */
    if (seen === 0) {
      return { state: 'S5', route: route, saved: saved, list: list,
               work: r.work, next3: next3From(list, r.work),
               pct: list.length ? Math.round(seenCount(list) / list.length * 100) : 0 };
    }
    /* S1：正常 */
    return { state: 'S1', route: route, saved: saved, list: list,
             work: r.work, next3: next3From(list, r.work),
             pct: list.length ? Math.round(seenCount(list) / list.length * 100) : 0 };
  }
  /* 接下来 3 部：仅取当前项之后的未看作品，不混入已看、不足按实际数量 */
  function next3From(list, work) {
    var p = MCU.progress;
    var start = work ? list.indexOf(work) + 1 : 0;
    var out = [];
    for (var i = start; i < list.length && out.length < 3; i++) {
      if (!p.isSeen(list[i].id)) out.push(list[i]);
    }
    return out;
  }

  /* ── 日期与文案 ─────────────────────────────────────── */
  function parseDay(s) {
    var m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return null;
    return new Date(+m[1], +m[2] - 1, +m[3]);
  }
  function dayLeft(s) {
    var d = parseDay(s);
    if (!d) return null;
    var t = new Date(); t.setHours(0, 0, 0, 0);
    d.setHours(0, 0, 0, 0);
    return Math.round((d - t) / 86400000);
  }
  function leftText(u) {
    if (u.status === 'tba') return '档期待定';
    var n = dayLeft(u.date);
    if (n === null) return '档期待定';
    if (n === 0) return '今天上映';
    if (n > 0) return '还有 ' + n + ' 天';
    return '已上映';
  }
  function dateParts(u) {
    var m = String(u.date || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (m) return { md: m[2] + '.' + m[3], y: m[1] };
    var y = String(u.date || '').match(/^(\d{4})$/);
    if (y) return { md: '', y: y[1] };
    return { md: '', y: '' };
  }
  function year(m) { return String(m.date || '').slice(0, 4); }

  /* ── 图片源策略 ─────────────────────────────────────────
   * A 类原创素材（assets/brand/*.webp）：Hero / 复联5 专题，09R2 起正式接入。
   * 作品视觉（assets/posters/*.jpg）：真实 TMDB 官方海报，
   *   按项目 2026-08-13 既有决策（见 data/visuals.js 文件头）采用；
   *   09R4 起首页作品库 / 继续观看 / 时间线恢复真实作品视觉。
   * 剧照(stills)与角色头像(avatars)仍保留开关位，未确认前不渲染。 */
  var IMG_ALLOW = { poster: true, still: false, avatar: true, phase: false };
  /* 海报存在性一律以 MCU.data.visual(id) 实际返回的 poster 路径为准，
     不得用 type === 'movie' 判断（电影记录含未上映作品，未必有海报）。 */
  function visualOf(id) {
    try {
      var v = MCU.data.visual(id);
      return v && v.poster ? v : null;
    } catch (e) { return null; }
  }
  function posterSrc(id) {
    if (!IMG_ALLOW.poster || !id) return '';
    var v = visualOf(id);
    if (v) return v.poster;
    /* 数据层未登记但素材已存在时，按项目统一命名规范 assets/posters/<id>.jpg 取用；
       仍以 onerror 回落档案卡兜底，不会破图。 */
    return 'assets/posters/' + id + '.jpg';
  }
  /* 以下三类为 B 类素材路径，仅在获授权并开启开关后使用 */
  function avatarSrc(id) {
    return (IMG_ALLOW.avatar && id) ? 'assets/avatars/' + id + '.jpg' : '';
  }
  function stillSrc(id) {
    if (!IMG_ALLOW.still) return '';
    var v = visualOf(id);
    return v && v.backdrop ? v.backdrop : '';
  }
  function phaseSrc(p) {
    return (IMG_ALLOW.phase && p) ? 'assets/phases/phase-' + p + '.jpg' : '';
  }
  /* ── 09R3 原创阶段氛围图（A 类原创素材，独立命名空间）─────────
   * 与 B 类 IMG_ALLOW.phase 完全解耦：这里用的是 09R3 新生成、
   * 版权与来源已在《09R3-现有素材清单与使用权限核查》中确认的原创图，
   * 因此不能通过把 IMG_ALLOW.phase 置 true 来复用（那会指向 B 类 phases/*.jpg）。
   * 6 张图覆盖 6 个叙事阶段；缺图由 onImgFail 回落 CSS 阶段色。 */
  var PHASE_ART = {
    1: 'assets/original-phases/phase-1-original.webp',
    2: 'assets/original-phases/phase-2-original.webp',
    3: 'assets/original-phases/phase-3-original.webp',
    4: 'assets/original-phases/phase-4-original.webp',
    5: 'assets/original-phases/phase-5-original.webp',
    6: 'assets/original-phases/phase-6-original.webp'
  };
  function phaseArtSrc(p) {
    var k = +p;
    return (PHASE_ART[k] != null) ? PHASE_ART[k] : '';
  }

  /* ── 09R3 英雄几何徽记（角色属性符号，不是人物肖像）──────────
   * 16 个几何符号 × 24 位角色映射；纯 SVG 内联，零图片请求。
   * 语义：标识阵营与属性，不代表官方人物图像，也不宣称已恢复真人视觉。 */
  var R3_SYMBOL = {
    ring: '<circle cx="24" cy="24" r="15"/><circle cx="24" cy="24" r="7"/>',
    shield: '<path d="M24 7l13 5v11c0 9-6 15-13 18-7-3-13-9-13-18V12z"/><path d="M24 15l7 3v6c0 5-3 8-7 10-4-2-7-5-7-10v-6z"/>',
    hammer: '<path d="M15 12h18v9H15z"/><path d="M24 21v19"/><path d="M20 40h8"/>',
    star: '<path d="M24 8l4.8 10.4L40 19.6l-8 7.6 2 11L24 32.9l-10 5.3 2-11-8-7.6 11.2-1.2z"/>',
    web: '<circle cx="24" cy="24" r="16"/><path d="M24 8v32M8 24h32M12.7 12.7l22.6 22.6M35.3 12.7L12.7 35.3"/><circle cx="24" cy="24" r="8"/>',
    gem: '<path d="M24 8l11 8-11 24L13 16z"/><path d="M13 16h22"/>',
    paw: '<path d="M24 26c-5 0-8 4-8 7 0 3 3 5 8 5s8-2 8-5c0-3-3-7-8-7z"/><circle cx="15" cy="19" r="3.2"/><circle cx="21" cy="14" r="3.2"/><circle cx="27" cy="14" r="3.2"/><circle cx="33" cy="19" r="3.2"/>',
    bolt: '<path d="M27 6L14 27h8l-3 15 13-21h-8z"/>',
    orb: '<circle cx="24" cy="24" r="15"/><circle cx="24" cy="24" r="5"/><path d="M24 9v6M24 33v6M9 24h6M33 24h6"/>',
    arrow: '<path d="M11 37L33 15"/><path d="M25 13h10v10"/>',
    fist: '<rect x="14" y="18" width="20" height="16" rx="5"/><path d="M19 18v-4a3 3 0 016 0v4M28 18v-3"/>',
    atomic: '<circle cx="24" cy="24" r="4"/><ellipse cx="24" cy="24" rx="16" ry="7"/><ellipse cx="24" cy="24" rx="16" ry="7" transform="rotate(60 24 24)"/><ellipse cx="24" cy="24" rx="16" ry="7" transform="rotate(120 24 24)"/>',
    daggers: '<path d="M14 34L26 12"/><path d="M34 34L22 12"/><path d="M22 32h8"/>',
    hourglass: '<path d="M15 10h18M15 38h18"/><path d="M28 10c0 7-10 9-10 14s10 7 10 14"/><path d="M20 10c0 7 10 9 10 14s-10 7-10 14"/>',
    horns: '<path d="M12 34c0-12 6-20 12-24"/><path d="M36 34c0-12-6-20-12-24"/><path d="M18 30h12"/>',
    eye: '<path d="M8 24s6-10 16-10 16 10 16 10-6 10-16 10S8 24 8 24z"/><circle cx="24" cy="24" r="5"/>'
  };
  var EMB_MAP = {
    tony: 'ring', steve: 'shield', thor: 'hammer', natasha: 'hourglass', clint: 'arrow',
    banner: 'fist', strange: 'orb', peter: 'web', wanda: 'orb', vision: 'gem',
    sam: 'star', tchalla: 'paw', starlord: 'star', gamora: 'daggers', loki: 'horns',
    thanos: 'ring', carol: 'star', scott: 'atomic', shangchi: 'ring', bucky: 'star',
    wade: 'daggers', logan: 'paw', fury: 'eye', yelena: 'hourglass'
  };
  /* 阵营八色（09R3 规范）：只作用于徽记底光，不新增业务语义 */
  var CAMP_TONE = {
    avengers: '#B3231F', asgard: '#8A5A2B', shield: '#4A443C', wakanda: '#4B3F2A',
    guardians: '#6B4E2E', mutant: '#8C3A2A', villain: '#2A2622', street: '#5A5048'
  };
  var CAMP_CODE = {
    avengers: 'AVG', asgard: 'ASG', shield: 'SHD', wakanda: 'WAK',
    guardians: 'GOTG', mutant: 'MUT', villain: 'VIL', street: 'ST'
  };
  function emblemSvg(id) {
    var key = EMB_MAP[id] || 'ring';
    return '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="1.5" ' +
      'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
      (R3_SYMBOL[key] || R3_SYMBOL.ring) + '</svg>';
  }

  /* 封面竖排片名分档：按主副标题总字数取 t3/t4/t5/t6 */
  function titleBlock(cn) {
    var s = String(cn || '').trim();
    var m = s.match(/^([^：:]+)[：:](.+)$/);
    var main = (m ? m[1] : s).trim();
    var sub = (m ? m[2] : '').trim();
    var n = (main + sub).replace(/[\s·・]/g, '').length;
    var cls = n <= 3 ? 't3' : n <= 4 ? 't4' : n <= 5 ? 't5' : 't6';
    return { main: main, sub: sub, cls: cls };
  }
  function pad3(n) {
    var s = String(n == null || n === '' ? '' : n);
    while (s.length < 3) s = '0' + s;
    return s;
  }

  /* 图片失败回落：只切换一次，不形成 onerror 循环 */
  function onImgFail(el, fallbackSel) {
    if (!el) return;
    el.onerror = null;
    el.style.display = 'none';
    var host = el.parentNode;
    if (host) {
      var fb = host.querySelector(fallbackSel);
      if (fb) fb.style.display = '';
    }
  }

  /* ── 小工具 ─────────────────────────────────────────── */
  function bar(pct) {
    return '<div class="p2-bar"><i style="width:' + Math.max(0, Math.min(100, pct)) + '%"></i></div>';
  }
  function workHref(id) { return 'movie.html?id=' + encodeURIComponent(id); }

  /* ══ 01 HERO ═════════════════════════════════════════ */
  function renderHero() {
    var box = els.stats;
    if (box) {
      box.innerHTML =
        '<div class="p2-home-stat"><b>' + totalWorks() + '</b><span>部作品</span></div>' +
        '<div class="p2-home-stat"><b>' + routes().length + '</b><span>条观影路线</span></div>' +
        '<div class="p2-home-stat"><b>' + maxPhase() + '</b><span>个叙事阶段</span></div>' +
        '<div class="p2-home-stat r9-stat-extra"><b>2</b><span>种排序</span></div>' +
        '<div class="p2-home-stat r9-stat-extra"><b>本机</b><span>进度保存</span></div>';
    }
    var n = resolveContinue();
    var card = els.next;
    if (!card) return;
    /* S4 全站完成 / S3 路线完成：无作品卡，显示真实状态与真实入口 */
    if (!n.work) {
      var done = n.state === 'S4';
      card.innerHTML =
        '<span class="p2-home-nextwork-k">你的下一部</span>' +
        '<div class="p2-home-nextcard-t">' + (done ? '已看完 ' + n.total + ' 部' : '当前路线已完成') + '</div>' +
        '<div class="p2-home-nextcard-d">' + (done
          ? '全部正式作品都已标记已看，可以从路线页重新挑一条再看。'
          : '这条路线已全部看完，全站还有作品可以继续。') + '</div>' +
        '<div class="p2-home-nextcard-acts">' +
          (n.fallbackWork ? '<a class="p2-btn p2-btn--primary" href="' + workHref(n.fallbackWork.id) + '">按上映顺序继续</a>' : '') +
          '<a class="p2-btn p2-btn--ghost" href="routes.html">看看全部路线</a>' +
        '</div>';
      return;
    }
    var routeName = n.route ? ((MCU.data.routeById(n.route) || {}).name || n.route) : '上映顺序';
    var pos = n.list.indexOf(n.work) + 1;
    var wm = pos > 0 ? (pos < 10 ? '0' : '') + pos : '—';
    /* 09R4：缩略图改用该作品真实海报；无图时回落到阶段氛围图，
       再无图回落到 r9-nfb 档案层，保持原兜底能力。 */
    var realSrc = posterSrc(n.work.id);
    var src = realSrc || phaseArtSrc(n.work.phase);
    var cover =
      '<span class="r9-nposter r3-nthumb' + (realSrc ? ' r4-real' : '') + '">' +
        (src ? '<img class="r3-nthumb-bg" src="' + esc(src) + '" alt="' + esc(n.work.cn) + '海报" loading="lazy" decoding="async"' +
          ' onerror="MCU.home._imgFail(this,\'.r9-nfb\')">' : '') +
        (realSrc ? '' : (src ? '<span class="r3-nthumb-veil" aria-hidden="true"></span>' : '')) +
        (realSrc ? '' : (src ? '<span class="r3-nthumb-no">' + (n.work.phase ? 'PHASE ' + n.work.phase : '—') + '</span>' : '')) +
        (realSrc ? '' : (src ? '<span class="r3-nthumb-t">' + esc(n.work.cn) + '</span>' : '')) +
        '<span class="r9-nfb" style="display:' + (src ? 'none' : '') + '">' +
          '<span class="r9-fb-badge">档案</span>' +
          '<span class="r9-fb-type">' + esc(TYPE_LABEL[n.work.type] || n.work.type) + '</span>' +
          '<span class="r9-fb-wm">' + esc(wm) + '</span>' +
          '<span class="r9-fb-year">' + esc(year(n.work) || '—') + '</span>' +
        '</span>' +
      '</span>';
    card.innerHTML =
      '<span class="p2-home-nextwork-k">你的下一部</span>' +
      '<div class="r9-next-in">' + cover +
      '<div class="r9-next-tx">' +
        '<div class="p2-home-nextcard-t">' + esc(n.work.cn) + '</div>' +
        '<div class="p2-home-nextcard-d">按「' + esc(routeName) + '」路线，这是你还没看的第一部。</div>' +
        '<div class="p2-home-nextcard-loc">' + esc(routeName) + '路线 第 ' + pos + ' / ' + n.list.length + ' 部</div>' +
        bar(n.pct) +
        '<div class="p2-home-nextcard-m">这条路线已看 ' + seenCount(n.list) + ' / ' + n.list.length + ' 部</div>' +
        '<div class="p2-home-nextcard-acts">' +
          '<a class="p2-btn p2-btn--primary" href="' + workHref(n.work.id) + '">' +
            (n.state === 'S5' ? '开始第一部' : '查看这部作品') + '</a>' +
        '</div>' +
      '</div></div>';
  }

  /* ══ 02 继续旅程 ════════════════════════════════════ */
  function achievements() {
    var p = MCU.progress;
    var count = p.count();
    var total = p.total();
    var phaseSeen = 0;
    for (var i = 1; i <= 6; i++) {
      var list = content().filter(function (c) { return c.phase === i; });
      if (list.some(function (c) { return p.isSeen(c.id); })) phaseSeen++;
    }
    var rules = [
      { t: '启程', d: '标记第一部已看作品', on: count >= 1 },
      { t: '初窥门径', d: '累计观看 5 部 MCU 作品', on: count >= 5 },
      { t: '渐入佳境', d: '累计观看 10 部 MCU 作品', on: count >= 10 },
      { t: '六阶通览', d: '每个叙事阶段都看过至少一部', on: phaseSeen >= 6 },
      { t: '完整宇宙', d: '看完全部 MCU 作品', on: count >= total }
    ];
    var got = rules.filter(function (r) { return r.on; }).length;
    var html = '<div class="p2-home-ach">';
    rules.forEach(function (r) {
      html += '<div class="p2-home-ach-item' + (r.on ? ' is-on' : '') + '">' +
        '<span class="p2-home-ach-dot"></span><span>' + esc(r.t) + ' · ' + esc(r.d) + '</span></div>';
    });
    html += '</div>';
    return { html: html, got: got, total: rules.length };
  }

  function recentSeen() {
    var st = MCU.progress.getState() || {};
    var watched = st.watched || {};
    var ids = Object.keys(watched).sort(function (a, b) { return watched[b] - watched[a]; });
    var out = [];
    for (var i = 0; i < ids.length && out.length < 3; i++) {
      var m = MCU.data.get(ids[i]);
      if (m) out.push(m);
    }
    return out;
  }

  /* 09R2：里程碑只读展示（阈值 [5,10,20] 沿用 app.js 真实口径）；
   * 不调用会写 milestones_shown 的 checkMilestone()，不产生任何存储写入。 */
  var MILESTONES = [
    { n: 5,  title: '你的 MCU 旅程已经开始了', desc: '累计观看 5 部 MCU 作品' },
    { n: 10, title: '你已经走过 MCU 的一段旅程', desc: '累计观看 10 部 MCU 作品' },
    { n: 20, title: '你的 MCU 旅程已经走得很远了', desc: '累计观看 20 部 MCU 作品' }
  ];
  function milestoneView(count) {
    var got = MILESTONES.filter(function (m) { return count >= m.n; }).length;
    var next = null;
    for (var i = 0; i < MILESTONES.length; i++) {
      if (count < MILESTONES[i].n) { next = MILESTONES[i]; break; }
    }
    return {
      got: got,
      next: next,
      pct: next ? Math.min(100, Math.round(count / next.n * 100)) : 100,
      text: next ? ('里程碑 ' + got + ' / 3 · 下一个：' + next.title + ' · ' + next.desc) : '里程碑 3 / 3 · 已全部达成',
      html: '<div class="p2-home-mile-h"><b>里程碑 ' + got + ' / 3</b><span>' +
        (next ? ('下一个：' + next.title + ' · ' + next.desc) : '已全部达成') + '</span></div>' +
        bar(next ? pctOf(count, next.n) : 100)
    };
  }
  function pctOf(a, b) { return b ? Math.max(0, Math.min(100, Math.round(a / b * 100))) : 0; }

  function renderJourney() {
    var box = els.journey;
    if (!box) return;
    var p = MCU.progress;
    var count = p.count();
    var total = p.total();
    var navSeen = byId('p2h-nav-seen');
    if (navSeen) navSeen.textContent = count;
    var navTotal = byId('p2h-nav-total');
    if (navTotal) navTotal.textContent = total;
    var pct = total ? Math.round(count / total * 1000) / 10 : 0;
    var types = ['movie', 'series', 'special', 'short'];
    var split = '';
    types.forEach(function (t) {
      var all = content().filter(function (c) { return c.type === t; });
      var s = all.filter(function (c) { return p.isSeen(c.id); }).length;
      var q = all.length ? Math.round(s / all.length * 100) : 0;
      split += '<div class="p2-home-split-row"><span>' + esc(TYPE_LABEL[t] || t) + '</span>' +
        '<span class="p2-bar p2-bar--slim"><i style="width:' + q + '%"></i></span>' +
        '<b>' + s + ' / ' + all.length + '</b></div>';
    });

    var recent = recentSeen();
    var recentHtml = recent.length
      ? recent.map(function (m) {
          return '<a class="p2-home-recent-item" href="' + workHref(m.id) + '">' + esc(m.cn) + '</a>';
        }).join('')
      : '<span class="p2-home-nextcard-d">还没有标记记录</span>';

    var mile = milestoneView(count);
    var n = resolveContinue();

    var left = '';
    if (count === 0) {
      left =
        '<div class="p2-home-guide">' +
          '<div class="p2-home-guide-step"><span class="p2-home-guide-no">01</span>' +
            '<span><b>选一条路线</b><span>新手入坑、上映顺序、MCU 时间线，三条主线任选一条。</span></span></div>' +
          '<div class="p2-home-guide-step"><span class="p2-home-guide-no">02</span>' +
            '<span><b>从路线第一部开始</b><span>顺序已经排好，跟着走就行。</span></span></div>' +
          '<div class="p2-home-guide-step"><span class="p2-home-guide-no">03</span>' +
            '<span><b>进度自动记住</b><span>记录在本机浏览器，不需要账号。</span></span></div>' +
        '</div>' +
        '<div class="p2-home-nextwork-acts">' +
          '<a class="p2-btn p2-btn--primary" href="routes.html">从第一部开始</a>' +
          '<a class="p2-btn p2-btn--ghost" href="#library-grid">先逛作品库</a>' +
        '</div>';
    } else {
      /* 09R3：继续观看缩略图用原创阶段氛围图；路线名取自 resolveContinue 的真实 route，
         不再写死「新手入坑」（09R2 统一状态机要求按当前真实路线显示）。 */
      var jrName = n.route ? ((MCU.data.routeById(n.route) || {}).name || n.route) : '上映顺序';
      var jArt = phaseArtSrc(n.work.phase);
      left = n.work
        ? '<div class="p2-home-nextwork">' +
            '<div class="p2-home-nextwork-top">' +
              '<span class="p2-home-cover r3-thumb">' +
                (jArt ? '<img class="r3-thumb-bg" src="' + esc(jArt) + '" alt="" loading="lazy" decoding="async"' +
                  ' onerror="MCU.home._imgFail(this,\'.r3-thumb-veil\')">' : '') +
                '<span class="r3-thumb-veil" aria-hidden="true"></span>' +
                '<span class="r3-thumb-ph">' + (n.work.phase ? 'P' + n.work.phase : '—') + '</span>' +
                '<span class="r3-thumb-t">' + esc(n.work.cn) + '</span>' +
              '</span>' +
              '<span class="p2-home-nextwork-tx">' +
                '<span class="p2-home-nextwork-k">继续观看</span>' +
                '<div class="p2-home-nextwork-name">' + esc(n.work.cn) + '</div>' +
                '<div class="p2-home-nextwork-m">' + esc(jrName) + ' · 第 ' + (n.index + 1) + ' / ' + n.list.length + ' 部 · ' + esc(year(n.work)) + '</div>' +
              '</span>' +
            '</div>' +
            bar(pct) +
            '<div class="p2-home-nextwork-m">已看 ' + count + ' / ' + total + ' 部 · 还剩 ' + (total - count) + ' 部</div>' +
            '<div class="p2-home-nextwork-acts">' +
              '<a class="p2-btn p2-btn--primary" href="' + workHref(n.work.id) + '">查看这部作品</a>' +
              '<button class="p2-btn p2-btn--ghost" type="button" data-h2-seen="' + esc(n.work.id) + '">标记为已看</button>' +
            '</div>' +
            (n.next ? '<div class="p2-home-nextsub">再下一部：<a href="' + workHref(n.next.id) + '">' + esc(n.next.cn) +
              '</a> · 第 ' + (n.index + 2) + ' / ' + n.list.length + ' 部</div>' : '') +
          '</div>'
        : '<div class="p2-home-nextwork-tx"><div class="p2-home-nextwork-name">全部路线已看完</div>' +
          '<div class="p2-home-nextwork-m">共 ' + total + ' 部已看</div>' +
          '<div class="p2-home-nextwork-acts"><a class="p2-btn p2-btn--primary" href="routes.html">换一条路线</a></div></div>';
    }

    box.innerHTML =
      '<div class="p2-home-panel">' +
        '<div class="p2-home-panel-h"><b>我的 MCU 进度</b><span>' + count + ' / ' + total + ' 部</span></div>' +
        '<div class="p2-home-pronum">' + count + '<small> / ' + total + ' 部（' + pct + '%）</small></div>' +
        bar(pct) +
        '<div class="p2-home-split">' + split + '</div>' +
        '<div class="p2-home-panel-h" style="margin-top:var(--p2-s5)"><b>最近标记</b><span>最近 3 部</span></div>' +
        '<div class="p2-home-recent">' + recentHtml + '</div>' +
        '<div class="p2-home-panel-h" style="margin-top:var(--p2-s5)"><b>里程碑</b><span>' + mile.got + ' / 3</span></div>' +
        mile.html +
        '<div class="p2-home-clear">' +
          '<button class="p2-btn p2-btn--ghost p2-btn--sm" type="button" data-h2-clear-open>清空本机记录</button>' +
          '<span class="p2-home-clear-note">将重置本机保存的同一条进度记录（已看 / 关注 / 收藏 / 保存的路线 / 里程碑提示）。</span>' +
        '</div>' +
      '</div>' +
      '<div class="p2-home-panel">' +
        '<div class="p2-home-panel-h"><b>继续观看</b><span>按路线顺序往下排</span></div>' +
        left +
      '</div>';
  }

  /* ══ 03 观影路线 ════════════════════════════════════ */
  function renderRoutes() {
    var cards = els.routeCards;
    if (cards) {
      cards.innerHTML = RAIL_ROUTES.map(function (id, i) {
        var r = MCU.data.routeById(id);
        if (!r) return '';
        var list = routeList(id);
        var s = seenCount(list);
        var pct = list.length ? Math.round(s / list.length * 100) : 0;
        return '<button class="p2-home-route r9-route" type="button" data-h2-route="' + esc(id) + '" aria-pressed="' +
          (id === state.route) + '">' +
          '<span class="p2-home-route-no">ROUTE 0' + (i + 1) + '</span>' +
          '<h3>' + esc(r.name) + '</h3>' +
          '<p>' + esc(r.tagline || '') + '</p>' +
          '<dl>' +
            '<div><dt>适合</dt><dd>' + esc(r.forWho || '—') + '</dd></div>' +
            '<div><dt>作品数</dt><dd>' + list.length + ' 部</dd></div>' +
            '<div><dt>已看</dt><dd>' + s + ' 部 · ' + pct + '%</dd></div>' +
          '</dl>' +
          '<div class="p2-home-route-prog"><span>路线进度</span><b>' + pct + '%</b></div>' +
          bar(pct) +
        '</button>';
      }).join('');
    }

    var rail = els.rail;
    if (!rail) return;
    var r = MCU.data.routeById(state.route);
    var list = routeList(state.route);
    var head = list.slice(0, RAIL_CAP);
    var s = seenCount(list);
    var cap = els.railCaption;
    if (cap) cap.textContent = r.name + ' · ' + list.length + ' 部 · 已看 ' + s + ' 部';
    var more = els.railMore;
    if (more) {
      more.href = 'route-detail.html?id=' + encodeURIComponent(state.route);
      more.textContent = '查看「' + r.name + '」完整路线 →';
    }
    rail.innerHTML = head.length
      ? head.map(function (m, i) {
          var on = MCU.progress.isSeen(m.id);
          return '<div class="p2-home-node' + (on ? ' is-seen' : '') + '">' +
            '<span class="p2-home-node-no">' + (i + 1 < 10 ? '0' : '') + (i + 1) + '</span>' +
            '<a class="p2-home-node-tx" href="' + workHref(m.id) + '">' +
              '<span class="p2-home-node-yr">' + esc(year(m) || '—') + '</span>' +
              '<span class="p2-home-node-name">' + esc(m.cn) + '</span>' +
              '<span class="p2-home-node-m">' + esc(TYPE_LABEL[m.type] || m.type) + '</span>' +
            '</a>' +
            '<button class="p2-home-node-seen' + (on ? ' is-on' : '') + '" type="button" data-h2-seen="' + esc(m.id) + '"' +
              ' aria-label="标记《' + esc(m.cn) + '》已看" aria-pressed="' + on + '">' + (on ? '✓' : '') + '</button>' +
          '</div>';
        }).join('')
      : '<div class="p2-empty">这条路线暂无内容</div>';
    updateRailButtons();
  }

  function updateRailButtons() {
    var rail = els.rail, prev = els.railPrev, next = els.railNext;
    if (!rail || !prev || !next) return;
    var max = rail.scrollWidth - rail.clientWidth;
    prev.disabled = rail.scrollLeft <= 1;
    next.disabled = rail.scrollLeft >= max - 1;
  }

  /* ══ 04 复联5专题 ════════════════════════════════════ */
  function renderTopic() {
    var box = els.topic;
    if (!box) return;
    var sp = special();
    /* 09R2：专题焦点与上映状态解耦——统一经 MCU.data.get(focusWorkId) 解析，
       不再从 MCU_UPCOMING 查找；作品已上映也要正常显示专题模块。 */
    var u = (sp && sp.focusWorkId) ? MCU.data.get(sp.focusWorkId) : null;
    if (!sp || !u) { box.innerHTML = ''; return; }
    var dp = dateParts(u);
    var core = (sp.core && sp.core.items) ? sp.core.items.length : 0;
    var full = (sp.full && sp.full.items) ? sp.full.items.length : 0;
    box.innerHTML =
      /* 09R3：专题独立电影视觉——原创暗红斜光束横幅（失败时回落 CSS 深色底），lazy 加载。
         类名同时挂 r9-topic-bg/-veil：09 的「内容层提层」规则据此把图与遮罩排除，
         否则它们会被强制改成 position:relative，横幅无法铺满。 */
      '<img class="r9-topic-bg r3-topic-bg" src="assets/original-topic/topic-banner-09r3.webp" width="2346" height="1005" ' +
        'alt="" loading="lazy" decoding="async" onerror="this.style.display=\'none\';">' +
      '<div class="r9-topic-veil r3-topic-veil" aria-hidden="true"></div>' +
      '<div class="r3-topic-in">' +
        '<div>' +
          '<span class="r3-topic-tag"><i></i>复联5专题</span>' +
          '<h2 class="r3-topic-h2">' + esc(sp.title) + '</h2>' +
          '<div class="r3-topic-notes">' +
            '<p class="is-lead">' + esc(sp.tagline || '') + '</p>' +
            '<p>最短 ' + core + ' 部看完主线，完整 ' + full + ' 部补齐前因后果</p>' +
          '</div>' +
          '<div class="r3-topic-acts">' +
            '<a class="p2-btn p2-btn--primary" href="special.html?id=' + encodeURIComponent(sp.id) + '">进入专题</a>' +
          '</div>' +
        '</div>' +
        '<div class="r3-topic-date">' +
          '<b>' + esc(dp.md || '待定') + '</b>' +
          '<span class="r3-td-y">' + esc(dp.y || '') + '</span>' +
          '<span class="r3-td-phase">' + (u.phase ? '第 ' + u.phase + ' 阶段' : '阶段待定') +
            ' · 上映序 ' + esc(u.ro != null ? pad3(u.ro) : '—') + '</span>' +
          '<div class="r3-td-cn">' + esc(u.cn) + '</div>' +
          '<div class="r3-td-en">' + esc(String(u.en || '')) + '</div>' +
          '<div class="r3-td-left">' + esc(leftText(u)) + '</div>' +
        '</div>' +
      '</div>';
  }

  /* ══ 05 时间线 + 未来档期 ════════════════════════════ */
  function renderTimeline() {
    var rail = els.tlRail;
    if (rail) {
      var html = '';
      for (var p = 1; p <= 6; p++) {
        var list = content().filter(function (c) { return c.phase === p; });
        if (!list.length) continue;
        var years = list.map(function (c) { return +year(c); }).filter(Boolean).sort(function (a, b) { return a - b; });
        var min = years[0], max = years[years.length - 1];
        /* P0-03：四层独立结构（年份 → Phase → 轴点 → 阶段卡），互不并排
           09：阶段卡顶部插入视觉带（无阶段图时用阶段色 CSS 方案，不请求图片） */
        /* 09R3：阶段带改用原创阶段氛围图（A 类原创新素材），无图时回落阶段色
           09R4：阶段带改为该阶段代表作的真实海报拼贴（胶片条），每阶段有专属辨识度 */
        var psrc = phaseArtSrc(p);
        /* 代表作：阶段内 importance=core 优先，按上映序取前 3 部；不足 3 部取全部 */
        var repList = list.filter(function (c) { return c.importance === 'core'; })
                         .sort(function (a, b) { return (a.ro || 0) - (b.ro || 0); });
        if (repList.length < 3) {
          repList = repList.concat(list.filter(function (c) { return repList.indexOf(c) < 0; })
            .sort(function (a, b) { return (a.ro || 0) - (b.ro || 0); }));
        }
        var reps = repList.slice(0, 3);
        var repSrcs = reps.map(function (c) { return posterSrc(c.id); }).filter(Boolean);
        /* 阶段带用 accent 红按阶段递弱，形成阶段差异（不新增色相令牌） */
        var phaseAlpha = [0, .55, .46, .38, .30, .22, .16];
        html += '<button class="p2-tl-node" type="button" data-h2-phase="' + p + '" aria-pressed="' +
          (p === state.tlPhase) + '">' +
          '<span class="p2-tl-year">' + min + (max !== min ? '–' + String(max).slice(2) : '') + '</span>' +
          '<span class="p2-tl-phase">PHASE ' + p + '</span>' +
          '<span class="p2-tl-dot" aria-hidden="true"></span>' +
          '<span class="p2-tl-card">' +
            '<span class="r9-tlcell' + (psrc ? ' r3-has-img' : '') + (repSrcs.length ? ' r4-has-real' : '') + '" style="--r9-phase: rgba(179, 35, 31, ' + phaseAlpha[p] + ')"' +
              (psrc ? ' data-has-img="1"' : '') + '>' +
              (psrc ? '<img class="r3-tl-img r3-tl-bgimg" src="' + esc(psrc) + '" width="1200" height="1800" alt="" loading="lazy" decoding="async" onerror="this.style.display=\'none\';">' : '') +
              (repSrcs.length ? '<span class="r4-tl-strip">' + repSrcs.map(function (u, i) {
                  return '<img class="r3-tl-real" src="' + esc(u) + '" width="500" height="750" alt="' + esc(reps.filter(function (c) { return posterSrc(c.id) === u; })[0].cn) + '海报" loading="lazy" decoding="async" onerror="this.style.display=\'none\';">';
                }).join('') + '</span>' : '') +
              '<span class="r9-tl-no" style="display:' + (repSrcs.length ? 'none' : (psrc ? 'none' : '')) + '">P' + p + '</span>' +
              '<span class="r9-tl-cnt">' + list.length + ' 部</span>' +
            '</span>' +
            '<b>第' + ['一','二','三','四','五','六'][p - 1] + '阶段</b>' +
            '<small>' + list.length + ' 部作品</small>' +
          '</span>' +
        '</button>';
      }
      rail.innerHTML = html;
    }

    var panel = els.tlPanel;
    if (panel) {
      var ordered = state.tlOrder === 'release' ? MCU.data.byRelease : MCU.data.byChrono;
      var list = ordered.filter(function (c) { return c.phase === state.tlPhase; });
      var years = list.map(function (c) { return +year(c); }).filter(Boolean).sort(function (a, b) { return a - b; });
      var label = state.tlOrder === 'release' ? '按上映顺序' : '按故事序位';
      panel.innerHTML =
        '<div class="p2-home-tl-panel-h"><b>Phase ' + state.tlPhase + '</b><span>' +
          list.length + ' 部 · ' + (years[0] || '—') + '–' + (years[years.length - 1] || '—') + ' · ' + label + '</span></div>' +
        '<div class="p2-home-tl-list">' +
          (list.length ? list.map(function (m, i) {
            var on = MCU.progress.isSeen(m.id);
            var tag = state.tlOrder === 'release' ? year(m) : (m.coLabel || '序位待定');
            return '<a class="p2-home-tl-item" href="' + workHref(m.id) + '">' +
              '<i>' + (i + 1 < 10 ? '0' : '') + (i + 1) + '</i>' +
              '<span>' + esc(m.cn) + (on ? ' · 已看' : '') + '</span>' +
              '<span>' + esc(tag) + '</span></a>';
          }).join('') : '<div class="p2-empty">这个阶段暂无作品</div>') +
        '</div>';
    }

    var orderBtns = els.orderBtns;
    if (orderBtns) {
      Array.prototype.forEach.call(orderBtns.querySelectorAll('[data-h2-order]'), function (b) {
        b.setAttribute('aria-pressed', String(b.getAttribute('data-h2-order') === state.tlOrder));
      });
    }

    var up = els.upcoming;
    if (up) {
      up.innerHTML = upcoming().map(function (u) {
        var dp = dateParts(u);
        var on = MCU.progress.isWanted(u.id);
        return '<div class="p2-home-up-card">' +
          '<div class="p2-home-up-date"><b>' + esc(dp.md || '待定') + '</b><span>' + esc(dp.y || '') + '</span></div>' +
          '<div class="p2-home-up-t">' + esc(u.title || u.cn || '') + '</div>' +
          '<div class="p2-home-up-en">' + esc(u.en || '') + ' · ' + (u.phase ? 'Phase ' + u.phase : '阶段待定') + '</div>' +
          '<p class="p2-home-up-note">' + esc(u.note || '') + '</p>' +
          '<div class="p2-home-up-foot">' +
            '<span class="p2-home-up-left' + (dayLeft(u.date) === 0 ? ' is-today' : '') + '">' + esc(leftText(u)) + '</span>' +
            '<button class="p2-btn p2-btn--ghost p2-btn--sm" type="button" data-h2-want="' + esc(u.id) + '" aria-pressed="' + on + '">' +
              (on ? '已关注' : '关注') + '</button>' +
          '</div>' +
        '</div>';
      }).join('');
    }
  }

  /* ══ 06 作品库 ══════════════════════════════════════ */
  function libList(phase, type) {
    return MCU.data.byRelease.filter(function (c) {
      if (phase !== null && c.phase !== phase) return false;
      if (type !== 'all' && c.type !== type) return false;
      return true;
    });
  }
  function renderLibrary() {
    var pills = els.phasePills;
    if (pills) {
      var h = '<button class="p2-home-pill" type="button" data-h2-phase-filter="all" aria-pressed="' +
        (state.libPhase === null) + '">全部阶段</button>';
      for (var p = 1; p <= maxPhase(); p++) {
        h += '<button class="p2-home-pill" type="button" data-h2-phase-filter="' + p + '" aria-pressed="' +
          (state.libPhase === p) + '">Phase ' + p + '</button>';
      }
      pills.innerHTML = h;
    }
    var tpills = els.typePills;
    if (tpills) {
      var keys = ['all', 'movie', 'series', 'special', 'short'];
      var labels = { all: '全部类型', movie: '电影', series: '剧集', special: '特别呈现', short: '短片' };
      tpills.innerHTML = keys.map(function (k) {
        return '<button class="p2-home-pill" type="button" data-h2-type-filter="' + k + '" aria-pressed="' +
          (state.libType === k) + '">' + esc(labels[k]) + '</button>';
      }).join('');
    }

    var all = libList(state.libPhase, state.libType);
    var slice = all.slice(0, state.libLimit);
    var grid = els.libGrid;
    if (grid) {
      grid.innerHTML = slice.length
        ? slice.map(function (m, i) {
            var on = MCU.progress.isSeen(m.id);
            var imp = MCU.data.impLabel[m.importance] || '';
            var tb = titleBlock(m.cn);
            var ro = (m.ro != null) ? pad3(m.ro) : '';
            var type = esc(TYPE_LABEL[m.type] || m.type);
            /* 09R4：作品库恢复真实海报为主体 —— 真实 TMDB 官方海报按作品一一对应，
               无图时才回落到阶段氛围图；不再以竖排片名 + 抽象背景充当封面。
               保留：PHASE 角标 / 类型 / 上映序 / 年份 / 已看角标 / 卡下文字。 */
            var real = posterSrc(m.id);
            var art = real || phaseArtSrc(m.phase);
            var isReal = !!real;
            var cover =
              '<span class="r9-poster r3-cover' + (isReal ? ' r4-real' : '') + '" data-type="' + esc(m.type) + '" data-phase="' + esc(m.phase || '') + '">' +
                (art ? '<img class="r3-cover-bg" src="' + esc(art) + '" width="500" height="750" alt="' + esc(m.cn) + '海报"' +
                  ' loading="lazy" decoding="async" onerror="MCU.home._imgFail(this,\'.r9-nofb\')">' : '') +
                '<span class="r3-cover-veil" aria-hidden="true"></span>' +
                '<span class="r9-nofb" style="display:' + (art ? 'none' : '') + '"></span>' +
                '<span class="r3-cover-ph">' + (m.phase ? 'PHASE ' + m.phase : '—') + '</span>' +
                (isReal ? '' :
                  '<span class="r3-cover-titlewrap">' +
                    '<span class="r3-cover-tcol">' +
                      '<span class="r3-cover-title ' + tb.cls + '">' + esc(tb.main) + '</span>' +
                      (tb.sub ? '<span class="r3-cover-title is-sub">' + esc(tb.sub) + '</span>' : '') +
                    '</span>' +
                    (m.en ? '<span class="r3-cover-en">' + esc(m.en) + '</span>' : '') +
                  '</span>') +
                '<span class="r3-cover-foot"><em>' + type + '</em>' +
                  (ro ? '<span class="r3-cover-ro">NO.' + ro + '</span>' : '') +
                  '<b>' + esc(year(m) || '—') + '</b></span>' +
                (on ? '<span class="r9-seen">已看</span>' : '') +
              '</span>';
            return '<a class="p2-home-work" href="' + workHref(m.id) + '">' +
              cover +
              '<span class="p2-home-work-tx"><b>' + esc(m.cn) + '</b><em>' + esc(m.en || '') + '</em>' +
                '<span>第 ' + (m.phase || '—') + ' 阶段' + (ro ? '・上映序 ' + ro : '') + (imp ? '・' + esc(imp) : '') + '</span></span>' +
            '</a>';
          }).join('')
        : '<div class="p2-empty">' +
            '<span>当前筛选没有匹配作品，换个阶段或类型试试。</span>' +
            '<button class="p2-btn p2-btn--ghost p2-btn--sm" type="button" data-h2-lib-reset>重置筛选</button>' +
          '</div>';
    }
    var more = els.libMore;
    if (more) {
      if (all.length > state.libLimit) {
        more.hidden = false;
        more.textContent = '展开更多（还有 ' + (all.length - state.libLimit) + ' 部）';
      } else {
        more.hidden = true;
      }
    }
    var count = els.libCount;
    if (count) {
      count.textContent = '显示 ' + slice.length + ' / ' + totalWorks() + ' 部'
        + (all.length !== totalWorks() ? '（当前筛选命中 ' + all.length + ' 部）' : '');
    }
    updateSheetChips();
  }

  /* ══ 07 英雄 ════════════════════════════════════════ */
  function splitName(cn) {
    var s = String(cn || '');
    var i = s.indexOf('/');
    if (i < 0) return { name: s.trim(), alias: '' };
    return { name: s.slice(0, i).trim(), alias: s.slice(i + 1).trim() };
  }
  function heroRelations(c) {
    var films = MCU.data.filmsOfChar(c.id) || [];
    var ids = {};
    films.forEach(function (f) { ids[f.id] = 1; });
    var rels = [];
    films.forEach(function (f) {
      (MCU.data.relationsOf(f.id) || []).forEach(function (r) {
        if (r.type !== 'character') return;
        if (!ids[r.other]) return;
        var key = [f.id, r.other].sort().join('|');
        if (rels.some(function (x) { return x.key === key; })) return;
        rels.push({ key: key, a: f.cn, b: (MCU.data.get(r.other) || {}).cn || r.other });
      });
    });
    return { films: films, rels: rels };
  }
  function renderHeroes() {
    var grid = els.heroes;
    if (grid) {
      var allChars = chars();
      grid.innerHTML = HERO_PICKS.map(function (id) {
        var c = allChars.filter(function (x) { return x.id === id; })[0];
        if (!c) return '';
        var n = splitName(c.cn);
        var idx = allChars.indexOf(c) + 1;
        /* P1-06：阵营色条用 accent 红按阵营取透明度，不新增色相令牌 */
        var campAlpha = { avengers: 1, asgard: .72, shield: .56, wakanda: .42, guardians: .30, mutant: .22, villain: .16 };
        var alpha = campAlpha[c.camp] == null ? .10 : campAlpha[c.camp];
        var src = IMG_ALLOW.avatar ? (avatarSrc(c.id)) : '';
        /* 09R4：恢复角色视觉（真实角色形象图，assets/avatars/<角色id>.jpg，一一对应）；
           无图时保留 09R3 的原创几何徽记作为降级，不出现空白。 */
        var tone = CAMP_TONE[c.camp] || '#4A443C';
        return '<button class="p2-hero-card" type="button" data-h2-hero="' + esc(c.id) + '" aria-pressed="' +
          (state.hero === c.id) + '">' +
          '<span class="p2-hero-stripe" style="opacity:' + alpha + '"></span>' +
          '<span class="r9-ava r3-ava' + (src ? ' r4-real' : '') + '" style="--r3-camp:' + tone + '">' +
            '<span class="r3-ava-camp" aria-hidden="true"></span>' +
            '<span class="r3-emblem" aria-hidden="true">' + emblemSvg(c.id) + '</span>' +
            (src ? '<img class="r4-ava-img" src="' + esc(src) + '" alt="' + esc(n.name) + '" loading="lazy" decoding="async" onerror="MCU.home._imgFail(this,\'.r9-avamono\')">' : '') +
            '<span class="r9-avamono r3-mono-tag">' + esc(n.name.charAt(0) || '?') + '</span>' +
            '<span class="r3-camp-code" aria-hidden="true">' + esc(CAMP_CODE[c.camp] || 'MCU') + '</span>' +
          '</span>' +
          '<span class="p2-hero-name">' + esc(n.name) + '</span>' +
          '<span class="p2-hero-meta">' + (n.alias ? esc(n.alias) + ' · ' : '') +
            esc(CAMP_LABEL[c.camp] || c.camp) + '</span>' +
          '<span class="p2-hero-no">NO.' + (idx < 10 ? '0' : '') + idx + '</span>' +
        '</button>';
      }).join('');
    }
    var chips = els.heroChips;
    if (chips) {
      var all = chars().slice().sort(function (a, b) {
        var fa = MCU.data.get(a.first), fb = MCU.data.get(b.first);
        return (+year(fa || {})) - (+year(fb || {}));
      });
      chips.innerHTML = all.map(function (c) {
        var n = splitName(c.cn);
        return '<button class="p2-home-chip" type="button" data-h2-hero="' + esc(c.id) + '" aria-pressed="' +
          (state.hero === c.id) + '">' + esc(n.name) + '</button>';
      }).join('');
    }
    renderHeroDetail();
  }
  function renderHeroDetail() {
    var box = els.heroDetail;
    if (!box) return;
    if (!state.hero) { box.innerHTML = ''; box.hidden = true; return; }
    box.hidden = false;
    var c = chars().filter(function (x) { return x.id === state.hero; })[0];
    if (!c) { box.innerHTML = ''; return; }
    var n = splitName(c.cn);
    var first = MCU.data.get(c.first);
    var info = heroRelations(c);
    var relTypes = global.MCU_REL_TYPES || {};
    /* 09：展开面板大头像 + 关联作品条（无图时 monogram / 阶段色兜底） */
    /* 09R3：展开面板同用原创几何徽记，尺寸放大；不引入人物肖像 */
    var asrc = avatarSrc(c.id);
    var tone = CAMP_TONE[c.camp] || '#4A443C';
    var head =
      '<div class="p2-home-herodetail-h">' +
        '<span class="r9-ava r9-ava-lg r3-ava" style="--r3-camp:' + tone + '">' +
          '<span class="r3-ava-camp" aria-hidden="true"></span>' +
          '<span class="r3-emblem" aria-hidden="true">' + emblemSvg(c.id) + '</span>' +
          (asrc ? '<img src="' + esc(asrc) + '" alt="" loading="lazy" onerror="MCU.home._imgFail(this,\'.r9-avamono\')">' : '') +
          '<span class="r9-avamono r3-mono-tag">' + esc(n.name.charAt(0) || '?') + '</span>' +
        '</span>' +
        '<span class="p2-home-herodetail-tx"><b>' + esc(n.name) + '</b>' +
          (n.alias ? '<span>又称 ' + esc(n.alias) + '</span>' : '') +
          '<span>' + esc(c.en || '') + '</span>' +
          '<span>' + esc(CAMP_LABEL[c.camp] || c.camp) + '</span></span>' +
      '</div>';
    box.innerHTML = head +
      '<p class="p2-home-herodetail-note">' + esc(c.note || '') + '</p>' +
      '<div class="p2-home-herodetail-rel">' +
        '<h4>首次登场作品</h4>' +
        '<div class="p2-home-rel-list">' +
          (first ? '<a class="p2-home-rel-item" href="' + workHref(first.id) + '">《' + esc(first.cn) + '》· ' + esc(year(first)) + '</a>'
                 : '<span class="p2-home-rel-item">登场作品待补</span>') +
        '</div>' +
      '</div>' +
      '<div class="p2-home-herodetail-rel">' +
        '<h4>关联作品（本站数据中出场 ' + info.films.length + ' 部）</h4>' +
        '<div class="p2-home-rel-list">' +
          (info.films.length
            ? info.films.map(function (f) {
                return '<a class="p2-home-rel-item" href="' + workHref(f.id) + '">《' + esc(f.cn) + '》</a>';
              }).join('')
            : '<span class="p2-home-rel-item">暂无关联作品记录</span>') +
        '</div>' +
      '</div>' +
      (info.rels.length
        ? '<div class="p2-home-herodetail-rel"><h4>作品间的角色关联</h4><div class="p2-home-rel-list">' +
            info.rels.map(function (r) {
              return '<span class="p2-home-rel-item">《' + esc(r.a) + '》—《' + esc(r.b) + '》· ' +
                esc((relTypes.character || {}).label || '角色关联') + '</span>';
            }).join('') + '</div></div>'
        : '') +
      '<p class="p2-home-herodetail-note">以上为该角色在本站的资料与关联作品。</p>';
  }

  /* ══ 08 最新资讯 ══════════════════════════════════════ */
  function renderNews() {
    var box = els.news;
    if (!box) return;
    var sorted = MCU.v2.sortNews(news());
    var all = sorted.length;
    var ok = sorted.filter(isPublishable);
    var list = ok.slice(0, 6);
    box.setAttribute('data-news-total', String(all));
    box.setAttribute('data-news-shown', String(list.length));
    box.setAttribute('data-news-filtered', String(all - ok.length));
    var labels = { movie: '电影', series: '剧集', industry: '行业', special: '专题', announce: '公告' };
    box.innerHTML = list.length
      ? list.map(function (n) {
          return '<a class="p2-home-news-card" href="news-detail.html?id=' + encodeURIComponent(n.id) + '">' +
            '<span class="p2-home-news-top">' +
              '<span class="p2-badge p2-badge--accent">' + esc(labels[n.category] || '动态') + '</span>' +
              '<span>' + esc(n.publish_time || '') + '</span>' +
            '</span>' +
            '<span class="p2-home-news-t">' + esc(n.title || '') + '</span>' +
            '<span class="p2-home-news-s">' + esc(n.summary || '') + '</span>' +
            '<span class="p2-home-news-foot">查看详情 →</span>' +
          '</a>';
        }).join('')
      : '<div class="p2-empty">暂时没有可展示的资讯</div>';
  }

  /* ══ 09 多端入口 ════════════════════════════════════ */
  function renderPlatform() {
    var box = els.platform;
    if (!box) return;
    box.innerHTML =
      '<div class="p2-home-quick">' +
        '<a class="p2-home-quick-item" href="next.html"><b>下一部看什么</b><span>告诉我你看到哪了</span>' +
          '<span class="r9-qart" aria-hidden="true"><span class="r9-qglyph">NEXT</span></span></a>' +
        '<a class="p2-home-quick-item" href="map.html"><b>宇宙关系地图</b><span>看清作品之间的关联</span>' +
          '<span class="r9-qart" aria-hidden="true"><span class="r9-qglyph">MAP</span></span></a>' +
        '<a class="p2-home-quick-item" href="community.html"><b>漫威讨论区</b><span>观后感 · 阵容猜想 · 时间线考据</span>' +
          '<span class="r9-qart" aria-hidden="true"><span class="r9-qglyph">TALK</span></span></a>' +
      '</div>' +
      '<div class="p2-home-forum">' +
        '<div class="p2-home-panel-h"><b>讨论区最新话题</b><span id="p2h-forum-count"></span></div>' +
        '<div class="p2-home-forum-list" id="p2h-forum-list"></div>' +
      '</div>' +
      '<div class="p2-home-mp">' +
        '<div class="p2-home-panel-h"><b>在小程序里继续</b><span>记录已看作品、保存观影路线</span></div>' +
        '<div class="p2-home-mp-btns">' +
          '<button class="p2-btn p2-btn--primary p2-btn--sm" type="button" data-mp-title="MCU 宇宙导航 · 微信小程序" ' +
            'data-mp-desc="记录进度 · 保存路线 · 生成你的 MCU 档案">微信小程序</button>' +
          '<button class="p2-btn p2-btn--ghost p2-btn--sm" type="button" data-mp-title="MCU 宇宙导航 · 抖音小程序" ' +
            'data-mp-desc="记录进度 · 保存路线 · 生成你的 MCU 档案">抖音小程序</button>' +
        '</div>' +
        '<p class="p2-home-nextwork-m" style="margin-top:var(--p2-s3)">入口与二维码以实际发布状态为准；观影进度保存在本机浏览器，不做跨设备同步。</p>' +
      '</div>';
    loadForum();
  }
  /* P1-04：讨论区三态（加载 / 空或失败 / 有真实数据），计数只由真实数组决定 */
  function loadForum() {
    var box = byId('p2h-forum-list');
    var countEl = byId('p2h-forum-count');
    if (!box) return;
    if (countEl) countEl.textContent = '';
    /* 状态 1：加载中——2 条骨架，无跳动动画 */
    box.innerHTML = '<div class="p2-forum-skeleton r9-skeleton"></div><div class="p2-forum-skeleton r9-skeleton"></div>';
    function emptyState() {
      if (countEl) countEl.textContent = '';
      box.innerHTML =
        '<div class="p2-forum-empty r9-forum-empty">' +
          '<b>还没有人在这里发过话题</b>' +
          '<span>发帖后会显示在这里。</span>' +
          '<a class="p2-home-more" href="community.html">去讨论区开第一个 →</a>' +
        '</div>';
    }
    try {
      fetch('/api/topics?sort=latest&size=2')
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (j) {
          /* 状态 2：空数组 / 请求失败 → 空态，不渲染任何计数 */
          if (!j || !j.items || !j.items.length) { emptyState(); return; }
          /* 状态 3：有真实数据 → 计数来自真实数组 */
          if (countEl) countEl.textContent = '最近 ' + j.items.length + ' 条';
          box.innerHTML = j.items.map(function (t) {
            return '<a class="p2-home-forum-row" href="community.html">' +
              '<span class="p2-badge">' + esc(t.category || 'general') + '</span>' +
              '<span class="p2-forum-title">' + esc(t.title || '') + '</span>' +
              '<em>' + esc(String(t.replyCount == null ? 0 : t.replyCount)) + ' 回复</em></a>';
          }).join('');
        })
        .catch(function () { emptyState(); });
    } catch (e) { emptyState(); }
  }

  /* ══ 提示 / 模态 / 吸底条 ════════════════════════════ */
  var toastTimer = null;
  function toast(msg) {
    var t = els.toast;
    if (!t) return;
    t.textContent = msg;
    t.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('is-on'); }, 2200);
  }
  function openModal() {
    var m = els.modal;
    if (!m) return;
    m.classList.add('is-on');
    /* P2-13：默认焦点给「取消」，不聚焦破坏性按钮 */
    var cancelBtn = m.querySelector('[data-h2-clear-cancel]');
    if (cancelBtn) cancelBtn.focus();
  }
  function closeModal() {
    var m = els.modal;
    if (!m) return;
    m.classList.remove('is-on');
  }
  var dockDismissed = false;
  function renderBottomBar() {
    var bar = els.bar;
    if (!bar) return;
    var n = resolveContinue();
    if (!n.work || dockDismissed) {
      bar.classList.remove('is-on');
      document.body.classList.remove('has-dock');
      return;
    }
    bar.classList.add('is-on');
    document.body.classList.add('has-dock');
    var t = els.barTitle;
    if (t) t.textContent = '继续观看 · ' + n.work.cn;
    var mk = els.barMark;
    if (mk) mk.setAttribute('data-h2-seen', n.work.id);
  }
  function renderTop() {
    var t = els.toTop;
    if (!t) return;
    if (global.pageYOffset > 1200) t.classList.add('is-on');
    else t.classList.remove('is-on');
  }

  /* ══ 筛选 sheet（移动端）════════════════════════════ */
  function updateSheetChips() {
    var g = els.sheetPhase;
    if (g) {
      var h = '<button class="p2-home-pill" type="button" data-h2-sheet-phase="all" aria-pressed="' +
        (state.sheet.phase === null) + '">全部阶段</button>';
      for (var p = 1; p <= maxPhase(); p++) {
        h += '<button class="p2-home-pill" type="button" data-h2-sheet-phase="' + p + '" aria-pressed="' +
          (state.sheet.phase === p) + '">Phase ' + p + '</button>';
      }
      g.innerHTML = h;
    }
    var t = els.sheetType;
    if (t) {
      var keys = ['all', 'movie', 'series', 'special', 'short'];
      var labels = { all: '全部类型', movie: '电影', series: '剧集', special: '特别呈现', short: '短片' };
      t.innerHTML = keys.map(function (k) {
        return '<button class="p2-home-pill" type="button" data-h2-sheet-type="' + k + '" aria-pressed="' +
          (state.sheet.type === k) + '">' + esc(labels[k]) + '</button>';
      }).join('');
    }
    var hits = libList(state.sheet.phase, state.sheet.type).length;
    var c = els.sheetCount;
    if (c) c.textContent = '命中 ' + hits + ' 部';
    /* P2-12：应用按钮动态命中数，0 部时禁用 */
    var applyBtn = byId('p2h-sheet-apply');
    if (applyBtn) {
      applyBtn.textContent = '查看 ' + hits + ' 部';
      applyBtn.disabled = hits === 0;
    }
  }
  function openSheet() {
    state.sheet.phase = state.libPhase;
    state.sheet.type = state.libType;
    updateSheetChips();
    var s = els.sheet;
    if (s) s.classList.add('is-on');
  }
  function closeSheet() {
    var s = els.sheet;
    if (s) s.classList.remove('is-on');
  }

  /* ══ 渲染总入口 ══════════════════════════════════════ */
  function renderAll() {
    renderHero();
    renderJourney();
    renderRoutes();
    renderTopic();
    renderTimeline();
    renderLibrary();
    renderHeroes();
    renderNews();
    renderPlatform();
    renderBottomBar();
  }

  /* ══ 事件（文档级委托，只绑定一次）════════════════════ */
  function onClick(e) {
    var t = e.target;
    if (!t || !t.closest) return;

    var seen = t.closest('[data-h2-seen]');
    if (seen) {
      e.preventDefault();
      var id = seen.getAttribute('data-h2-seen');
      var on = MCU.progress.toggle(id);
      var m = MCU.data.get(id);
      toast(on ? '已标记《' + (m ? m.cn : '') + '》为已看' : '已取消《' + (m ? m.cn : '') + '》的已看状态');
      refresh();
      return;
    }

    var want = t.closest('[data-h2-want]');
    if (want) {
      e.preventDefault();
      var wid = want.getAttribute('data-h2-want');
      var won = MCU.progress.toggleWant(wid);
      toast(won ? '已加入关注' : '已取消关注');
      refresh();
      return;
    }

    var route = t.closest('[data-h2-route]');
    if (route) {
      state.route = route.getAttribute('data-h2-route');
      renderRoutes();
      return;
    }

    var order = t.closest('[data-h2-order]');
    if (order) {
      state.tlOrder = order.getAttribute('data-h2-order');
      renderTimeline();
      return;
    }

    var phase = t.closest('[data-h2-phase]');
    if (phase) {
      state.tlPhase = parseInt(phase.getAttribute('data-h2-phase'), 10) || 1;
      renderTimeline();
      return;
    }

    var pf = t.closest('[data-h2-phase-filter]');
    if (pf) {
      var pv = pf.getAttribute('data-h2-phase-filter');
      state.libPhase = pv === 'all' ? null : parseInt(pv, 10);
      state.libLimit = LIB_CAP;
      renderLibrary();
      return;
    }

    var tf = t.closest('[data-h2-type-filter]');
    if (tf) {
      state.libType = tf.getAttribute('data-h2-type-filter');
      state.libLimit = LIB_CAP;
      renderLibrary();
      return;
    }

    var sp = t.closest('[data-h2-sheet-phase]');
    if (sp) {
      var sv = sp.getAttribute('data-h2-sheet-phase');
      state.sheet.phase = sv === 'all' ? null : parseInt(sv, 10);
      updateSheetChips();
      return;
    }
    var st = t.closest('[data-h2-sheet-type]');
    if (st) {
      state.sheet.type = st.getAttribute('data-h2-sheet-type');
      updateSheetChips();
      return;
    }

    var hero = t.closest('[data-h2-hero]');
    if (hero) {
      var hid = hero.getAttribute('data-h2-hero');
      state.hero = (state.hero === hid) ? null : hid;
      renderHeroes();
      return;
    }

    if (t.closest('[data-h2-clear-open]')) { openModal(); return; }
    if (t.closest('[data-h2-clear-ok]')) {
      MCU.progress.clear();
      closeModal();
      state.hero = null;
      toast('已清空本机记录');
      refresh();
      return;
    }
    if (t.closest('[data-h2-clear-cancel]')) { closeModal(); return; }
    /* 遮罩点击等同取消：仅当命中模态外层自身（非弹窗内部）时关闭 */
    if (t.closest('[data-h2-modal-mask]') && t === els.modal) { closeModal(); return; }
    if (t.closest('[data-h2-sheet-open]')) { openSheet(); return; }
    if (t.closest('[data-h2-sheet-close]')) { closeSheet(); return; }
    if (t.closest('[data-h2-sheet-apply]')) {
      state.libPhase = state.sheet.phase;
      state.libType = state.sheet.type;
      state.libLimit = LIB_CAP;
      closeSheet();
      renderLibrary();
      return;
    }
    if (t.closest('[data-h2-sheet-reset]')) {
      state.sheet.phase = null;
      state.sheet.type = 'all';
      updateSheetChips();
      return;
    }
    if (t.closest('[data-h2-lib-more]')) {
      state.libLimit += LIB_CAP;
      renderLibrary();
      return;
    }
    if (t.closest('[data-h2-lib-reset]')) {
      state.libPhase = null;
      state.libType = 'all';
      state.libLimit = LIB_CAP;
      state.sheet.phase = null;
      state.sheet.type = 'all';
      renderLibrary();
      updateSheetChips();
      toast('已重置筛选');
      return;
    }
    if (t.closest('[data-h2-dock-close]')) {
      dockDismissed = true;
      renderBottomBar();
      return;
    }
    if (t.closest('[data-h2-rail-prev]')) { if (els.rail) els.rail.scrollBy({ left: -520, behavior: 'smooth' }); return; }
    if (t.closest('[data-h2-rail-next]')) { if (els.rail) els.rail.scrollBy({ left: 520, behavior: 'smooth' }); return; }
    if (t.closest('[data-h2-top]')) { global.scrollTo({ top: 0, behavior: 'smooth' }); return; }
  }

  function onKey(e) {
    if (e.key !== 'Escape' && e.keyCode !== 27) return;
    if (els.modal && els.modal.classList.contains('is-on')) { closeModal(); return; }
    if (els.sheet && els.sheet.classList.contains('is-on')) { closeSheet(); }
  }

  function onScroll() {
    renderTop();
    updateRailButtons();
  }

  /* 局部刷新：只重绘依赖进度的模块，避免整页重绘导致滚动跳动 */
  function refresh() {
    var keep = els.rail ? els.rail.scrollLeft : 0;
    renderHero();
    renderJourney();
    renderRoutes();
    renderTimeline();
    renderLibrary();
    renderHeroes();
    renderNews();
    renderBottomBar();
    if (els.rail) els.rail.scrollLeft = keep;
  }

  /* ══ 初始化 ═════════════════════════════════════════ */
  var GUARD = '__MCU_HOME_2_0_INIT__';
  var api = {
    init: function () {
      if (global[GUARD]) return false;
      global[GUARD] = true;

      els.stats = byId('p2h-stats');
      els.next = byId('p2h-next');
      els.journey = byId('p2h-journey');
      els.routeCards = byId('p2h-route-cards');
      els.rail = byId('p2h-rail');
      els.railCaption = byId('p2h-rail-caption');
      els.railMore = byId('p2h-rail-more');
      els.railPrev = byId('p2h-rail-prev');
      els.railNext = byId('p2h-rail-next');
      els.topic = byId('p2h-topic');
      els.tlRail = byId('p2h-tl-rail');
      els.tlPanel = byId('p2h-tl-panel');
      els.orderBtns = byId('p2h-order');
      els.upcoming = byId('p2h-upcoming');
      els.phasePills = byId('p2h-phase-pills');
      els.typePills = byId('p2h-type-pills');
      els.libGrid = byId('library-grid');
      els.libMore = byId('p2h-lib-more');
      els.libCount = byId('p2h-lib-count');
      els.heroes = byId('p2h-heroes');
      els.heroChips = byId('p2h-hero-chips');
      els.heroDetail = byId('p2h-hero-detail');
      els.news = byId('p2h-news');
      els.platform = byId('p2h-platform');
      els.toast = byId('p2h-toast');
      els.modal = byId('p2h-clear-modal');
      els.bar = byId('p2h-bar');
      els.barTitle = byId('p2h-bar-title');
      els.barMark = byId('p2h-bar-mark');
      els.toTop = byId('p2h-top');
      els.sheet = byId('p2h-sheet');
      els.sheetPhase = byId('p2h-sheet-phase');
      els.sheetType = byId('p2h-sheet-type');
      els.sheetCount = byId('p2h-sheet-count');

      doc.addEventListener('click', onClick);
      doc.addEventListener('keydown', onKey);
      global.addEventListener('scroll', onScroll, { passive: true });

      renderAll();
      return true;
    },
    render: refresh,
    _state: state,
    _isPublishable: isPublishable,
    /* 08 整改：只读调试钩子，便于在 mock 数据下验证讨论区三态；不改变业务行为 */
    _loadForum: loadForum,
    /* 09：图片失败回落（只切换一次，避免 onerror 循环） */
    _imgFail: onImgFail
  };

  MCU.home = api;
})(window);
