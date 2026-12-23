/* ============================================================
 * MCU Atlas 2.0 — 阶段 2 单页试点全局增量模块
 * ------------------------------------------------------------
 * 纪律：
 *   1. 不修改、不包装、不替换 MCU.ui.nav / MCU.ui.foot / mount。
 *   2. 只在 community.html 显式调用一次 MCU.ui.mount('community.html')。
 *   3. mount 之后，向既有 DOM 追加新增节点；原有节点与事件全部保留。
 *   4. 重复初始化保护；不创建第二套平台数据配置源。
 *   5. 本轮不展示任何未经核实的平台入口，只展示结构与空状态。
 * ============================================================ */
(function (global) {
  'use strict';

  var FLAG = '__MCU_PHASE2_COMMUNITY_INIT__';
  /* 仅读取标记做重复初始化保护；写入延后到所有依赖检查通过之后。
     依赖缺失时直接 return 且不写标记，允许后续重新尝试初始化。 */
  if (global[FLAG]) return;

  var doc = global.document;
  if (!doc || !doc.body) return;
  if (doc.body.getAttribute('data-page') !== 'community') return;

  var MCU = global.MCU;
  if (!MCU || !MCU.ui || typeof MCU.ui.mount !== 'function') return;

  var navHost = doc.getElementById('app-nav');
  var footHost = doc.getElementById('app-foot');
  if (!navHost || !footHost) return;

  /* 所有必要依赖检查通过后才写入初始化标记 */
  global[FLAG] = true;

  /* ── 1. 显式 mount 一次（若已有导航则不再 mount）──────── */
  var mountedByThisModule = false;
  try {
    if (!navHost.querySelector('.nav')) {
      MCU.ui.mount('community.html');
      mountedByThisModule = true;
    }
  } catch (e) {
    /* 不吞掉业务错误：只停止本模块追加，页面主体仍按原逻辑运行 */
    return;
  }
  if (!navHost.querySelector('.nav') || !footHost.querySelector('.foot')) return;

  /* ── 2. 顶部“更多平台”入口：追加节点，不替换原 DOM ────── */
  var navLinks = navHost.querySelector('.nav-links');
  var nav = navHost.querySelector('.nav');
  var trigger = null;
  var panel = null;
  var closeBtn = null;
  var lastFocused = null;

  if (navLinks && nav && !nav.querySelector('.p2-more-btn')) {
    trigger = doc.createElement('button');
    trigger.type = 'button';
    trigger.className = 'p2-btn p2-btn--ghost p2-btn--sm p2-more-btn';
    trigger.textContent = '更多平台';
    trigger.setAttribute('aria-haspopup', 'dialog');
    trigger.setAttribute('aria-expanded', 'false');
    trigger.setAttribute('aria-controls', 'p2-more-panel');
    navLinks.appendChild(trigger);

    panel = doc.createElement('div');
    panel.className = 'p2-more-panel';
    panel.id = 'p2-more-panel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', '更多平台');
    panel.hidden = true;
    panel.innerHTML =
      '<div class="p2-card p2-more-card">' +
        '<div class="p2-title p2-more-title">更多平台</div>' +
        '<div class="p2-empty p2-more-empty">当前没有已核实的平台入口；本页仅展示结构，未上线入口不显示为可用。</div>' +
        '<div class="p2-more-actions">' +
          '<button type="button" class="p2-btn p2-btn--quiet p2-btn--sm p2-more-close">关闭</button>' +
        '</div>' +
      '</div>';
    nav.appendChild(panel);
    closeBtn = panel.querySelector('.p2-more-close');
  }

  function openPanel() {
    if (!panel || !trigger || !panel.hidden) return;
    lastFocused = doc.activeElement;
    panel.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    if (closeBtn) closeBtn.focus();
  }

  /* restoreFocus 默认 true，保持触发按钮再次点击时的原有行为；
     外部点击显式传 false，关闭但不强制把焦点拉回原触发按钮。 */
  function closePanel(restoreFocus) {
    if (!panel || panel.hidden) return;
    panel.hidden = true;
    if (trigger) trigger.setAttribute('aria-expanded', 'false');
    if (restoreFocus !== false && lastFocused && typeof lastFocused.focus === 'function') lastFocused.focus();
  }

  if (trigger) {
    trigger.addEventListener('click', function () {
      if (panel.hidden) openPanel(); else closePanel();
    });
  }
  /* 关闭按钮：关闭并恢复焦点 */
  if (closeBtn) closeBtn.addEventListener('click', function () { closePanel(true); });
  /* ESC：关闭并恢复焦点 */
  doc.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' || e.keyCode === 27) closePanel(true);
  });
  /* 点击面板外部：关闭，但不强制恢复焦点 */
  doc.addEventListener('click', function (e) {
    if (!panel || panel.hidden) return;
    if (panel.contains(e.target)) return;
    if (trigger && trigger.contains(e.target)) return;
    closePanel(false);
  });

  /* ── 3. 页脚平台矩阵：追加空状态，不展示未经核实入口 ───── */
  var wrap = footHost.querySelector('.foot .wrap');
  if (wrap && !wrap.querySelector('.p2-foot-matrix')) {
    var box = doc.createElement('div');
    box.className = 'p2-foot-matrix';
    box.innerHTML =
      '<div class="p2-divider"></div>' +
      '<div class="p2-foot-matrix-title">更多平台</div>' +
      '<div class="p2-card p2-foot-matrix-card">' +
        '<div class="p2-empty p2-foot-empty">当前没有已核实的平台入口；未上线入口不显示为可用。</div>' +
      '</div>';
    wrap.appendChild(box);
  }

  /* 调试钩子：仅暴露事实，不修改 MCU 既有命名空间行为 */
  global.__MCU_PHASE2_STATE__ = {
    page: 'community.html',
    mountCallsByThisModule: mountedByThisModule ? 1 : 0,
    navNodesAppended: !!trigger,
    footNodesAppended: !!(wrap && wrap.querySelector('.p2-foot-matrix'))
  };
})(window);
