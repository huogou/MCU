/* ============================================================
 * MCU Atlas 2.0 · 09R4 全站页脚（文字校对轮）
 * ------------------------------------------------------------
 * 为什么用独立文件而不是改 app.js：
 *   本轮验收边界要求不改 app.js。页脚文案原本硬编码在
 *   app.js 的 ui.foot() 内，这里在运行时替换 ui.foot 的返回值，
 *   不触碰 app.js 源文件，也不改变页面骨架的挂载逻辑。
 *
 * 为什么替换后按钮仍然有效：
 *   app.js 的反馈入口走 document 级事件委托
 *   （app.js:1220 监听 click → 向上查找 [data-fb]），
 *   所以整段 innerHTML 被替换后，[data-fb] 按钮照常打开反馈面板。
 *
 * 口径约束：
 *   · 不写版权年份、备案号、联系方式、虚构授权
 *   · 作品数量从 MCU_CONTENT 实时统计，不手工写死
 *   · 明确区分「本站自制的原创视觉」与「第三方作品海报 / 角色形象」
 *   · 明确网页版进度只存本机，与小程序互不互通
 * ============================================================ */
(function () {
  'use strict';

  var MCU = window.MCU;
  if (!MCU || !MCU.ui || typeof MCU.ui.foot !== 'function') return;

  function esc(s) {
    return (MCU.ui.esc ? MCU.ui.esc(s) : String(s == null ? '' : s));
  }

  /* 作品数量一律从数据实时统计，避免写死后与数据脱节 */
  function scopeLine() {
    var list = window.MCU_CONTENT || [];
    if (!list.length) return '';
    var c = { movie: 0, series: 0, special: 0, short: 0 };
    for (var i = 0; i < list.length; i++) {
      var t = list[i] && list[i].type;
      if (c[t] != null) c[t]++;
    }
    var up = (window.MCU_UPCOMING || []).length;
    var s = '本站共收录 ' + list.length + ' 部正式作品：电影 ' + c.movie + ' 部、剧集 ' + c.series
      + ' 部、特别呈现 ' + c.special + ' 部、短片 ' + c.short + ' 部';
    if (up) s += '；另有 ' + up + ' 部尚未上映的作品，仅供档期参考';
    return s + '。';
  }

  function buildHtml() {
    var mp = '';
    try {
      mp = MCU.ui.mpEntry({
        variant: 'foot',
        title: 'MCU Atlas · 小程序入口',
        desc: '微信 / 抖音小程序，独立入口'
      });
    } catch (e) { mp = ''; }

    return '<footer class="foot foot-r4"><div class="wrap">'
      + '<div class="r4f-top">'
      +   '<div class="r4f-brand">'
      +     '<span class="r4f-mark" aria-hidden="true">M</span>'
      +     '<span class="r4f-brand-tx"><b>MCU Atlas</b>'
      +       '<span>漫威电影宇宙观影导航 · 独立制作的非官方项目</span></span>'
      +   '</div>'
      +   '<button class="complain-entry r4f-fb" type="button" data-fb>'
      +     '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>'
      +     '发现内容有误？反馈给我们</button>'
      + '</div>'
      + '<div class="r4f-grid">'
      +   '<section class="r4f-col">'
      +     '<h3>关于本站</h3>'
      +     '<p>MCU Atlas 由独立创作者制作，是一个非官方的漫威电影宇宙观影导航与资料整理项目，'
      +     '帮助观众决定从哪一部开始、接下来看哪一部。本站不代表 Marvel、Disney 或其关联公司，'
      +     '也不由上述公司运营。</p>'
      +     '<p>' + esc(scopeLine()) + '</p>'
      +   '</section>'
      +   '<section class="r4f-col">'
      +     '<h3>版权与商标</h3>'
      +     '<p>本站与 Marvel、Disney 及其关联公司无隶属、赞助或官方合作关系。</p>'
      +     '<p>Marvel、Disney、相关作品名称、角色名称、标识与商标，归其各自权利人所有。'
      +     '本站不主张对上述内容的任何权利。</p>'
      +   '</section>'
      +   '<section class="r4f-col">'
      +     '<h3>素材与数据</h3>'
      +     '<p>作品海报与角色形象来自公开渠道，其中部分取自 TMDB 收录的作品主视觉；'
      +     '相关权利归原权利人所有，本站仅用于作品识别与介绍。</p>'
      +     '<p>星空底图、叙事阶段氛围图与专题横幅为本项目自制的原创视觉；'
      +     '作品信息、时间线与观影路线由本站依据公开资料整理。</p>'
      +   '</section>'
      + '</div>'
      + '<div class="r4f-note">'
      +   '<p>网页版的观影进度只保存在当前设备的浏览器中，不上传、也不跨设备同步；'
      +   '站内提到的微信、抖音小程序是独立入口，其进度与网页版互不互通。</p>'
      +   '<p class="r4f-dis">本站为影迷向的作品信息整理与观影顺序参考。'
      +   '上映档期、剧情走向等以作品发行方的官方发布为准；标注为待核实的条目仍在核实中。</p>'
      + '</div>'
      + (mp ? '<div class="r4f-mp">' + mp + '</div>' : '')
      + '<div class="r4f-bottom">MCU Atlas · 非官方漫威电影宇宙观影导航</div>'
      + '</div></footer>';
  }

  var HTML = buildHtml();

  /* 替换页脚工厂函数：之后任何一次 ui.mount() 都会得到新页脚 */
  MCU.ui.foot = function () { return HTML; };

  /* app.js 的 mpHint 默认文案写着「一起同步，换设备也能接着看」，
     与网页版进度只存本机的事实不符。这里只替换默认参数，
     不改变函数结构与调用点；调用方显式传文案时按传入内容显示。 */
  var _mpHint = MCU.ui.mpHint;
  if (typeof _mpHint === 'function') {
    MCU.ui.mpHint = function (text) {
      return _mpHint.call(MCU.ui, text || '微信 / 抖音小程序为独立入口；网页版进度只保存在这台设备的浏览器里。');
    };
  }

  /* 各页面的 mount() 时机不同：只要 #app-foot 里还不是新页脚，就重写一次。
     写入后节点内已含 .foot-r4，回调会自然跳过，不会死循环。 */
  function paint() {
    var host = document.getElementById('app-foot');
    if (!host) return;
    if (host.querySelector('.foot-r4')) return;
    host.innerHTML = HTML;
  }

  function start() {
    paint();
    var host = document.getElementById('app-foot');
    if (host && window.MutationObserver) {
      var mo = new MutationObserver(function () {
        if (!host.querySelector('.foot-r4')) { mo.disconnect(); paint(); }
      });
      mo.observe(host, { childList: true });
      /* 观察期到此为止：首屏之后再有人重渲染页脚，交给 ui.foot 的新返回值即可 */
      setTimeout(function () { mo.disconnect(); }, 2000);
    }
    setTimeout(paint, 0);
    setTimeout(paint, 150);
  }

  /* 反馈面板标题原为「我要吐槽」，与全站「反馈」口径不一致；
     app.js 属本轮禁改文件，这里只在面板打开后改写标题文本节点，
     不触碰面板结构与提交流程。 */
  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest || !t.closest('[data-fb]')) return;
    setTimeout(function () {
      var el = document.querySelector('.fb-title');
      if (!el) return;
      var last = el.lastChild;
      if (last && last.nodeType === 3 && last.nodeValue.indexOf('我要吐槽') >= 0) {
        last.nodeValue = last.nodeValue.replace('我要吐槽', '反馈与建议');
      }
    }, 40);
  }, true);

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
  window.addEventListener('load', paint);
})();
