/* Pearl is an autonomous 2D companion living in viewport coordinates.
   window.Pearl is the primary API; window.FinchBot remains an alias.
   Public API: setEmotion, moveTo, guide, setReplyProvider, home, applyDirective, getState.
   Preferences and normalized position are kept per site; the document owns the live instance.
   Optional PEARL_CHAT_TRANSPORT(question, {signal, onDelta, history}) streams a reply.
   Optional window.PEARL_CONFIG / window.FINCH_BOT_CONFIG values: diameter, inset,
   sleepAfterMs, replyProvider. No letter-page question is ever sent to an external model. */
(function () {
  'use strict';

  const script = document.currentScript;
  if (window.Pearl || !script || !document.body?.attachShadow) return;
  const page = script.dataset.botPage;
  const privatePage = page === 'letter';
  const siteRoot = new URL('../', script.src);
  const config = window.PEARL_CONFIG || window.FINCH_BOT_CONFIG || {};
  const astrBot = privatePage ? null : createAstrBotTransport();
  const motions = window.matchMedia('(prefers-reduced-motion: reduce)');
  const touchMotion = window.matchMedia('(any-pointer: coarse)');
  // The owner wants the companion itself to move the same way on touch devices.
  // Keep the site's separate reduced-motion behavior for page scroll and chat.
  const quietPearlMotion = () => motions.matches && !touchMotion.matches;
  const visualViewport = window.visualViewport;
  const synthesis = 'speechSynthesis' in window && typeof window.SpeechSynthesisUtterance === 'function'
    ? window.speechSynthesis : null;
  const emotions = ['idle', 'happy', 'thinking', 'listening', 'speaking', 'curious', 'sleeping', 'confused', 'surprised'];
  const behaviors = ['wandering', 'hovering', 'observing', 'following', 'approaching', 'avoiding',
    'guiding', 'interacting', 'resting', 'sleeping'];
  const size = Number.isFinite(config.diameter) ? Math.max(40, config.diameter) : 64;
  const inset = Number.isFinite(config.inset) ? Math.max(8, config.inset) : 24;
  const sleepAfter = Number.isFinite(config.sleepAfterMs) ? Math.max(1000, config.sleepAfterMs) : 90000;
  let provider = typeof config.replyProvider === 'function' && !privatePage ? config.replyProvider : null;

  const publicPages = {
    'index.html': ['网站入口', /入口|index/i],
    'home.html': ['主页', /主页|首页|finch|简介|联系|工具|功能|home/i],
    'about.html': ['关于本站', /关于|致谢|鸣谢|站点信息|about/i],
    'blog.html': ['博客', /博客|文章|随笔|blog/i],
    'mcquery.html': ['MC \u667A\u80FD\u67E5\u8BE2', /minecraft|\bmc\b|\u6211\u7684\u4E16\u754C|\u6B63\u7248\u76AE\u80A4|\u73A9\u5BB6|mcquery/i],
    'steaminfo.html': ['Steam 游戏库', /steam|游戏库|游戏时长/i],
    'status.html': ['家庭服务器', /家庭服务器|服务器|主机|cpu|温度|容器|状态|status/i],
    'stats.html': ['访客统计', /访客|浏览量|统计|stats/i],
    'cps.html': ['点击速度测试', /cps|点击|手速/i],
    'reactiontest.html': ['反应速度测试', /反应|reaction/i],
    'rank.html': ['夯到拉排行生成器', /排行|排名|rank/i],
    'changelog.html': ['更新日志', /更新|日志|版本|changelog/i],
  };
  const pageTargets = {
    index: [['#init-btn', '进入网站', '从这里进入主页，查看站点的所有功能。']],
    home: [
      ['#intro-title', '关于 Finch', '这里有 Finch 的个人简介。'],
      ['#features-title', '全部功能', '这里集中展示了站内的小工具和页面。'],
      ['#visit-title', '访客统计', '在这里可以找到访客统计入口。'],
    ],
    '404': [['#logo-text', '返回入口', '点击 Finch 标志即可回到网站入口。']],
    cps: [['#hint-text', '点击速度测试提示', '开始测试后，Pearl 会让出点击区域。']],
    reactiontest: [['#main-text', '反应测试提示', '等测试区域变绿再点击。测试过程中 Pearl 会暂时收起。']],
    stats: [['h1', '访客统计', '这页汇总浏览量、访问趋势和访问来源。']],
  };
  const watchedSelector = [
    'p', 'article', 'section > h1, section > h2, h1, h2, h3', 'li', 'blockquote',
    'pre', 'table', 'img', 'figure', 'video', 'iframe', 'canvas',
    'input, textarea, select, [contenteditable="true"]', 'button, a[href]',
    'nav, header, [role="dialog"], [class*="dialog"], [class*="modal"]',
    '[class*="card"], [class*="tile"], [class*="panel"], [class*="game"], [class*="test-area"]',
    '#result-dialog', '#test-area', '#count-display', '#start-node',
  ].join(',');

  // An unknown element avoids light-DOM author rules overriding :host styles.
  const host = document.createElement('pearl-world');
  host.className = 'pearl-world';
  const syncPearlMotion = () => host.toggleAttribute('data-quiet-motion', quietPearlMotion());
  syncPearlMotion();
  if (page === 'home') host.setAttribute('data-dark-page', '');
  host.hidden = true;
  const shadow = host.attachShadow({ mode: 'open' });
  const css = document.createElement('link');
  css.rel = 'stylesheet';
  css.href = new URL('finch-bot.css?v=haze-1', script.src).href;
  const template = document.createElement('template');
  template.innerHTML = `
    <div class="pearl-position" data-emotion="idle" data-behavior="resting">
      <div class="pearl-motion"><div class="pearl-body">
        <button class="bot-launcher" type="button" aria-label="${privatePage ? '打开 Pearl 导览' : '与 Pearl 聊天'}" aria-haspopup="dialog" aria-expanded="false" aria-controls="pearl-panel">
          <span class="pearl-face"><span class="pearl-gaze">${[0, 1].map(() => '<i class="bot-eye"><svg viewBox="0 0 16 10" aria-hidden="true"><path d="M2 8 Q8 -2 14 8"/></svg></i>').join('')}</span></span>
        </button>
      </div></div>
    </div>
    <div class="bot-marker" aria-hidden="true" hidden></div>
    <section class="bot-panel" id="pearl-panel" role="dialog" aria-labelledby="pearl-title" hidden>
      <header class="bot-header">
        <span class="bot-brand-star" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round">
            <path d="M12 2.5C12.9 8.2 15.8 11.1 21.5 12C15.8 12.9 12.9 15.8 12 21.5C11.1 15.8 8.2 12.9 2.5 12C8.2 11.1 11.1 8.2 12 2.5Z"/>
          </svg>
        </span>
        <h2 id="pearl-title" class="bot-title">Pearl</h2>
      </header>
      <div class="bot-log" role="log" aria-label="聊天记录" tabindex="0"></div>
      <p class="bot-status" role="status"></p>
      <form class="bot-auth" hidden>
        <p class="bot-auth-title">首次聊天需要验证一次</p>
        <p class="bot-auth-hint">请输入站主姓名小写首字母进行验证</p>
        <div class="bot-auth-row">
          <input class="bot-auth-input" type="password" aria-label="验证密码" placeholder="输入密码…" maxlength="32" autocomplete="off" />
          <button class="bot-auth-submit" type="submit">验证</button>
        </div>
        <p class="bot-auth-error" role="alert" hidden></p>
        <button class="bot-auth-skip" type="button">取消</button>
      </form>
      <div class="bot-footer">
        <form class="bot-form">
          <div class="bot-input">
            <span class="bot-input-glow" aria-hidden="true"></span>
            <div class="bot-input-inner">
              <input aria-label="消息" placeholder="说声你好，或问问站内功能…" maxlength="300" autocomplete="off" enterkeyhint="send" required />
              <button class="bot-send" type="submit" aria-label="发送" title="发送">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M12 19V5"/>
                  <path d="M6 11l6-6 6 6"/>
                </svg>
              </button>
            </div>
          </div>
        </form>
      </div>
      <div class="bot-tour" hidden>
        <p class="bot-step" role="status" aria-atomic="true"></p>
        <div class="bot-markdown bot-tour-message" hidden></div>
        <a class="bot-destination" hidden></a>
        <div class="bot-row">
          <button class="bot-prev" type="button">上一步</button>
          <button class="bot-next" type="button">下一步</button>
          <button class="bot-tour-read" type="button" hidden>朗读讲解</button>
          <button class="bot-exit" type="button">退出导览</button>
        </div>
      </div>
    </section>
    <button class="bot-restore" type="button" hidden>显示 Pearl</button>`;
  shadow.append(css, template.content);
  const find = (name) => shadow.querySelector(name);
  const positionLayer = find('.pearl-position');
  const bodyLayer = find('.pearl-body');
  const motionLayer = find('.pearl-motion');
  const restoreButton = find('.bot-restore');
  const launcher = find('.bot-launcher');
  const face = find('.pearl-gaze');
  const marker = find('.bot-marker');
  const panel = find('.bot-panel');
  const log = find('.bot-log');
  const status = find('.bot-status');
  const authForm = find('.bot-auth');
  const authInput = find('.bot-auth-input');
  const authSubmit = find('.bot-auth-submit');
  const authError = find('.bot-auth-error');
  const authSkip = find('.bot-auth-skip');
  const footer = find('.bot-footer');
  const form = find('.bot-form');
  const input = find('.bot-form input');
  const inputGlow = find('.bot-input-glow');
  const send = find('.bot-send');
  const tourPanel = find('.bot-tour');
  const previous = find('.bot-prev');
  const next = find('.bot-next');
  const destination = find('.bot-destination');

  // The single arbitration timer: it owns all timed-out, deadlines and intent decisions.
  // requestAnimationFrame only integrates motion; it never starts a competing timer.
  const motion = { x: 0, y: 0, vx: 0, vy: 0, targetX: 0, targetY: 0 };
  const world = { x: 0, y: 0, w: 0, h: 0, diameter: size, edge: 8, now: 0 };
  const eyes = { x: 0, y: 0, tx: 0, ty: 0 };
  const signal = {
    pointer: null, pointerSpeed: 0, hover: null, clicked: null, focus: null,
    scrollY: window.scrollY, scrollDir: 0, scrollGlanceUntil: 0, scrollSettled: -Infinity,
    lastPointerAt: 0, scrollPending: false,
    route: location.href, reading: false, quietUntil: -Infinity, nextScanAt: 0,
  };
  const intent = {
    behavior: 'resting', until: 0, gaze: null, gazeUntil: 0, deferUntil: 0,
    nextDecision: 0, task: null, taskUntil: 0, holdUntil: 0,
    suppressWander: false, lastClickSurprise: 0, lastApproachSurprise: 0,
  };
  const visible = new Set();
  const rectCache = new WeakMap();
  // Environment sensing is sampled, not recomputed on every mouse or scroll event.
  const env = { avoid: [], reading: null, at: -Infinity, scrollAt: -Infinity, watched: 0 };
  let ready = false;
  let open = false;
  let typing = false;
  let expression = null;
  let pending = null;
  let voice = null;
  let voiceLevel = 0;
  let pressAt = -Infinity;
  let nextSecondBlink = 0;
  let tourFlight = null;
  let panelSize = { w: 0, h: 0 };
  let panelSide = null;
  let firstFlight = true;
  let edgeFlight = null;
  let nextEdgeAt = Infinity;
  let edgeShift = { x: 0, y: 0 };
  let lastEdge = null;
  let gesture = null;
  let nextGestureAt = Infinity;
  let lastZoneX = 2;
  let forcedSleep = false;
  const prefs = readStorage('localStorage', 'pearl:preferences') || {};
  // Restore roaming once for browsers left with the retired footer toggle off.
  let wanderEnabled = prefs.version !== 2 || prefs.wander !== false;
  let userHidden = prefs.hidden === true;
  let audioContext;
  const audioNodes = new WeakMap();

  function readStorage(type, key) {
    try { return JSON.parse(window[type].getItem(key)); } catch { return null; }
  }

  function saveStorage(type, key, value) {
    try { window[type].setItem(key, JSON.stringify(value)); } catch { /* storage can be disabled */ }
  }

  function setWandering(enabled) {
    wanderEnabled = Boolean(enabled);
    if (!wanderEnabled && !tour && !intent.task) holdHere(Infinity);
    else if (wanderEnabled) {
      intent.holdUntil = 0;
      intent.nextDecision = performance.now() + 500;
    }
    syncPrefs();
    arbitrate();
    scheduleFrame();
    return wanderEnabled;
  }

  function setHidden(hidden) {
    userHidden = Boolean(hidden);
    if (userHidden && open) togglePanel(false);
    syncPrefs();
    arbitrate();
    scheduleFrame();
    if (userHidden) restoreButton.focus({ preventScroll: true });
    else if (!suppressed) launcher.focus({ preventScroll: true });
    return userHidden;
  }

  function syncPrefs() {
    saveStorage('localStorage', 'pearl:preferences', { version: 2, wander: wanderEnabled, hidden: userHidden });
    host.toggleAttribute('data-companion-hidden', userHidden);
    restoreButton.hidden = !userHidden;
  }
  let timer = 0;
  let lastReply = '';
  const chatKey = 'pearl:chat:v1';
  const chatTTL = 5 * 60 * 1000;
  const chatLimit = 60;
  let chatLoaded = false;
  let chatExpires = 0;
  let transcript = [];
  let streamSavedAt = 0;
  let lastActivity = Date.now();
  let tour = null;
  let suppressed = false;
  let frame = 0;
  let lastFrame = 0;
  let directiveOverride = null;
  let streamBubble = null;
  let streamText = '';
  let markdownModule = null;
  let markdownLoading = false;
  let streamRenderFrame = 0;
  const messageSources = new WeakMap();
  // Hermes CLI-style kaomoji paired with short Chinese status phrases.
  const thinkingFrames = [
    ['(◔_◔)', '正在想怎么回答'],
    ['(´･_･`)', '正在整理思路'],
    ['(⌐■_■)', '正在挑重点'],
    ['(⊙_⊙)', '正在斟酌措辞'],
    ['(¬‿¬)', '正在组织答案'],
    ['(｡•́︿•̀｡)', '翻翻记忆库里有什么'],
    ['( •̀ ω •́ )✧', '马上就好，再等我一下'],
  ];
  const thinkingFrameMs = 1500;
  let thinkingBubble = null;
  let thinkingStarted = 0;
  let thinkingOffset = 0;
  let thinkingFrame = -1;
  let blink = { until: 0, end: 0, duration: 130 };
  let nextBlink = 0;
  let needsLayout = false;
  let emotion = 'idle';
  let intersectionObserver = null;
  let resizeObserver = null;
  let routeObserver = null;

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const rand = (lo, hi) => lo + Math.random() * (hi - lo);
  const pick = (list) => list[Math.floor(Math.random() * list.length)];

  /* ---------- environment ---------- */

  function viewport() {
    const root = document.documentElement;
    const safe = getComputedStyle(host);
    const left = visualViewport ? visualViewport.offsetLeft : 0;
    const top = visualViewport ? visualViewport.offsetTop : 0;
    const x = Math.max(left, parseFloat(safe.paddingLeft) || 0);
    const y = Math.max(top, parseFloat(safe.paddingTop) || 0);
    const right = Math.min(left + (visualViewport ? visualViewport.width : root.clientWidth),
      root.clientWidth - (parseFloat(safe.paddingRight) || 0));
    const bottom = Math.min(top + (visualViewport ? visualViewport.height : root.clientHeight),
      root.clientHeight - (parseFloat(safe.paddingBottom) || 0));
    return { x, y, w: Math.max(0, right - x), h: Math.max(0, bottom - y) };
  }

  function overlap(a, b) {
    if (!b) return 0;
    return Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x))
      * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  }

  function bounds(element, padding = 0) {
    if (!element || !element.isConnected || !element.getClientRects().length) return null;
    const r = element.getBoundingClientRect();
    return { x: r.left - padding, y: r.top - padding, w: r.width + 2 * padding, h: r.height + 2 * padding };
  }

  function isBotNode(element) {
    return element === host || element === launcher || Boolean(element && shadow.contains(element));
  }

  function important(element) {
    if (!(element instanceof Element) || !element.isConnected) return null;
    if (isBotNode(element) || element.closest('script, style')) return null;
    const r = element.getBoundingClientRect();
    if (r.width < 12 || r.height < 12 || r.bottom < world.y || r.top > world.y + world.h
      || r.right < world.x || r.left > world.x + world.w) return null;
    let weight = 0;
    let text = false;
    let focusable = false;
    if (element.matches('#letter-password, input[type="password"], input, textarea, select, [contenteditable="true"], button, a[href], video, iframe, canvas, [role="dialog"], [class*="dialog"], [class*="modal"], #test-area, #count-display, #start-node')) {
      weight = 3.4;
      focusable = true;
    } else if (element.matches('nav, header, [class*="card"], [class*="tile"], [class*="panel"], img, figure, [class*="game"]')) {
      weight = 2.4;
    } else if (element.matches('h1, h2, h3, p, article, li, blockquote, pre, table')) {
      weight = 2;
      text = true;
    }
    if (!weight) return null;
    const box = { x: r.left - (focusable ? 10 : 6), y: r.top - 6,
      w: r.width + (focusable ? 20 : 12), h: r.height + 12 };
    return { weight, text, box };
  }

  function sampleEnvironment() {
    // Cached sampling: one pass over visible content per decision, not per pointer event.
    if (world.now - env.at < 220 && world.now >= env.scrollAt) return env;
    env.at = world.now;
    env.scrollAt = signal.scrollSettled;
    const avoid = [];
    const blocks = [];
    let count = 0;
    for (const element of visible) {
      if (count >= 110) break;
      if (!(element instanceof Element) || !element.isConnected) continue;
      const info = important(element);
      if (!info) continue;
      count++;
      avoid.push({ ...info.box, weight: info.weight });
      if (info.text && info.box.w > 100 && info.box.h > 24) blocks.push(info.box);
    }
    const add = (element, weight) => {
      if (!element) return;
      const box = bounds(element, 8);
      if (box && overlap({ x: world.x, y: world.y, w: world.w, h: world.h }, box)) {
        avoid.push({ ...box, weight });
      }
    };
    if (open) add(panel, 4);
    add(signal.focus, 3);
    add(signal.hover, 2.5);
    const step = tour && tour.steps[tour.index];
    if (step && step.target) add(step.target, 4);
    const gameSelectors = { cps: '#count-display, #result-dialog', reactiontest: '#test-area, #result-dialog', luckydraw: '#start-node' }[page];
    if (gameSelectors) for (const node of document.querySelectorAll(gameSelectors)) add(node, 4);
    // A reading region is a cluster of text currently in view.
    let reading = null;
    if (blocks.length) {
      const x = Math.min.apply(null, blocks.map((b) => b.x));
      const y = Math.min.apply(null, blocks.map((b) => b.y));
      const right = Math.max.apply(null, blocks.map((b) => b.x + b.w));
      const bottom = Math.max.apply(null, blocks.map((b) => b.y + b.h));
      const region = { x, y, w: right - x, h: bottom - y };
      if (overlap(region, { x: world.x, y: world.y, w: world.w, h: world.h }) > world.w * world.h * .16) reading = region;
    }
    env.avoid = avoid;
    env.reading = reading;
    env.watched = count;
    return env;
  }

  function obstacles() {
    return sampleEnvironment().avoid;
  }

  function readingRegion() {
    return sampleEnvironment().reading;
  }

  function scorePoint(x, y, avoid, extra) {
    const d = world.diameter;
    const box = { x: x - 9, y: y - 9, w: d + 18, h: d + 18 };
    if (x < world.x + world.edge || y < world.y + world.edge
      || x + d > world.x + world.w - world.edge || y + d > world.y + world.h - world.edge) return -Infinity;
    let score = 14;
    for (const item of avoid) {
      const area = overlap(box, item);
      if (area > 0) score -= (item.weight || 2) * (2 + area / (d * d) * 9);
    }
    const reading = readingRegion();
    if (reading && overlap(box, reading) > 0) score -= 8;
    const cx = x + d / 2;
    const cy = y + d / 2;
    const edgeX = Math.min(cx - world.x, world.x + world.w - cx);
    const edgeY = Math.min(cy - world.y, world.y + world.h - cy);
    score += Math.min(6, Math.min(edgeX, edgeY) / 45); // prefer margins / card gaps
    const distance = Math.hypot(cx - (motion.x + d / 2), cy - (motion.y + d / 2));
    score -= Math.min(1.5, distance / 560); // allow smooth cross-screen roaming
    const center = Math.hypot(cx - (world.x + world.w / 2), cy - (world.y + world.h / 2));
    score -= Math.max(0, center - Math.min(world.w, world.h) * .46) / 220;
    if (extra) score += extra;
    return score;
  }

  /* ---------- where to go next ----------
     A grid score alone has no motive, so every winner looks equally arbitrary.
     Instead: pick a reason first (a thing to inspect, the band of content that
     just scrolled in, a short stroll in the travel direction, or a rest spot),
     then turn that reason into a landing point. */

  function contentTargets() {
    const found = [];
    for (const element of visible) {
      if (!(element instanceof Element)) continue;
      if (!element.matches('[class*="card"], [class*="tile"], h1, h2, figure, img, [class*="button"]')) continue;
      const box = bounds(element, 6);
      if (!box || box.w < 40 || box.h < 24) continue;
      if (overlap(box, { x: world.x, y: world.y, w: world.w, h: world.h }) <= 0) continue;
      found.push({ element, box, area: box.w * box.h });
    }
    return found;
  }

  // Distance from the ball to a box's centre, used to keep trips reasonable.
  function distanceTo(box) {
    const d = world.diameter;
    return Math.hypot(box.x + box.w / 2 - (motion.x + d / 2), box.y + box.h / 2 - (motion.y + d / 2));
  }

  // The strip of viewport that entered when the user scrolled, in the current
  // travel direction. Landing here reads as "going along to see what's next".
  function newBand() {
    if (!signal.scrollDir) return null;
    const margin = 46;
    const depth = Math.min(world.h * .34, 260);
    if (signal.scrollDir > 0) {
      return { x: world.x, y: world.y + world.h - depth, w: world.w, h: depth - margin };
    }
    return { x: world.x, y: world.y + margin, w: world.w, h: depth - margin };
  }

  function zoneOfX(x) {
    const ratio = clamp((x + world.diameter / 2 - world.x) / Math.max(1, world.w), 0, 1);
    return ratio < .34 ? 0 : ratio > .66 ? 2 : 1;
  }

  function pickCrossScreenSpot(avoid) {
    const d = world.diameter;
    const curZone = zoneOfX(motion.x);
    // Prefer a different horizontal zone so Pearl explores left, center and top, not just right.
    const candidates = [0, 1, 2].filter((z) => z !== curZone);
    if (curZone === 2 && Math.random() < .68) candidates.unshift(0); // strong nudge toward left half when on right
    const nextZone = candidates[Math.floor(Math.random() * candidates.length)];
    lastZoneX = nextZone;
    const ranges = [[.05, .28], [.34, .64], [.70, .93]];
    const [rxMin, rxMax] = ranges[nextZone];
    const want = {
      x: world.x + world.w * rand(rxMin, rxMax) - d / 2,
      y: world.y + world.h * rand(.12, .84) - d / 2,
    };
    const spot = safePoint(avoid, null, want);
    if (spot && Math.hypot(spot.x - motion.x, spot.y - motion.y) > 85) return spot;
    return null;
  }

  function chooseGoal(roll) {
    const avoid = obstacles();
    const d = world.diameter;
    const band = newBand();
    const content = contentTargets();

    // 1) Cross-screen roam: actively explore left, top, center and right instead of hugging the right side.
    if (roll < .36) {
      const spot = pickCrossScreenSpot(avoid);
      if (spot) {
        return { spot, behavior: 'wandering', hold: rand(7000, 14000) };
      }
    }

    // 2) Something worth inspecting anywhere visible in the viewport.
    const candidates = content.filter((item) => distanceTo(item.box) > 90);
    if (roll < .64 && candidates.length) {
      const pickOne = candidates[Math.floor(Math.random() * candidates.length)];
      const spot = safePoint(avoid, pickOne.box, null);
      if (spot) {
        return { spot, gaze: { x: pickOne.box.x + pickOne.box.w / 2, y: pickOne.box.y + pickOne.box.h / 2 },
          behavior: 'approaching', hold: rand(6500, 12000) };
      }
    }

    // 3) Follow the scroll: land inside the freshly revealed band.
    if (roll < .78 && band) {
      const mid = { x: band.x + band.w * (.15 + Math.random() * .7), y: band.y + band.h * (.3 + Math.random() * .4) };
      const spot = safePoint(avoid, band, { x: mid.x - d / 2, y: mid.y - d / 2 });
      if (spot) {
        return { spot, gaze: mid, behavior: 'following', hold: rand(5000, 9000) };
      }
    }

    // 4) Free stroll across a broader reach of the viewport.
    if (roll < .95) {
      const dirX = (Math.random() - .5) * 2;
      const dirY = signal.scrollDir || (Math.random() - .5) * 2;
      const length = Math.hypot(dirX, dirY) || 1;
      const ux = dirX / length, uy = dirY / length;
      const maxReach = Math.min(680, Math.hypot(world.w * ux, world.h * uy) * .72);
      const reach = rand(Math.min(180, maxReach), maxReach);
      const want = { x: motion.x + ux * reach, y: motion.y + uy * reach };
      const spot = safePoint(avoid, null, want);
      if (spot && Math.hypot(spot.x - motion.x, spot.y - motion.y) > 75) {
        return { spot, behavior: 'wandering', hold: rand(7000, 14000) };
      }
    }

    return null;
  }

  function safePoint(avoid, focus, near) {
    const d = world.diameter;
    const minX = world.x + world.edge;
    const minY = world.y + world.edge;
    const maxX = world.x + world.w - world.edge - d;
    const maxY = world.y + world.h - world.edge - d;
    if (maxX < minX || maxY < minY) return null;
    const spots = [];
    const cols = clamp(Math.round(world.w / 90), 3, 12);
    const rows = clamp(Math.round(world.h / 90), 3, 10);
    for (let i = 0; i < cols; i++) {
      for (let j = 0; j < rows; j++) {
        // Deterministic grid: jittering each cell made the whole score table
        // shuffle between decisions, so the winner flipped to a far cell.
        const x = clamp(minX + (maxX - minX) * (i + .5) / cols, minX, maxX);
        const y = clamp(minY + (maxY - minY) * (j + .5) / rows, minY, maxY);
        const bias = focus ? Math.max(0, 5 - Math.hypot(x + d / 2 - (focus.x + focus.w / 2),
          y + d / 2 - (focus.y + focus.h / 2)) / 100) : 0;
        const proximity = near ? Math.max(-9, 9 - Math.hypot(x - near.x, y - near.y) / 24) : 0;
        spots.push({ x, y, score: scorePoint(x, y, avoid, bias + proximity) });
      }
    }
    // Also consider the margins of interesting content, where Pearl can observe it.
    if (focus) {
      const around = [
        { x: focus.x + focus.w + 14, y: focus.y + focus.h / 2 - d / 2 },
        { x: focus.x - d - 14, y: focus.y + focus.h / 2 - d / 2 },
        { x: focus.x + focus.w / 2 - d / 2, y: focus.y - d - 14 },
        { x: focus.x + focus.w / 2 - d / 2, y: focus.y + focus.h + 14 },
      ];
      for (const point of around) {
        const x = clamp(point.x, minX, maxX);
        const y = clamp(point.y, minY, maxY);
        spots.push({ x, y, score: scorePoint(x, y, avoid, 10) });
      }
    }
    spots.sort((a, b) => b.score - a.score);
    const best = spots[0];
    return best && Number.isFinite(best.score) ? { x: best.x, y: best.y } : null;
  }

  function resolveTarget(target) {
    if (target == null) return null;
    if (typeof target === 'string') {
      let element = null;
      try {
        const named = pageTargets[target];
        element = document.getElementById(target) || document.querySelector(target)
          || (named && document.querySelector(named[0][0]));
        if (!element) element = document.querySelector(`[id*="${target}" i], [data-section*="${target}" i]`);
      } catch (error) { /* invalid selector */ }
      if (element && bounds(element, 6)) return { element, box: bounds(element, 6) };
      const file = Object.keys(publicPages).find((name) => name.startsWith(target + '.') || name === target)
        || (pageTargets[target] && target + '.html');
      if (file && publicPages[file]) return { file };
      return null;
    }
    if (typeof target === 'object' && Number.isFinite(target.x) && Number.isFinite(target.y)) {
      return { point: { x: target.x, y: target.y } };
    }
    if (target instanceof Element) {
      const box = bounds(target, 6);
      return box ? { element: target, box } : null;
    }
    return null;
  }

  /* ---------- behavior state machine ---------- */

  // Review the situation every 3s, but a review is only a chance to change
  // course — not an order to move. Short cycles without this rule read as
  // constant twitching.
  const DECISION_MS = 3000;

  function setBehavior(name, duration, options = {}) {
    if (!behaviors.includes(name)) return false;
    intent.behavior = name;
    intent.until = world.now + duration;
    if (options.task || options.releaseTask) {
      intent.task = options.task || null;
      intent.taskUntil = options.task ? world.now + duration : 0;
    }
    intent.suppressWander = Boolean(intent.task);
    intent.nextDecision = Math.min(intent.until, world.now + DECISION_MS);
    if (options.gaze) {
      intent.gaze = options.gaze;
      intent.gazeUntil = world.now + Math.min(duration, 1400);
    }
    positionLayer.dataset.behavior = name;
    host.dataset.behavior = name;
    return true;
  }

  function glanceToward(x, y, ms = 900) {
    intent.gaze = { x, y };
    intent.gazeUntil = world.now + ms;
  }

  function aimAt(x, y, options = {}) {
    const d = world.diameter;
    const point = {
      x: clamp(x, world.x + world.edge, world.x + world.w - world.edge - d),
      y: clamp(y, world.y + world.edge, world.y + world.h - world.edge - d),
    };
    if (options.avoid !== false) {
      const refined = safePoint(obstacles(), null, point);
      if (refined && Math.hypot(refined.x - point.x, refined.y - point.y) < 190) point.x = refined.x, point.y = refined.y;
    }
    glanceToward(point.x + d / 2, point.y + d / 2);
    // Ignore micro-corrections: resampling the grid on every decision used to
    // retarget by tens of pixels and read as an occasional jump.
    intent.arrivalGaze = null;
    const moved = Math.hypot(point.x - motion.targetX, point.y - motion.targetY);
    if (options.force !== true && moved < 26) return point;
    // Eyes lead, body follows after a short, deliberate delay.
    intent.holdUntil = 0;
    intent.deferUntil = world.now + (options.delay == null ? 340 : options.delay);
    motion.targetX = point.x;
    motion.targetY = point.y;
    return point;
  }

  function holdHere(duration) {
    // Never yank the target back onto the body: that kills in-flight motion and
    // looks like a snap. Just stop issuing new goals for a while.
    intent.holdUntil = world.now + duration;
  }

  function triggerGesture(name, duration) {
    if (quietPearlMotion() || document.hidden || suppressed || userHidden || edgeFlight) return false;
    const defaults = {
      hop: 780, stretch: 1180, tilt: 1650, wiggle: 920,
      nod: 620, startle: 520, lookaround: 2100,
    };
    const ms = duration || defaults[name] || 900;
    gesture = { name, start: world.now, duration: ms, dir: Math.random() < .5 ? -1 : 1 };
    nextGestureAt = world.now + ms + rand(5500, 12500);
    if (!open && !pending && !typing && !voice && !directiveOverride) {
      if (name === 'hop' || name === 'wiggle') setEmotion('happy', Math.min(1800, ms + 400));
      else if (name === 'tilt' || name === 'lookaround') setEmotion('curious', Math.min(2000, ms + 250));
      else if (name === 'startle') setEmotion('surprised', 950);
    }
    return true;
  }

  function sampleGesture(now) {
    const out = { dy: 0, rot: 0, sx: 1, sy: 1, gazeDx: 0, gazeDy: 0 };
    if (!gesture || quietPearlMotion()) return out;
    const p = (now - gesture.start) / gesture.duration;
    if (p >= 1) {
      gesture = null;
      return out;
    }
    if (p < 0) return out;
    const dir = gesture.dir || 1;
    switch (gesture.name) {
      case 'hop': {
        // Two playful light bounces with gentle squash on landing.
        const bounce = Math.abs(Math.sin(p * Math.PI * 2)) * (1 - p * .35);
        out.dy = -bounce * 11.5;
        const squash = Math.sin(p * Math.PI * 4) * .065 * (1 - p * .4);
        out.sx = 1 - squash;
        out.sy = 1 + squash;
        out.rot = dir * Math.sin(p * Math.PI * 2) * 4.5;
        break;
      }
      case 'stretch': {
        // Brief crouch -> tall satisfying stretch -> relaxed settle.
        if (p < .24) {
          const t = Math.sin((p / .24) * Math.PI);
          out.sx = 1 + t * .09;
          out.sy = 1 - t * .09;
          out.dy = t * 2.2;
        } else {
          const t = Math.sin(((p - .24) / .76) * Math.PI);
          out.sx = 1 - t * .075;
          out.sy = 1 + t * .11;
          out.dy = -t * 4.5;
          out.rot = dir * t * 3.5;
        }
        break;
      }
      case 'tilt': {
        // Curious head tilt with hold, then smooth return.
        const env = p < .2 ? p / .2 : p > .78 ? (1 - p) / .22 : 1;
        const smooth = env * env * (3 - 2 * env);
        out.rot = dir * smooth * 13.5;
        out.dy = -smooth * 2.2;
        break;
      }
      case 'wiggle': {
        // Playful side-to-side shimmy.
        const env = Math.sin(p * Math.PI);
        out.rot = Math.sin(p * Math.PI * 4) * 10.5 * env;
        out.dy = -Math.abs(Math.sin(p * Math.PI * 2)) * 3.5 * env;
        break;
      }
      case 'nod': {
        // Two crisp friendly nods.
        const wave = Math.sin(p * Math.PI * 2);
        out.dy = Math.max(0, wave) * 4.5;
        out.sy = 1 - Math.max(0, wave) * .045;
        out.sx = 1 + Math.max(0, wave) * .03;
        out.gazeDy = Math.max(0, wave) * 2.6;
        break;
      }
      case 'startle': {
        // Quick startled hop + tiny shiver.
        const env = Math.exp(-p * 5.2);
        out.dy = -Math.sin(Math.min(1, p * 2.2) * Math.PI) * 9.5;
        out.rot = Math.sin(p * Math.PI * 6) * 8.5 * env;
        out.sx = 1 - env * .06;
        out.sy = 1 + env * .09;
        break;
      }
      case 'lookaround': {
        // Glance left -> right -> slightly up, taking in the room.
        const d = world.diameter;
        if (p < .38) {
          const t = Math.sin((p / .38) * Math.PI);
          out.gazeDx = -dir * t * d * .11;
          out.rot = -dir * t * 6.5;
        } else if (p < .76) {
          const t = Math.sin(((p - .38) / .38) * Math.PI);
          out.gazeDx = dir * t * d * .11;
          out.rot = dir * t * 6.5;
        } else {
          const t = Math.sin(((p - .76) / .24) * Math.PI);
          out.gazeDy = -t * d * .085;
          out.dy = -t * 2;
        }
        break;
      }
    }
    return out;
  }

  function chooseAutonomous() {
    if (document.hidden || suppressed || userHidden || !wanderEnabled) {
      setBehavior('resting', 3000);
      return;
    }
    if (open || pending || typing || voice) {
      setBehavior('interacting', 5000);
      holdHere(2600);
      return;
    }
    const idleFor = Date.now() - lastActivity;
    if (idleFor > sleepAfter) {
      const avoid = obstacles();
      const spot = safePoint(avoid, null, { x: motion.x, y: motion.y }) || { x: motion.x, y: motion.y };
      aimAt(spot.x, spot.y, { delay: 500 });
      setBehavior('sleeping', 10000);
      return;
    }
    if (firstFlight && !signal.scrollPending) {
      firstFlight = false;
      const avoid = obstacles();
      const spot = pickCrossScreenSpot(avoid) || safePoint(avoid, null, {
        x: world.x + world.w * rand(.14, .46) - world.diameter / 2,
        y: world.y + world.h * rand(.18, .55) - world.diameter / 2,
      });
      if (spot && Math.hypot(spot.x - motion.x, spot.y - motion.y) > 55) {
        aimAt(spot.x, spot.y, { delay: 420, avoid: false });
        setBehavior('wandering', 6500);
        intent.nextDecision = world.now + 6500;
        return;
      }
    }
    const reading = readingRegion();
    if (signal.scrollPending && world.now >= signal.scrollSettled + 900) {
      // Scroll just settled: observe the newly entered content and settle nearby.
      signal.scrollPending = false;
      const goal = chooseGoal(.48);
      const spot = goal?.spot || safePoint(obstacles(), reading);
      if (spot) aimAt(spot.x, spot.y, { delay: 540, avoid: false });
      setBehavior('following', rand(5000, 8000));
      return;
    }
    if (reading && Math.random() < .45) {
      // Quiet while reading: only fly out of the way if we currently cover content.
      const avoid = obstacles();
      const d = world.diameter;
      const current = { x: motion.x, y: motion.y, w: d, h: d };
      if (avoid.some((item) => overlap(item, current) > d*d*.18)) {
        const spot = safePoint(avoid, reading, current);
        if (spot) aimAt(spot.x, spot.y, { delay: 540, avoid: false });
      } else holdHere(rand(5000, 7000));
      setBehavior('resting', rand(7500, 11500));
      intent.nextDecision = intent.until;
      return;
    }

    const roll = Math.random();
    const avoid = obstacles();
    const hovered = signal.hover && !isBotNode(signal.hover) ? { box: bounds(signal.hover, 4) } : null;
    const travelling = Math.hypot(motion.vx, motion.vy) > 22
      || Math.hypot(motion.targetX - motion.x, motion.targetY - motion.y) > 45;

    // Still on the way somewhere: let it finish the trip instead of re-aiming.
    if (travelling && world.now >= intent.holdUntil) {
      intent.nextDecision = world.now + DECISION_MS;
      return;
    }

    // Ducked out of the way of a fast pointer: a real reason to move.
    if (world.now - signal.lastPointerAt < 450 && signal.pointerSpeed > 900 && roll < .25) {
      triggerGesture('startle');
      const spot = safePoint(avoid, null, { x: motion.x, y: motion.y });
      if (spot) aimAt(spot.x, spot.y, { delay: 180 });
      setBehavior('avoiding', rand(7000, 11000));
      return;
    }

    // Resting and watching are ends in themselves; they break up the flying.
    if (roll < .36) {
      const look = hovered?.box ? hovered : contentTargets().sort((a, b) => distanceTo(a.box) - distanceTo(b.box))[0];
      if (look?.box) glanceToward(look.box.x + look.box.w / 2, look.box.y + look.box.h / 2, rand(2400, 4000));
      // Re-aim only if the current resting spot no longer sits in free space.
      const spot = safePoint(avoid, null, { x: motion.x, y: motion.y });
      if (spot && Math.hypot(spot.x - motion.x, spot.y - motion.y) > 60) aimAt(spot.x, spot.y, { delay: 700 });
      else {
        holdHere(rand(2600, 5200));
        if (!gesture && Math.random() < .65) {
          const idleGestures = look ? ['tilt', 'lookaround', 'nod'] : ['stretch', 'lookaround', 'wiggle', 'tilt'];
          triggerGesture(idleGestures[Math.floor(Math.random() * idleGestures.length)]);
        }
      }
      setBehavior(look ? 'observing' : 'resting', rand(5500, 10500));
      intent.nextDecision = intent.until;
      return;
    }

    const goal = chooseGoal(Math.random());
    if (!goal) {
      // Nowhere better to be: settle where we are and breathe.
      holdHere(rand(3000, 6000));
      setBehavior('hovering', rand(6000, 12000));
      return;
    }
    aimAt(goal.spot.x, goal.spot.y, { delay: rand(320, 560), avoid: false });
    setBehavior(goal.behavior, goal.hold);
    if (goal.gaze) {
      intent.arrivalGaze = goal.gaze;
    }
    intent.nextDecision = intent.until;
  }

  function releaseDirective() {
    if (!intent.task) return;
    intent.task = null;
    intent.taskUntil = 0;
    intent.suppressWander = false;
    directiveOverride = null;
    expression = null;
    setBehavior('hovering', rand(1400, 2800), { releaseTask: true });
    // No nested arbitrate(): the caller owns the single timer.
  }

  function arbitrate() {
    clearTimeout(timer);
    timer = 0;
    world.now = performance.now();
    const now = Date.now();
    expireChat(now);

    // Expiring low-level state (replies, voice, expressions, sleep, blinks).
    if (pending && pending.until <= now) {
      const request = pending;
      pending = null; // before any awaits, so submit() cannot double-handle it
      request.controller.abort();
      if (streamText.trim()) {
        finishStream(readModelDirective(streamText)?.message || streamText);
        status.textContent = '回复中途超时，已保留收到的部分。';
      } else finishLocalFallback(localReply(request.question), '回复超时，已切回本地导览。');
    }
    if (voice && voice.until <= now) stopVoice('朗读结束。');
    if (expression && expression.until <= now) expression = null;
    if (directiveOverride && directiveOverride.until <= now) directiveOverride = null;
    if (intent.task && intent.taskUntil <= world.now) releaseDirective();
    const asleep = !typing && !pending && !voice && !open && !tour
      && (forcedSleep || now >= lastActivity + sleepAfter);
    const visibleUI = !document.hidden && !suppressed && !userHidden;
    if (asleep || quietPearlMotion() || !visibleUI) {
      blink.end = 0;
      nextSecondBlink = 0;
      nextBlink = now + rand(3000, 8000);
    } else if (!blink.end && now >= nextBlink) {
      blink.end = now + rand(105, 155);
      if (nextSecondBlink) {
        nextSecondBlink = 0;
        nextBlink = now + rand(3000, 8000);
      } else if (Math.random() < .16) {
        nextSecondBlink = now + 270;
        nextBlink = nextSecondBlink;
      } else nextBlink = now + rand(3000, 8000);
    } else if (blink.end && now >= blink.end) blink.end = 0;
    positionLayer.toggleAttribute('data-blink', Boolean(blink.end));
    emotion = voice?.started ? 'speaking'
      : asleep ? 'sleeping'
      : directiveOverride ? directiveOverride.name
      : pending ? 'thinking'
      : typing ? 'listening'
      : expression ? expression.name
      : 'idle';
    if (positionLayer.dataset.emotion !== emotion) positionLayer.dataset.emotion = emotion;
    positionLayer.toggleAttribute('data-world-paused', !visibleUI);
    host.dataset.emotion = emotion;
    signal.reading = Boolean(readingRegion()) || typing;
    // Input/scroll quiet windows are merged into decision scheduling, not a permanent lock.
    const quiet = typing || signal.focus && signal.focus.matches('input, textarea, select, [contenteditable="true"]')
      || (Number.isFinite(signal.quietUntil) && world.now < signal.quietUntil);

    // An edge flight is low priority: let reading, chat and explicit tasks interrupt it.
    if (edgeFlight && (intent.task || tour || open || pending || typing || voice || !visibleUI ||
      !wanderEnabled || asleep || quiet || (signal.scrollPending && world.now - signal.scrollSettled < 900))) {
      cancelEdgeFlight();
    }
    // One place resolves behavior priority: task > chat/tour > sleep > idle.
    if (intent.task && intent.behavior !== intent.task.behavior) {
      setBehavior(intent.task.behavior, Math.max(0, intent.taskUntil - world.now), { task: intent.task });
    } else if (tour) {
      if (intent.behavior !== 'guiding') setBehavior('guiding', 4000);
      intent.nextDecision = world.now + 4000;
    } else if (open || pending || typing || voice) {
      if (intent.behavior !== 'interacting') {
        setBehavior('interacting', 5000);
        holdHere(Infinity);
      }
      intent.nextDecision = world.now + 5000;
    } else if (suppressed || userHidden || document.hidden || (!wanderEnabled && !asleep)) {
      if (intent.behavior !== 'resting') setBehavior('resting', 3000);
      intent.nextDecision = world.now + 3000;
    } else if (asleep) {
      if (intent.behavior !== 'sleeping') {
        const spot = safePoint(obstacles(), null, { x: motion.x, y: motion.y });
        if (spot) aimAt(spot.x, spot.y, { delay: 500 });
        setBehavior('sleeping', 10000);
      }
      intent.nextDecision = world.now + 10000;
    } else if (edgeFlight) {
      intent.nextDecision = world.now + 1600;
    } else if (quiet || (signal.scrollPending && world.now < signal.scrollSettled + 900)) {
      // Hold the current intention; the decision already scored away from text/inputs.
      intent.nextDecision = Math.max(intent.nextDecision, world.now + 300, signal.scrollSettled + 900,
        Number.isFinite(signal.quietUntil) ? signal.quietUntil : 0);
    } else if (!firstFlight && !signal.scrollPending && world.now >= nextEdgeAt) {
      if (!startEdgeFlight()) {
        nextEdgeAt = world.now + rand(5500, 9500);
        chooseAutonomous();
      }
    } else if (world.now >= intent.nextDecision
      || (signal.scrollPending && world.now >= signal.scrollSettled + 900 && intent.behavior !== 'guiding')) {
      chooseAutonomous();
    } else if (!gesture && !asleep && !edgeFlight && !open && world.now >= nextGestureAt
      && Math.hypot(motion.vx, motion.vy) < 18) {
      const pool = ['stretch', 'tilt', 'lookaround', 'wiggle', 'hop'];
      triggerGesture(pool[Math.floor(Math.random() * pool.length)]);
    }

    send.disabled = Boolean(pending);
    find('.bot-tour-read').textContent = voice ? '停止朗读' : '朗读讲解';

    const nextThinkingFrame = syncThinking(now);
    const deadlines = [pending && pending.until, voice && voice.until, nextThinkingFrame, chatExpires,
      expression && expression.until, directiveOverride && directiveOverride.until,
      blink.end || nextBlink, lastActivity + sleepAfter];
    const wallDeadlines = deadlines.filter((value) => Number.isFinite(value) && value > now);
    const stateDelay = Math.max(0, intent.nextDecision - world.now);
    const quietDelay = signal.quietUntil > world.now ? signal.quietUntil - world.now : Infinity;
    // All wall-clock deadlines and all intent deadlines are arbitrated by this one timer.
    const scrollDelay = signal.scrollPending && signal.scrollSettled + 900 > world.now ? signal.scrollSettled + 900 - world.now : Infinity;
    const edgeDelay = nextEdgeAt > world.now ? nextEdgeAt - world.now : Infinity;
    const nextDelay = Math.min(2000, stateDelay, quietDelay, scrollDelay, edgeDelay,
      wallDeadlines.length ? Math.min.apply(null, wallDeadlines) - now : 2000);
    timer = setTimeout(arbitrate, Math.max(40, nextDelay));
  }

  /* An occasional side quest: look out past a quiet boundary, push, then recoil. */
  function startEdgeFlight() {
    const { x, y, w, h, edge, diameter: d } = world;
    if (Math.min(w, h) < d * 2.7 || open || edgeFlight) return false;
    const left = x + edge, right = x + w - d - edge, top = y + edge, bottom = y + h - d - edge;
    const sideGroups = [
      { name: 'left', nx: -1, ny: 0 }, { name: 'right', nx: 1, ny: 0 },
      { name: 'top', nx: 0, ny: -1 }, { name: 'bottom', nx: 0, ny: 1 },
    ];
    // Scores sample live content. Avoid corners and any landing spot with a control in the way.
    const avoid = obstacles();
    let best = null;
    for (const side of sideGroups) {
      for (const fraction of [.31, .5, .69]) {
        const horizontal = Boolean(side.nx);
        const along = fraction + rand(-.055, .055);
        const px = horizontal ? (side.nx < 0 ? left : right) : left + (right - left) * along;
        const py = horizontal ? top + (bottom - top) * along : (side.ny < 0 ? top : bottom);
        const retreat = Math.min(d * 1.06, (horizontal ? w : h) * .26);
        const landing = { x: px - side.nx * retreat, y: py - side.ny * retreat };
        const approachBox = { x: px - 3, y: py - 3, w: d + 6, h: d + 6 };
        const returnBox = { x: landing.x - 3, y: landing.y - 3, w: d + 6, h: d + 6 };
        if (avoid.some((item) => item.weight >= 4 &&
          (overlap(item, approachBox) > d*d*.26 || overlap(item, returnBox) > d*d*.36))) continue;
        const score = scorePoint(px, py, avoid) + scorePoint(landing.x, landing.y, avoid) * .45
          + rand(0, 4) - (side.name === lastEdge ? 6 : 0);
        if (Number.isFinite(score) && (!best || score > best.score)) best = { ...side, px, py, landing, score };
      }
    }
    if (!best) return false;
    lastEdge = best.name;
    nextEdgeAt = world.now + rand(30000, 56000);
    const travelMs = Math.hypot(motion.x - best.px, motion.y - best.py) / (quietPearlMotion() ? 72 : 110) * 1000;
    edgeFlight = { ...best, phase: 'approach', at: world.now, approachLimit: Math.max(12500, travelMs + 3000) };
    positionLayer.dataset.edgeFlight = 'approach';
    aimAt(best.px, best.py, { force: true, avoid: false, delay: 235 });
    setBehavior('wandering', 14500);
    setEmotion('curious', 1150);
    return true;
  }

  function cancelEdgeFlight(keepTarget = false) {
    if (!edgeFlight) return;
    edgeFlight = null;
    delete positionLayer.dataset.edgeFlight;
    if (!keepTarget) {
      motion.targetX = motion.x;
      motion.targetY = motion.y;
      intent.deferUntil = 0;
    }
    intent.nextDecision = world.now + 2200;
  }

  function updateEdgeFlight(dt, speedNow) {
    let desired = 0;
    let squeeze = 0;
    const flight = edgeFlight;
    if (flight) {
      const d = world.diameter;
      const elapsed = world.now - flight.at;
      if (flight.phase === 'approach' && Math.hypot(motion.x - flight.px, motion.y - flight.py) < 3 && speedNow < 14) {
        flight.phase = 'push';
        flight.at = world.now;
        positionLayer.dataset.edgeFlight = flight.phase;
      } else if (flight.phase === 'approach' && elapsed > flight.approachLimit) {
        cancelEdgeFlight();
      } else if (flight.phase === 'push') {
        const p = clamp(elapsed / 510, 0, 1);
        const depth = world.edge + Math.min(d * (quietPearlMotion() ? .13 : .29), Math.min(world.w, world.h) * .062);
        desired = depth * (p * p * (3 - 2 * p));
        squeeze = p * p * .095;
        if (p >= 1) {
          flight.phase = 'rebound';
          flight.at = world.now;
          flight.depth = depth;
          positionLayer.dataset.edgeFlight = flight.phase;
          aimAt(flight.landing.x, flight.landing.y, { force: true, avoid: false, delay: 0 });
          const kick = quietPearlMotion() ? 58 : 145;
          motion.vx = -flight.nx * kick;
          motion.vy = -flight.ny * kick;
          setEmotion('surprised', 940);
        }
      } else if (flight.phase === 'rebound') {
        const p = clamp(elapsed / (quietPearlMotion() ? 420 : 270), 0, 1);
        desired = flight.depth * (1 - p) ** 2;
        squeeze = .095 * Math.exp(-8 * p) * Math.cos(6 * p);
        if (p >= 1 && (Math.hypot(motion.x - motion.targetX, motion.y - motion.targetY) < 4 || elapsed > 2100)) {
          cancelEdgeFlight(true);
          setBehavior('hovering', 3000);
        }
      }
    }
    const nx = edgeFlight?.nx || 0, ny = edgeFlight?.ny || 0;
    const ease = edgeFlight ? 1 : 1 - Math.exp(-dt * 18);
    edgeShift.x += (desired * nx - edgeShift.x) * ease;
    edgeShift.y += (desired * ny - edgeShift.y) * ease;
    return { nx, ny, squeeze: quietPearlMotion() ? 0 : squeeze };
  }

  /* ---------- rAF motion engine ---------- */

  function update(dt) {
    const d = world.diameter;
    // Spring/damping with substeps keeps the integration stable at any refresh rate.
    const spring = intent.behavior === 'sleeping' ? 3.4 : 7;
    const damping = intent.behavior === 'sleeping' ? 6 : 4.4;
    const speed = intent.behavior === 'sleeping' ? 44
      : quietPearlMotion() ? Math.min(106, Math.max(75, Math.max(world.w, world.h) * .095))
      : intent.behavior === 'guiding' ? 200 : 145;
    const steps = Math.max(1, Math.ceil(dt * 120));
    const step = dt / steps;
    // Holding keeps the body settled; only a new intent may change the target.
    const deferred = world.now < intent.deferUntil || world.now < intent.holdUntil;
    for (let i = 0; i < steps; i++) {
      const tx = deferred ? motion.x : motion.targetX;
      const ty = deferred ? motion.y : motion.targetY;
      motion.vx += ((tx - motion.x) * spring - motion.vx * damping) * step;
      motion.vy += ((ty - motion.y) * spring - motion.vy * damping) * step;
      const magnitude = Math.hypot(motion.vx, motion.vy);
      if (magnitude > speed) {
        motion.vx *= speed / magnitude;
        motion.vy *= speed / magnitude;
      }
      motion.x += motion.vx * step;
      motion.y += motion.vy * step;
    }
    if (!deferred && Math.hypot(motion.targetX - motion.x, motion.targetY - motion.y) < .55
      && Math.hypot(motion.vx, motion.vy) < 3) {
      const wasMoving = Math.hypot(motion.targetX - motion.x, motion.targetY - motion.y) > .08 || Math.hypot(motion.vx, motion.vy) > .4;
      motion.x = motion.targetX;
      motion.y = motion.targetY;
      motion.vx = motion.vy = 0;
      if (intent.arrivalGaze) {
        glanceToward(intent.arrivalGaze.x, intent.arrivalGaze.y, 3200);
        intent.arrivalGaze = null;
      }
      if (wasMoving && !gesture && !edgeFlight && !open && Math.random() < .48) {
        const arriveGestures = ['hop', 'tilt', 'wiggle', 'lookaround'];
        triggerGesture(arriveGestures[Math.floor(Math.random() * arriveGestures.length)]);
      }
    }
    motion.x = clamp(motion.x, world.x + world.edge, Math.max(world.x + world.edge, world.x + world.w - world.edge - d));
    motion.y = clamp(motion.y, world.y + world.edge, Math.max(world.y + world.edge, world.y + world.h - world.edge - d));
    motion.targetX = clamp(motion.targetX, world.x + world.edge, Math.max(world.x + world.edge, world.x + world.w - world.edge - d));
    motion.targetY = clamp(motion.targetY, world.y + world.edge, Math.max(world.y + world.edge, world.y + world.h - world.edge - d));
    const speedNow = Math.hypot(motion.vx, motion.vy);
    const { nx, ny, squeeze } = updateEdgeFlight(dt, speedNow);
    positionLayer.style.transform = `translate3d(${(motion.x + edgeShift.x).toFixed(2)}px, ${(motion.y + edgeShift.y).toFixed(2)}px, 0)`;
    const stretch = Math.min(speedNow / 160, 1);
    const age = (world.now - pressAt) / 1000;
    const recoil = age < .55 ? .058 * Math.sin(age * 22) * Math.exp(-age * 7) : 0;
    let level = 0;
    if (voice?.started && !voice.utterance) {
      if (voice.node) {
        const { analyser, samples } = voice.node;
        analyser.getByteTimeDomainData(samples);
        let sum = 0;
        for (const n of samples) sum += ((n - 128) / 128) ** 2;
        level = Math.min(1, Math.max(0, Math.sqrt(sum / samples.length) - .008) * 5);
      } else level = .15;
    } else if (voice?.started) {
      // SpeechSynthesis does not expose a MediaStream. Word events drive a short accent.
      level = .1 + .55 * Math.exp(-Math.max(0, world.now - voice.boundaryAt) / 110);
    }
    voiceLevel = voice?.started ? voiceLevel + (level - voiceLevel) * (1 - Math.exp(-dt * 13)) : 0;
    const drift = signal.scrollGlanceUntil > world.now
      ? signal.scrollDir * 1.5 * clamp((signal.scrollGlanceUntil - world.now) / 420, 0, 1) : 0;
    const g = sampleGesture(world.now);
    const tilt = clamp(motion.vx / 135, -1, 1) * 5 + g.rot;
    const axis = speedNow > 5 ? Math.atan2(motion.vy, motion.vx) : 0;
    const c = Math.cos(axis), v = Math.sin(axis), k = stretch * .030, q = stretch * -.014;
    const a = (1 + c*c*k + v*v*q + recoil*.45 - nx*nx*squeeze + ny*ny*squeeze*.42) * g.sx;
    const b = c*v*(k-q);
    const e = (1 + v*v*k + c*c*q - recoil + voiceLevel*.012 - ny*ny*squeeze + nx*nx*squeeze*.42) * g.sy;
    motionLayer.style.transform = `translateY(${(drift + g.dy).toFixed(2)}px) rotate(${tilt.toFixed(2)}deg) matrix(${a},${b},${b},${e},0,0)`;
    bodyLayer.style.setProperty('--voice', voiceLevel.toFixed(3));

    const cx = motion.x + d / 2, cy = motion.y + d / 2;
    let gx = 0, gy = 0;
    if (emotion !== 'sleeping') {
      const tourBox = tourFlight?.gaze;
      const moving = world.now < intent.deferUntil || speedNow > 24;
      const userBox = !moving && signal.clicked && world.now - signal.clickedAt < 1800
        ? signal.clickedPoint : null;
      const recent = world.now - signal.lastPointerAt < 1450;
      const look = (edgeFlight && edgeFlight.phase !== 'rebound' ? { x: cx + nx * 100, y: cy + ny * 100 } : null)
        || tourBox
        || (emotion === 'thinking' ? { x: cx + 46, y: cy - 50 } : null)
        || (moving ? { x: motion.targetX + d / 2, y: motion.targetY + d / 2 } : null)
        || userBox
        || (signal.scrollGlanceUntil > world.now ? { x: cx, y: cy + signal.scrollDir * 120 } : null)
        || ((recent || open) && signal.pointer)
        || (intent.gazeUntil > world.now && intent.gaze);
      if (look) {
        const dist = Math.max(30, Math.hypot(look.x - cx, look.y - cy));
        gx = (look.x - cx) / dist * d * .115;
        gy = (look.y - cy) / dist * d * .115;
      }
      if (g.gazeDx || g.gazeDy) {
        gx = clamp(gx * .35 + g.gazeDx, -d * .135, d * .135);
        gy = clamp(gy * .35 + g.gazeDy, -d * .135, d * .135);
      }
    }
    eyes.tx = gx;
    eyes.ty = gy;
    const ease = 1 - Math.exp(-dt * 8);
    eyes.x += (eyes.tx - eyes.x) * ease;
    eyes.y += (eyes.ty - eyes.y) * ease;
    face.style.setProperty('--gaze-x', eyes.x.toFixed(2) + 'px');
    face.style.setProperty('--gaze-y', eyes.y.toFixed(2) + 'px');
  }

  function tick(now) {
    frame = 0;
    if (!ready || document.hidden || userHidden || suppressed) { lastFrame = 0; return; }
    // Substeps also cover slower mobile rAF ticks without slowing the spring's clock.
    const dt = lastFrame ? clamp((now - lastFrame) / 1000, 0, .064) : 1 / 60;
    lastFrame = now;
    world.now = now;
    if (needsLayout) {
      layout(false);
      needsLayout = false;
    }
    updateTour(now);
    update(dt);
    if (open) {
      if (shadow.activeElement === input && !quietPearlMotion()) {
        // Reuse the companion clock so mobile WebKit also paints each rotation.
        const period = motions.matches ? 8000 : 4000;
        const angle = (now % period) / period;
        inputGlow.style.transform = `translate(-50%, -50%) rotate(${angle}turn)`;
      }
      placeBubble();
    }
    frame = requestAnimationFrame(tick);
  }

  function scheduleFrame(layoutOnly = false) {
    needsLayout = needsLayout || layoutOnly;
    if (!ready || frame || document.hidden || userHidden || suppressed) return;
    frame = requestAnimationFrame(tick);
  }

  /* ---------- layout / sensing ---------- */

  function layout(initial = false) {
    const view = viewport();
    if (!view.w || !view.h) return;
    const old = { x: world.x, y: world.y, w: world.w, h: world.h, diameter: world.diameter };
    world.x = view.x;
    world.y = view.y;
    world.w = view.w;
    world.h = view.h;
    world.edge = Math.min(8, view.w / 8, view.h / 8);
    world.diameter = Math.min(size, view.w - 2 * world.edge, view.h - 2 * world.edge);
    const d = world.diameter;
    positionLayer.style.setProperty('--diameter', d + 'px');
    host.dataset.diameter = String(d);
    if (initial) {
      const saved = readStorage('sessionStorage', 'pearl:position');
      const resume = saved && Number.isFinite(saved.x) && Number.isFinite(saved.y);
      motion.x = motion.targetX = resume
        ? clamp(view.x + saved.x * view.w - d / 2, view.x + world.edge, view.x + view.w - d - world.edge)
        : Math.max(view.x + world.edge, view.x + view.w - d - inset);
      motion.y = motion.targetY = resume
        ? clamp(view.y + saved.y * view.h - d / 2, view.y + world.edge, view.y + view.h - d - world.edge)
        : Math.max(view.y + world.edge, view.y + view.h - d - inset);
      firstFlight = !resume;
      if (quietPearlMotion()) {
        const spot = safePoint(obstacles(), null, { x: motion.x, y: motion.y });
        if (spot) { motion.x = motion.targetX = spot.x; motion.y = motion.targetY = spot.y; }
      }
      motion.vx = motion.vy = 0;
      positionLayer.style.transform = `translate3d(${motion.x}px, ${motion.y}px, 0)`;
      signal.scrollY = window.scrollY;
    } else if (old.w !== view.w || old.h !== view.h || old.x !== view.x || old.y !== view.y) {
      cancelEdgeFlight();
      edgeShift.x = edgeShift.y = 0;
      const maxX = view.x + view.w - world.edge - d, maxY = view.y + view.h - world.edge - d;
      motion.x = clamp(motion.x, view.x + world.edge, maxX);
      motion.y = clamp(motion.y, view.y + world.edge, maxY);
      motion.targetX = clamp(motion.targetX, view.x + world.edge, maxX);
      motion.targetY = clamp(motion.targetY, view.y + world.edge, maxY);
    }

    if (open) {
      panel.style.setProperty('--panel-width', Math.max(0, view.w - 2 * world.edge) + 'px');
      panel.style.setProperty('--panel-height', Math.max(96, Math.min(340, view.h - 2 * world.edge - (view.w < 540 && view.h > 240 ? d + 16 : 0))) + 'px');
      panelSize = { w: panel.offsetWidth, h: panel.offsetHeight };
      placeBubble();
    }
    // The chat balloon needs room; bias the next autonomous decision away from it.
    if (!initial && (old.w !== world.w || old.h !== world.h)) {
      intent.nextDecision = Math.min(intent.nextDecision, world.now + 500);
    }
  }

  function placeBubble() {
    const { w, h } = panelSize;
    if (!w || !h) return;
    const d = world.diameter, m = world.edge, gap = 12;
    const left = world.x + m, top = world.y + m;
    const right = world.x + world.w - m, bottom = world.y + world.h - m;
    const cx = motion.x + d / 2, cy = motion.y + d / 2;
    const sides = [
      ['left', motion.x - w - gap, cy - h / 2, motion.x - left - w - gap],
      ['right', motion.x + d + gap, cy - h / 2, right - motion.x - d - w - gap],
      ['above', cx - w / 2, motion.y - h - gap, motion.y - top - h - gap],
      ['below', cx - w / 2, motion.y + d + gap, bottom - motion.y - d - h - gap],
    ];
    const old = sides.find(([side]) => side === panelSide);
    const pick = old && old[3] >= -4 ? old : sides.reduce((a, b) => b[3] > a[3] ? b : a);
    panelSide = pick[0];
    const x = clamp(pick[1], left, Math.max(left, right - w));
    let y = clamp(pick[2], top, Math.max(top, bottom - h));
    // When the mobile keyboard leaves too little space, keep the composer in view.
    if (world.h < 260 && typing) y = Math.max(top, bottom - h);
    panel.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`;
    panel.style.setProperty('--bubble-origin', `${clamp(cx - x, 0, w)}px ${clamp(cy - y, 0, h)}px`);
  }

  function watchContent(root) {
    if (!intersectionObserver) return;
    if (!root || root === host || (root instanceof Element && isBotNode(root))) return;
    const nodes = root instanceof Element && root.matches(watchedSelector) ? [root] : [];
    if (root instanceof Element || root instanceof Document) {
      for (const node of root.querySelectorAll(watchedSelector)) nodes.push(node);
    }
    for (const node of nodes) {
      if (isBotNode(node) || rectCache.has(node)) continue;
      rectCache.set(node, true);
      intersectionObserver.observe(node);
    }
  }

  function observeRoute() {
    if (!window.MutationObserver) return;
    // SPA route/content swaps should be sensed, not used to recreate Pearl.
    routeObserver = new MutationObserver((records) => {
      let changed = false;
      for (const record of records) {
        for (const node of record.removedNodes) {
          if (!intersectionObserver || !(node instanceof Element) || node.isConnected || isBotNode(node)) continue;
          const stale = [node, ...node.querySelectorAll(watchedSelector)];
          for (const item of stale) {
            if (item.isConnected || !rectCache.has(item)) continue;
            visible.delete(item);
            rectCache.delete(item);
            intersectionObserver.unobserve(item);
          }
        }
        for (const node of record.addedNodes) {
          if (!(node instanceof Element) || isBotNode(node)) continue;
          watchContent(node);
          changed = true;
        }
      }
      if (location.href !== signal.route) {
        signal.route = location.href;
        changed = true;
      }
      if (changed) {
        signal.quietUntil = world.now + 2200;
        intent.nextDecision = Math.min(intent.nextDecision, world.now + 2200);
        scheduleFrame();
      }
    });
    routeObserver.observe(document.body, { childList: true, subtree: true });
  }

  /* ---------- AstrBot bridge (IPv6 -> Direct API w/ password -> Tailscale) ---------- */

  function createAstrBotTransport() {
    const ipv6Endpoint = 'https://nav.classdisk.dynv6.net:9443/api/chat';
    const tailscaleEndpoint = 'https://finch-server.tail36ef08.ts.net/api/chat';
    const directConfigUrl = new URL('pearl-direct.json', script.src).href;
    const directStorageKey = 'pearl:direct_unlock_v1';
    const directSystemPrompt = [
      '你叫 Pearl，是 Finch 个人网站（finch.xn--0iv.gay / finch0714.github.io）上的珍珠白悬浮球。你陪访客逛站，也可以自然闲聊。',
      '默认用简短、友好、自然口语化的中文回复，随访客语言切换；不要像刻板客服，也不要长篇大论。',
      '回复站内页面时，请使用 Markdown 超链接（例如 `[博客](./blog.html)`），方便访客直接点击跳转。',
      '站主信息（公开）：Finch（GitHub @Finch0714），安徽合肥高中生，喜欢学习、影视、游戏和折腾 IT，家里有一台运行 Armbian 的 Phicomm N1 小主机承载家庭服务器状态、访客统计、私密信件等服务。',
      '站点架构：纯原生 HTML/CSS/JS 静态前端托管在 GitHub Pages，自托管精简字体，全站统一暗色炭黑薄荷绿风格；Pearl 以原生 Shadow DOM 自由全屏漫游，带视线追踪与拟人小动作。',
      '公开页面与链接：',
      '- [网站入口](./index.html)：Irrelevant Guest 入口页',
      '- [主页](./home.html)：个人简介、联系方式与全部功能入口',
      '- [关于本站](./about.html)：磨砂玻璃风格站点信息与致谢名单',
      '- [博客](./blog.html)：双栏终端风博客，支持归档检索与实时正文阅读',
      '- [更新日志](./changelog.html)：站点主要功能更新与修复记录',
      '- [Steam 游戏库](./steaminfo.html)：Finch 的 Steam 游戏与游玩时长展示',
      '- [MC 智能查询](./mcquery.html)：Minecraft 正版玩家与皮肤查询',
      '- [家庭服务器](./status.html)：Phicomm N1 主机状态、温度与服务监控',
      '- [访客统计](./stats.html)：站点访问量、趋势与来源统计',
      '- [点击速度测试](./cps.html) / [反应速度测试](./reactiontest.html)：手速与反应力小测试',
      '- [夯到拉排行](./rank.html) / [抽大奖](./luckydraw.html)：趣味排行与抽奖小工具',
      '- [私密信件](./letter.html)：受密码保护的私人信件页',
      '规则：只回答公开信息，绝不猜测、提示或试图破解私密信件密码；不确定的事实直接说不确定，不要编造。',
    ].join('\n');

    const directState = { config: null, apiKey: null, skipped: false };

    function loadSavedDirectKey(ct) {
      const saved = readStorage('localStorage', directStorageKey);
      if (saved && saved.ct === ct && typeof saved.apiKey === 'string' && saved.apiKey) {
        directState.apiKey = saved.apiKey;
        return saved.apiKey;
      }
      return null;
    }

    function saveDirectKey(ct, apiKey) {
      saveStorage('localStorage', directStorageKey, { ct, apiKey, at: Date.now() });
    }

    function b64ToBytes(str) {
      const bin = atob(str);
      const out = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
      return out;
    }

    async function loadDirectConfig(signal) {
      if (directState.config) return directState.config;
      const res = await fetch(directConfigUrl, { cache: 'default', signal });
      if (!res.ok) throw new Error('Direct config unavailable');
      directState.config = await res.json();
      return directState.config;
    }

    async function unlockDirectKey(passphrase, signal) {
      if (!window.crypto?.subtle) throw new Error('WebCrypto unavailable');
      const cfg = await loadDirectConfig(signal);
      const enc = new TextEncoder();
      const keyMat = await window.crypto.subtle.importKey('raw', enc.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
      const aesKey = await window.crypto.subtle.deriveKey(
        { name: 'PBKDF2', salt: b64ToBytes(cfg.salt), iterations: cfg.iterations || 310000, hash: 'SHA-256' },
        keyMat,
        { name: 'AES-GCM', length: 256 },
        false,
        ['decrypt'],
      );
      const pt = await window.crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: b64ToBytes(cfg.iv) },
        aesKey,
        b64ToBytes(cfg.ct),
      );
      const parsed = JSON.parse(new TextDecoder().decode(pt));
      if (!parsed || typeof parsed.apiKey !== 'string' || !parsed.apiKey) throw new Error('Invalid key payload');
      directState.apiKey = parsed.apiKey;
      saveDirectKey(cfg.ct, parsed.apiKey);
      return directState.apiKey;
    }

    function requestDirectUnlock(abortSignal, onAuthWait) {
      return new Promise((resolve, reject) => {
        if (abortSignal.aborted) { reject(new DOMException('Chat cancelled', 'AbortError')); return; }
        if (typeof onAuthWait === 'function') onAuthWait(true);
        let settled = false;
        const cleanup = () => {
          authForm.hidden = true;
          footer.hidden = false;
          authError.hidden = true;
          authError.textContent = '';
          authInput.value = '';
          authSubmit.disabled = false;
          authForm.removeEventListener('submit', onSubmit);
          authSkip.removeEventListener('click', onSkip);
          abortSignal.removeEventListener('abort', onAbort);
          if (typeof onAuthWait === 'function') onAuthWait(false);
        };
        const finish = (outcome) => {
          if (settled) return;
          settled = true;
          cleanup();
          resolve(outcome);
        };
        const onAbort = () => {
          if (settled) return;
          settled = true;
          cleanup();
          reject(new DOMException('Chat cancelled', 'AbortError'));
        };
        const onSkip = () => finish('skip');
        const onSubmit = async (ev) => {
          ev.preventDefault();
          const pw = authInput.value.trim();
          if (!pw) {
            authError.textContent = '请输入站主姓名小写首字母进行验证';
            authError.hidden = false;
            authInput.focus();
            return;
          }
          authSubmit.disabled = true;
          authError.hidden = true;
          try {
            await unlockDirectKey(pw, abortSignal);
            finish('unlocked');
          } catch (err) {
            if (abortSignal.aborted) { onAbort(); return; }
            authSubmit.disabled = false;
            authError.textContent = '验证失败，请重试';
            authError.hidden = false;
            authInput.select();
            authInput.focus();
          }
        };

        authError.hidden = true;
        authError.textContent = '';
        authInput.value = '';
        footer.hidden = true;
        authForm.hidden = false;
        authForm.addEventListener('submit', onSubmit);
        authSkip.addEventListener('click', onSkip);
        abortSignal.addEventListener('abort', onAbort, { once: true });
        requestAnimationFrame(() => { if (!authForm.hidden) authInput.focus({ preventScroll: true }); });
      });
    }

    async function readSseStream(response, { abortSignal, onDelta, onEmotion }) {
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let data = [];
      let buffer = '';
      let emitted = false;

      function readLine(line) {
        if (line !== '') {
          if (line === 'data') data.push('');
          else if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''));
          return false;
        }
        if (!data.length) return false;
        const payload = data.join('\n');
        data = [];
        if (!payload.trim()) return false;
        if (payload.trim() === '[DONE]') return true;
        const frame = JSON.parse(payload);
        if (frame?.error) throw new Error('Chat stream reported an error');
        const delta = typeof frame?.delta === 'string' ? frame.delta : frame?.choices?.[0]?.delta?.content;
        if (typeof delta === 'string' && delta) { emitted = true; onDelta(delta); }
        if (typeof frame?.emotion === 'string' && typeof onEmotion === 'function') onEmotion(frame.emotion);
        return frame?.done === true;
      }

      try {
        while (!abortSignal.aborted) {
          const { done, value } = await reader.read();
          if (abortSignal.aborted) break;
          buffer += done ? decoder.decode() : decoder.decode(value, { stream: true });
          let cursor = 0;
          const newline = /\r\n|\n|\r/g;
          let match;
          while ((match = newline.exec(buffer))) {
            // A trailing CR may belong to a CRLF split across reads.
            if (!done && match[0] === '\r' && newline.lastIndex === buffer.length) break;
            if (readLine(buffer.slice(cursor, match.index))) return;
            cursor = newline.lastIndex;
          }
          buffer = buffer.slice(cursor);
          if (done) {
            if ((buffer && readLine(buffer)) || readLine('')) return;
            if (emitted) return { interrupted: true };
            break;
          }
          // Bound a malformed event without affecting ordinary chunked responses.
          if (buffer.length > 131072 || data.length > 1024) throw new Error('Chat frame too large');
        }
        if (abortSignal.aborted) throw new DOMException('Chat cancelled', 'AbortError');
        throw new Error('Chat stream ended before completion');
      } finally {
        reader.cancel().catch(() => {});
        reader.releaseLock();
      }
    }

    async function sendViaAstrBot(endpoint, message, { signal: abortSignal, onDelta, onEmotion }) {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
        body: JSON.stringify({ message }),
        signal: abortSignal,
      });
      const contentType = response.headers.get('Content-Type') || '';
      if (response.ok && /^application\/json(?:\s*;|$)/i.test(contentType)) {
        const result = await response.json();
        const text = [result?.reply, result?.text, result?.message].find((value) => typeof value === 'string');
        if (text?.trim()) return text;
        throw new Error('Empty chat response');
      }
      if (!response.ok || !/^text\/event-stream(?:\s*;|$)/i.test(contentType) || !response.body) {
        if (response.body) response.body.cancel().catch(() => {});
        const error = new Error('Chat response unavailable');
        error.status = response.status;
        throw error;
      }
      return readSseStream(response, { abortSignal, onDelta, onEmotion });
    }

    async function sendViaDirectApi(message, { signal: abortSignal, history, onDelta, onEmotion }) {
      const cfg = await loadDirectConfig(abortSignal);
      const endpoint = String(cfg.apiBase || '').replace(/\/+$/, '') + '/chat/completions';
      const recent = Array.isArray(history) ? history.slice(-10) : [];
      const messages = [
        { role: 'system', content: directSystemPrompt },
        ...recent.map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: String(m.text || '') })),
        { role: 'user', content: message },
      ];
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream',
          Authorization: 'Bearer ' + directState.apiKey,
        },
        body: JSON.stringify({ model: cfg.model, messages, stream: true }),
        signal: abortSignal,
      });
      const contentType = response.headers.get('Content-Type') || '';
      if (response.ok && /^application\/json(?:\s*;|$)/i.test(contentType)) {
        const result = await response.json();
        const text = result?.choices?.[0]?.message?.content;
        if (typeof text === 'string' && text.trim()) return text;
        throw new Error('Empty direct response');
      }
      if (!response.ok || !/^text\/event-stream(?:\s*;|$)/i.test(contentType) || !response.body) {
        if (response.body) response.body.cancel().catch(() => {});
        const error = new Error('Direct API unavailable');
        error.status = response.status;
        throw error;
      }
      return readSseStream(response, { abortSignal, onDelta, onEmotion });
    }

    async function sendMessage(message, opts) {
      const { signal: abortSignal, onAuthWait } = opts;
      if (!window.crypto?.subtle) throw new Error('WebCrypto unavailable');

      if (!directState.apiKey) {
        const cfg = await loadDirectConfig(abortSignal);
        loadSavedDirectKey(cfg.ct);
      }
      if (!directState.apiKey) {
        const outcome = await requestDirectUnlock(abortSignal, onAuthWait);
        if (outcome !== 'unlocked' || !directState.apiKey) {
          throw new DOMException('Chat cancelled', 'AbortError');
        }
      }
      return sendViaDirectApi(message, opts);
    }

    return { sendMessage };
  }

  /* ---------- existing chat / tour / TTS features (renamed to Pearl) ---------- */

  function activity() {
    const now = Date.now();
    const wasSleeping = emotion === 'sleeping' || intent.behavior === 'sleeping';
    lastActivity = now;
    if (expression && expression.name === 'sleeping') expression = null;
    if (wasSleeping) {
      intent.nextDecision = world.now + rand(500, 1400);
      intent.hold = 0;
      intent.holdUntil = 0;
    }
    if (wasSleeping || !timer) arbitrate();
  }

  function setEmotion(name, duration = 1800) {
    if (!emotions.includes(name) || (name === 'speaking' && !voice?.started)) return false;
    activity();
    expression = name === 'idle' ? null : {
      name,
      until: name === 'sleeping' ? Infinity : Date.now() + (Number.isFinite(duration) ? Math.max(0, duration) : 1800),
    };
    arbitrate();
    return true;
  }

  function catalogEntry(file) {
    const entry = publicPages[file];
    const features = Array.isArray(window.SITE_FEATURES) ? window.SITE_FEATURES : [];
    const feature = features.find((item) => item && !item.hide && !item.external && item.url === './' + file);
    return {
      file,
      title: feature && typeof feature.title === 'string' ? feature.title : entry[0],
      text: feature && typeof feature.desc === 'string' ? feature.desc : '',
    };
  }

  function linkFor(file) {
    return new URL(file, siteRoot).href;
  }

  function localReply(question) {
    const files = Object.keys(publicPages);
    if (/^(\u4F60\u597D|\u55E8|hi|hello)[!\uFF01\u3002\s]*$/i.test(question)) {
      return { text: '你好！可以问我站内功能在哪里。', links: [] };
    }
    const matches = files.filter((file) => publicPages[file][1].test(question) || question.includes(catalogEntry(file).title))
      .map(catalogEntry);
    if (matches.length === 1) return { text: matches[0].text || '可以从这个入口打开。', links: matches };
    if (matches.length > 1) return { text: '这些站内入口可能符合你的问题。', links: matches };
    return { text: '我可以帮你查找站内功能。试试问「Steam 游戏库在哪里」，或看看这些常用入口。',
      links: ['home.html', 'blog.html', 'steaminfo.html'].map(catalogEntry) };
  }

  /* Temporary history uses this tab's storage. It never groups visitors by IP. */
  function expireChat(now = Date.now()) {
    if (!chatExpires || now < chatExpires) return;
    chatExpires = 0;
    transcript = [];
    lastReply = '';
    log.replaceChildren();
    if (open) status.textContent = '上一段对话已闲置 5 分钟，记录已清除。';
    try { sessionStorage.removeItem(chatKey); } catch { /* storage can be disabled */ }
  }

  function loadChat() {
    if (chatLoaded || privatePage) return;
    chatLoaded = true;
    const saved = readStorage('sessionStorage', chatKey);
    if (!saved || !Number.isFinite(saved.expiresAt) || !Array.isArray(saved.messages)) return;
    chatExpires = saved.expiresAt;
    if (Date.now() >= chatExpires || chatExpires - Date.now() > chatTTL) {
      expireChat(chatExpires);
      return;
    }
    transcript = saved.messages.slice(-chatLimit).flatMap((entry) => {
      if (!entry || !['user', 'assistant'].includes(entry.role) ||
        typeof entry.text !== 'string' || !entry.text.trim()) return [];
      const links = Array.isArray(entry.links) ? entry.links.filter((file) =>
        typeof file === 'string' && Object.prototype.hasOwnProperty.call(publicPages, file)).slice(0, 12) : [];
      return [{ role: entry.role, text: entry.text.slice(0, 3000), links }];
    });
    if (typeof saved.partial === 'string' && saved.partial.trim() && transcript.at(-1)?.role === 'user') {
      transcript.push({ role: 'assistant', text: saved.partial.slice(0, 3000), links: [] });
      transcript = transcript.slice(-chatLimit);
      saveChat();
    }
    for (const entry of transcript) {
      addMessage(entry.text, entry.links.map(catalogEntry), entry.role === 'user');
      if (entry.role === 'assistant') lastReply = entry.text;
    }
  }

  function saveChat(partial = '') {
    if (!chatLoaded || privatePage || !transcript.length) return;
    saveStorage('sessionStorage', chatKey, { expiresAt: chatExpires, messages: transcript, partial });
  }

  function rememberChat(role, text, links = []) {
    if (!chatLoaded || privatePage || typeof text !== 'string' || !text.trim()) return;
    transcript.push({ role, text: text.slice(0, 3000), links: links.map((link) => link.file) });
    if (transcript.length > chatLimit) transcript.shift();
    chatExpires = Date.now() + chatTTL;
    saveChat();
  }

  function rememberChunk(text) {
    if (!chatLoaded || privatePage) return;
    const now = Date.now();
    chatExpires = now + chatTTL;
    if (now - streamSavedAt >= 250) {
      streamSavedAt = now;
      saveChat(text);
    }
  }

  function renderReply(content, text) {
    messageSources.set(content, text);
    if (markdownModule) {
      markdownModule.renderMarkdown(content, text);
      content.removeAttribute('data-plain');
      return;
    }
    content.textContent = text;
    content.setAttribute('data-plain', '');
    if (markdownLoading) return;
    markdownLoading = true;
    import(new URL('pearl-markdown.js', script.src).href).then((module) => {
      markdownModule = module;
      const atBottom = log.scrollHeight - log.clientHeight - log.scrollTop < 44;
      for (const node of panel.querySelectorAll('.bot-markdown')) {
        module.renderMarkdown(node, messageSources.get(node) || '');
        node.removeAttribute('data-plain');
      }
      if (atBottom) log.scrollTop = log.scrollHeight;
    }).catch(() => { /* The plain-text fallback remains readable on load failure. */ });
  }

  function addMessage(text, links = [], visitor = false) {
    const message = document.createElement('div');
    message.className = visitor ? 'bot-message bot-message--visitor' : 'bot-message';
    const speaker = document.createElement('span');
    speaker.className = 'bot-speaker';
    speaker.textContent = visitor ? '你：' : 'Pearl：';
    message.append(speaker);
    if (visitor) message.append(document.createTextNode(text));
    else {
      const content = document.createElement('div');
      content.className = 'bot-markdown';
      message.append(content);
      renderReply(content, text);
    }
    if (links.length) {
      const destinations = document.createElement('span');
      destinations.className = 'bot-links';
      for (const link of links) {
        const a = document.createElement('a');
        a.href = linkFor(link.file);
        a.textContent = link.title;
        destinations.appendChild(a);
      }
      message.appendChild(destinations);
    }
    log.appendChild(message);
    if (log.childElementCount > chatLimit + 2) log.firstElementChild.remove();
    log.scrollTop = log.scrollHeight;
    return message;
  }

  function finishReply(reply, notice = '') {
    lastReply = reply.text;
    addMessage(reply.text, reply.links);
    rememberChat('assistant', reply.text, reply.links);
    status.textContent = notice;
    lastActivity = Date.now();
    expression = null;
  }

  function syncThinking(now = Date.now()) {
    const waiting = open && pending && !streamText.trim();
    if (!waiting) {
      thinkingBubble?.remove();
      thinkingBubble = null;
      thinkingFrame = -1;
      return Infinity;
    }
    if (!thinkingBubble) {
      thinkingStarted = now;
      thinkingOffset = Math.floor(Math.random() * thinkingFrames.length);
      thinkingBubble = document.createElement('p');
      thinkingBubble.className = 'bot-message bot-thinking';
      thinkingBubble.innerHTML = '<span class="bot-speaker">Pearl 正在思考。</span><span class="bot-thinking-face" aria-hidden="true"></span><span class="bot-thinking-copy" aria-hidden="true"></span>';
      // Place it where the reply will appear, rather than in a detached status row.
      log.insertBefore(thinkingBubble, streamBubble);
      log.scrollTop = log.scrollHeight;
    }
    const step = Math.floor((now - thinkingStarted) / thinkingFrameMs);
    const index = (thinkingOffset + step) % thinkingFrames.length;
    if (!document.hidden && index !== thinkingFrame) {
      thinkingFrame = index;
      const [faceText, copy] = thinkingFrames[index];
      thinkingBubble.querySelector('.bot-thinking-face').textContent = faceText;
      thinkingBubble.querySelector('.bot-thinking-copy').textContent = copy;
    }
    if (streamBubble) streamBubble.hidden = true;
    return document.hidden ? Infinity : thinkingStarted + (step + 1) * thinkingFrameMs;
  }

  const STREAM_CHARS_PER_SEC = 30;
  let streamShown = '';
  let streamQueue = [];
  let streamLastTick = 0;
  let streamCarry = 0;
  let streamEdge = null;
  let streamDrainResolvers = [];

  function stopStreamPacer(flush = false) {
    if (streamRenderFrame) {
      cancelAnimationFrame(streamRenderFrame);
      streamRenderFrame = 0;
    }
    if (flush && streamQueue.length) {
      streamShown += streamQueue.join('');
      streamQueue = [];
    }
    const resolvers = streamDrainResolvers;
    streamDrainResolvers = [];
    for (const resolve of resolvers) resolve();
  }

  function appendStreamChars(chars) {
    if (!streamBubble || !chars.length) return;
    const content = streamBubble.querySelector('.bot-markdown');
    if (!content) return;
    const frag = document.createDocumentFragment();
    for (const ch of chars) {
      if (ch === '\n') {
        frag.appendChild(document.createElement('br'));
      } else {
        const span = document.createElement('span');
        span.className = 'pearl-stream-char';
        span.textContent = ch;
        frag.appendChild(span);
      }
    }
    if (streamEdge && streamEdge.parentNode === content) {
      content.insertBefore(frag, streamEdge);
    } else {
      content.appendChild(frag);
    }
  }

  function stepStreamPacer(now) {
    streamRenderFrame = 0;
    if (!streamBubble) {
      stopStreamPacer(false);
      return;
    }
    if (!streamQueue.length) {
      stopStreamPacer(false);
      return;
    }
    const dt = streamLastTick ? Math.max(0, Math.min(0.25, (now - streamLastTick) / 1000)) : 1 / 60;
    streamLastTick = now;
    streamCarry += dt * STREAM_CHARS_PER_SEC;
    const take = Math.floor(streamCarry);
    if (take > 0) {
      streamCarry -= take;
      const batch = streamQueue.splice(0, take);
      streamShown += batch.join('');
      const atBottom = log.scrollHeight - log.clientHeight - log.scrollTop < 44;
      appendStreamChars(batch);
      if (streamShown.trim()) {
        syncThinking();
        streamBubble.hidden = false;
      }
      if (atBottom) log.scrollTop = log.scrollHeight;
    }
    if (streamQueue.length) {
      streamRenderFrame = requestAnimationFrame(stepStreamPacer);
    } else {
      stopStreamPacer(false);
    }
  }

  function drainStream(abortSignal) {
    if (!streamQueue.length || !streamBubble) return Promise.resolve();
    return new Promise((resolve) => {
      const done = () => {
        if (abortSignal) abortSignal.removeEventListener('abort', onAbort);
        resolve();
      };
      const onAbort = () => {
        stopStreamPacer(false);
        done();
      };
      if (abortSignal?.aborted) { done(); return; }
      if (abortSignal) abortSignal.addEventListener('abort', onAbort, { once: true });
      streamDrainResolvers.push(done);
      if (!streamRenderFrame) {
        streamLastTick = performance.now();
        streamRenderFrame = requestAnimationFrame(stepStreamPacer);
      }
    });
  }

  function beginStream() {
    stopStreamPacer(false);
    streamText = '';
    streamShown = '';
    streamQueue = [];
    streamLastTick = 0;
    streamCarry = 0;
    streamSavedAt = 0;
    streamBubble = addMessage('', [], false);
    streamBubble.classList.add('bot-message--streaming');
    streamBubble.hidden = true;
    const content = streamBubble.querySelector('.bot-markdown');
    if (content) {
      content.textContent = '';
      content.classList.add('pearl-stream-live');
      streamEdge = document.createElement('span');
      streamEdge.className = 'pearl-stream-edge';
      streamEdge.setAttribute('aria-hidden', 'true');
      content.appendChild(streamEdge);
    } else {
      streamEdge = null;
    }
  }

  function appendDelta(delta) {
    if (!streamBubble || typeof delta !== 'string' || !delta) return;
    const prevLen = streamText.length;
    streamText = (streamText + delta).slice(0, 3000);
    const added = streamText.slice(prevLen);
    if (!added) return;
    rememberChunk(streamText);
    for (const ch of Array.from(added)) streamQueue.push(ch);
    if (!streamRenderFrame) {
      streamLastTick = performance.now();
      streamCarry = Math.max(streamCarry, 1); // show first char immediately
      streamRenderFrame = requestAnimationFrame(stepStreamPacer);
    }
  }

  function readModelDirective(text) {
    const json = text.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, '$1');
    if (!json.startsWith('{')) return null;
    try {
      const value = JSON.parse(json);
      if (!value || typeof value.message !== 'string' || !value.message.trim()) return null;
      const emotion = emotions.includes(value.emotion) ? value.emotion : undefined;
      const behavior = behaviors.includes(value.behavior) ? value.behavior : undefined;
      let target;
      if (value.target === 'projects') target = page === 'home' ? '#features-title' : 'home.html';
      else if (typeof value.target === 'string') {
        const file = value.target.endsWith('.html') ? value.target : value.target + '.html';
        if (Object.prototype.hasOwnProperty.call(publicPages, file)) target = file;
      }
      if (!emotion && !behavior && !target) return null;
      return { message: value.message.trim().slice(0, 3000), emotion, behavior, target };
    } catch (error) {
      return null;
    }
  }

  function finishStream(text) {
    stopStreamPacer(false);
    const bubble = streamBubble;
    const edge = streamEdge;
    streamBubble = null;
    streamEdge = null;
    if (bubble) {
      bubble.classList.remove('bot-message--streaming');
      bubble.hidden = false;
      const content = bubble.querySelector('.bot-markdown');
      if (edge && edge.parentNode === content) {
        edge.classList.add('pearl-stream-edge--done');
        setTimeout(() => {
          if (!bubble.isConnected || !content) return;
          const atBottom = log.scrollHeight - log.clientHeight - log.scrollTop < 44;
          content.classList.remove('pearl-stream-live');
          renderReply(content, text);
          if (atBottom) log.scrollTop = log.scrollHeight;
        }, 420);
      } else if (content) {
        const atBottom = log.scrollHeight - log.clientHeight - log.scrollTop < 44;
        content.classList.remove('pearl-stream-live');
        renderReply(content, text);
        if (atBottom) log.scrollTop = log.scrollHeight;
      }
    }
    lastReply = text;
    rememberChat('assistant', text);
    status.textContent = '';
    lastActivity = Date.now();
    expression = null;
    streamText = '';
  }

  function finishLocalFallback(reply, notice) {
    stopStreamPacer(false);
    if (streamBubble) streamBubble.remove();
    streamBubble = null;
    streamEdge = null;
    streamText = '';
    finishReply(reply, notice);
  }

  async function fallbackReply(request) {
    if (privatePage) return localReply(request.question);
    try {
      if (provider) {
        const text = await provider(request.question, { page, signal: request.controller.signal, history: request.history });
        if (typeof text === 'string' && text.trim()) return { text: text.trim().slice(0, 3000), links: [] };
      }
    } catch (error) { /* fall through to local answers */ }
    return localReply(request.question);
  }

  async function submit(event) {
    event.preventDefault();
    if (privatePage || pending || !open) return;
    const question = input.value.trim();
    if (!question) return;
    activity();
    stopVoice();
    typing = false;
    input.value = '';
    expireChat();
    // Custom providers can consume recent context; the deployed AstrBot bridge still uses { message }.
    const history = transcript.map(({ role, text }) => ({ role, text }));
    addMessage(question, [], true);
    rememberChat('user', question);
    const transport = typeof window.PEARL_CHAT_TRANSPORT === 'function'
      ? window.PEARL_CHAT_TRANSPORT : provider ? null : astrBot.sendMessage;
    const started = Date.now();
    const request = { question, history, controller: new AbortController(), until: started + 20000,
      hardUntil: started + 120000 };
    pending = request;
    if (transport) beginStream();
    status.textContent = '';
    arbitrate();
    try {
      if (transport) {
        // Transport streams via onDelta and may return a final string; both update one bubble.
        const result = await transport(question, {
          signal: request.controller.signal,
          history,
          onAuthWait(waiting) {
            if (pending !== request) return;
            if (waiting) {
              request.until = Infinity;
              status.textContent = '等待验证…';
            } else {
              const now = Date.now();
              request.until = now + 25000;
              request.hardUntil = now + 120000;
              status.textContent = '';
            }
            arbitrate();
          },
          onDelta(delta) {
            if (pending !== request || request.controller.signal.aborted || typeof delta !== 'string' || !delta) return;
            request.until = Math.min(request.hardUntil, Date.now() + 20000);
            appendDelta(delta);
          },
          onEmotion(name) {
            if (pending !== request || request.controller.signal.aborted) return;
            if (!emotions.includes(name) || ['sleeping', 'speaking'].includes(name)) return;
            directiveOverride = { name, until: Date.now() + 8000 };
            arbitrate();
          },
        });
        if (pending !== request) return;
        if (typeof result === 'string' && result.trim()) {
          const full = result.trim().slice(0, 3000);
          const missing = full.startsWith(streamText) ? full.slice(streamText.length) : '';
          appendDelta(missing || (streamText ? '' : full));
        }
        if (!streamText.trim()) throw new TypeError('Empty streamed reply');
        await drainStream(request.controller.signal);
        if (pending !== request) return;
        const directive = readModelDirective(streamText);
        const deferredGuide = directive?.behavior === 'guiding' && directive?.target === '#features-title';
        if (deferredGuide) {
          streamBubble?.remove();
          streamBubble = null;
          streamText = '';
          status.textContent = '';
        } else {
          finishStream(directive ? directive.message : streamText);
          if (result?.interrupted) status.textContent = '回复连接提前结束，已保留收到的部分。';
        }
        if (directive) {
          const { target, emotion, behavior } = directive;
          applyDirective({ target, emotion, behavior, message: behavior === 'guiding' && target === '#features-title' ? directive.message : undefined });
        }
      } else {
        const reply = await fallbackReply(request);
        if (pending !== request) return;
        finishReply(reply);
      }
    } catch (error) {
      if (pending !== request) return;
      if (streamText.trim()) {
        finishStream(readModelDirective(streamText)?.message || streamText);
        status.textContent = '回复中断，已保留收到的部分。';
        pending = null;
        arbitrate();
        return;
      }
      if (error && error.status === 409) {
        if (streamBubble) streamBubble.remove();
        streamBubble = null;
        streamText = '';
        status.textContent = '正在回复，请稍后再试。';
        pending = null;
        arbitrate();
        return;
      }
      // Fallback gets its own deadline so arbitration can still enforce a total timeout.
      const fallback = { question, history, controller: new AbortController(), until: Date.now() + 12000 };
      pending = fallback;
      arbitrate();
      const reply = await fallbackReply(fallback);
      if (pending !== fallback) return;
      finishLocalFallback(reply, error && error.status === 429
        ? '请求太频繁，请稍后再试。' : '回复服务暂不可用，已切回本地导览。');
    }
    pending = null;
    arbitrate();
  }

  function stopVoice(notice = '') {
    if (!voice) return;
    const request = voice;
    voice = null;
    voiceLevel = 0;
    bodyLayer.style.setProperty('--voice', '0');
    if (request.audio) {
      request.listeners.abort();
      request.audio.pause();
    } else synthesis?.cancel();
    status.textContent = notice;
  }

  function speak(source = lastReply) {
    if (!ready || userHidden || suppressed) return false;
    if (source instanceof HTMLMediaElement) return playAudio(source);
    if (!synthesis || typeof source !== 'string' || !source.trim()) return false;
    stopVoice();
    activity();
    const utterance = new SpeechSynthesisUtterance(source.trim().slice(0, 1200));
    utterance.lang = 'zh-CN';
    const request = { utterance, until: Date.now() + 90000, started: false, boundaryAt: -Infinity };
    voice = request;
    const end = (notice) => {
      if (voice !== request) return;
      voice = null;
      lastActivity = Date.now();
      status.textContent = notice;
      arbitrate();
    };
    const start = () => {
      if (voice !== request) return;
      request.started = true;
      request.boundaryAt = performance.now();
      status.textContent = '正在朗读…';
      arbitrate();
      scheduleFrame();
    };
    utterance.onstart = utterance.onresume = start;
    utterance.onpause = () => { if (voice === request) { request.started = false; arbitrate(); } };
    utterance.onboundary = () => { request.boundaryAt = performance.now(); };
    utterance.onend = () => end('');
    utterance.onerror = () => end('无法朗读，仍可查看文字回复。');
    try { synthesis.speak(utterance); } catch { utterance.onerror(); }
    arbitrate();
    return true;
  }

  // Optional frontend bridge for a playable audio response. Never connect a
  // non-CORS cross-origin stream to Web Audio, which would mute its audio.
  function playAudio(audio) {
    stopVoice();
    activity();
    const request = { audio, until: Date.now() + 90000, started: false, listeners: new AbortController() };
    voice = request;
    try {
      const url = new URL(audio.currentSrc || audio.src, location.href);
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (Audio && (url.origin === location.origin || url.protocol === 'data:' || audio.crossOrigin != null || audio.srcObject)) {
        audioContext ||= new Audio();
        if (!audioNodes.has(audio)) {
          const analyser = audioContext.createAnalyser();
          analyser.fftSize = 256;
          audioContext.createMediaElementSource(audio).connect(analyser);
          analyser.connect(audioContext.destination);
          audioNodes.set(audio, { analyser, samples: new Uint8Array(analyser.fftSize) });
        }
        request.node = audioNodes.get(audio);
        audioContext.resume().catch(() => {});
      }
    } catch { /* Browser/platform cannot expose samples; preserve playback. */ }
    const sync = (playing) => {
      if (voice !== request) return;
      request.started = playing;
      arbitrate();
      scheduleFrame();
    };
    const finish = () => {
      if (voice !== request) return;
      request.listeners.abort();
      voice = null;
      arbitrate();
    };
    for (const [event, handler] of Object.entries({
      playing: () => sync(true), pause: () => sync(false), waiting: () => sync(false), ended: finish, error: finish,
    })) audio.addEventListener(event, handler, { signal: request.listeners.signal });
    if (!audio.paused && !audio.ended && audio.readyState >= 3) sync(true);
    else audio.play().catch(finish);
    arbitrate();
    return true;
  }

  function togglePanel(show, restoreFocus = false) {
    if (show && (!ready || suppressed || userHidden)) return false;
    if (show && !open) {
      cancelEdgeFlight();
      panelSide = null;
      motion.targetX = motion.x;
      motion.targetY = motion.y;
      intent.holdUntil = Infinity;
    }
    open = show;
    panel.hidden = !open;
    launcher.setAttribute('aria-expanded', String(open));
    if (show) {
      loadChat();
      expireChat();
      activity();
      signal.focus = null;
      if (!log.childElementCount) addMessage(privatePage
        ? '这里是一些公开页面的入口。'
        : '你好，我是 Pearl。可以给我发消息，或问问站内功能。',
      privatePage ? Object.keys(publicPages).map(catalogEntry) : []);
    } else {
      exitTour(false);
      intent.holdUntil = 0;
      intent.nextDecision = world.now + rand(1300, 2500);
      typing = false;
      input.value = '';
      const request = pending;
      pending = null;
      if (request) {
        request.controller.abort();
        if (streamBubble && streamText.trim()) finishStream(readModelDirective(streamText)?.message || streamText);
        else if (streamBubble) streamBubble.remove();
      }
      stopVoice();
      status.textContent = '';
      expression = null;
      streamBubble = null;
      streamText = '';
      if (restoreFocus && !suppressed) launcher.focus({ preventScroll: true });
    }
    arbitrate();
    scheduleFrame(true);
    return true;
  }

  function showTourStep() {
    const step = tour.steps[tour.index];
    const box = bounds(step.target, 6);
    tourFlight = { step, since: performance.now(), last: null, settledSince: 0,
      scanned: 0, targeted: false, gaze: null, revealed: false };
    find('.bot-tour-read').hidden = true;
    find('.bot-tour-message').hidden = true;
    next.disabled = Boolean(box);
    previous.disabled = Boolean(box) || tour.index === 0;
    destination.hidden = true;
    if (!box) { revealStep(); return; }
    glanceToward(box.x + box.w / 2, box.y + box.h / 2, 1400);
    tourFlight.gaze = { x: box.x + box.w / 2, y: box.y + box.h / 2 };
    find('.bot-step').textContent = 'Pearl 正在靠近…';
    setEmotion('curious', 2400);
    scheduleFrame(true);
  }

  function revealStep() {
    if (!tour || !tourFlight) return;
    tourFlight.revealed = true;
    const step = tourFlight.step;
    find('.bot-step').textContent = `${tour.index + 1} / ${tour.steps.length} · ${step.title}。${step.text}`;
    previous.disabled = tour.index === 0;
    next.disabled = false;
    next.textContent = tour.index + 1 === tour.steps.length ? '完成' : '下一步';
    destination.hidden = !step.file;
    if (step.file) {
      destination.href = linkFor(step.file);
      destination.textContent = '打开' + step.title;
    } else destination.removeAttribute('href');
    if (tourFlight.message && !tourFlight.delivered) {
      tourFlight.delivered = true;
      lastReply = tourFlight.message;
      rememberChat('assistant', tourFlight.message);
      const message = find('.bot-tour-message');
      renderReply(message, tourFlight.message);
      message.hidden = false;
      find('.bot-tour-read').hidden = !synthesis;
      arbitrate();
    }
  }

  function updateTour(now) {
    const flight = tourFlight;
    if (!flight?.step.target || now - flight.scanned < 120) return;
    flight.scanned = now;
    const node = flight.step.target;
    const box = bounds(node, 6);
    if (!box) { marker.hidden = true; revealStep(); return; }
    flight.gaze = { x: box.x + box.w / 2, y: box.y + box.h / 2 };
    const view = { x: world.x, y: world.y, w: world.w, h: world.h };
    const offscreen = overlap(view, box) < Math.min(box.w * box.h, view.w * view.h) * .12;
    if (!flight.scrolled && (motions.matches || now - flight.since > 180)) {
      flight.scrolled = true;
      if (offscreen) node.scrollIntoView({ block: 'center', inline: 'nearest', behavior: motions.matches ? 'instant' : 'smooth' });
    }
    if (!flight.last || Math.hypot(flight.last.x - box.x, flight.last.y - box.y) > 3) {
      flight.last = box;
      flight.settledSince = now;
      if (!flight.revealed) flight.targeted = false;
    }
    marker.hidden = offscreen;
    if (!offscreen) {
      const x = Math.max(view.x, box.x), y = Math.max(view.y, box.y);
      marker.style.transform = `translate3d(${x}px,${y}px,0)`;
      marker.style.width = Math.min(view.x + view.w, box.x + box.w) - x + 'px';
      marker.style.height = Math.min(view.y + view.h, box.y + box.h) - y + 'px';
    }
    if (flight.revealed) { if (offscreen) flight.gaze = null; return; }
    if (!flight.targeted && ((!offscreen && flight.scrolled && (motions.matches || now - flight.settledSince > 160)) || now - flight.since > 2200)) {
      const spot = safePoint(obstacles(), offscreen ? null : box);
      if (spot) aimAt(spot.x, spot.y, { delay: motions.matches ? 0 : 100, avoid: false, force: true });
      flight.targeted = true;
    }
    if (flight.targeted && Math.hypot(motion.x - motion.targetX, motion.y - motion.targetY) < 5
      && Math.hypot(motion.vx, motion.vy) < 12) revealStep();
  }

  function guide(target) {
    const steps = [];
    if (target != null) {
      if (privatePage) return false;
      let element;
      try { element = typeof target === 'string' ? document.querySelector(target) : target; } catch (error) { return false; }
      if (!(element instanceof Element) || !bounds(element) || element.matches('input[type="password"]')) return false;
      steps.push({ target: element, title: '指定位置', text: 'Pearl 会移动到这个位置附近。' });
    } else {
      const selectors = pageTargets[page] || (privatePage ? [] : [['h1', '当前页面', '这里是当前页面的功能入口。']]);
      for (const [selector, title, text] of selectors) {
        const element = document.querySelector(selector);
        if (bounds(element)) steps.push({ target: element, title, text });
      }
      const outgoing = page === 'home' ? ['mcquery.html', 'steaminfo.html', 'blog.html'] : ['home.html', 'blog.html'];
      for (const file of outgoing) {
        if (file === page + '.html') continue;
        steps.push({ ...catalogEntry(file), text: '点击下方链接进入这个公开页面。' });
      }
    }
    if (!togglePanel(true)) return false;
    stopVoice();
    typing = false;
    tour = { steps, index: 0 };
    showTourMode(true);
    showTourStep();
    (next.disabled ? find('.bot-exit') : next).focus({ preventScroll: true });
    setBehavior('guiding', 6000);
    intent.task = { behavior: 'guiding' };
    intent.taskUntil = world.now + 120000;
    intent.suppressWander = true;
    arbitrate();
    return true;
  }

  function showTourMode(active) {
    tourPanel.hidden = !active;
    log.hidden = active;
    status.hidden = active;
    form.hidden = active || privatePage;
  }

  function exitTour(restoreFocus) {
    if (!tour) return;
    tour = null;
    tourFlight = null;
    stopVoice();
    expression = null;
    marker.hidden = true;
    intent.task = null;
    intent.taskUntil = 0;
    intent.suppressWander = false;
    intent.holdUntil = open ? Infinity : 0;
    if (open) { motion.targetX = motion.x; motion.targetY = motion.y; }
    showTourMode(false);
    if (restoreFocus && open) (privatePage ? log : input).focus({ preventScroll: true });
    intent.nextDecision = world.now + rand(800, 1800);
    arbitrate();
    scheduleFrame(true);
  }

  function bindGame() {
    const targets = {
      cps: ['#count-display', '#result-dialog'],
      reactiontest: ['#test-area'],
      luckydraw: ['#start-node'],
    }[page];
    if (!targets) return;
    const nodes = targets.map((selector) => document.querySelector(selector)).filter(Boolean);
    function sync() {
      if (!nodes.length) return;
      const active = page === 'cps' ? window.isRunning === true
        : page === 'reactiontest' ? nodes[0].matches('.state-waiting, .state-ready')
        : nodes[0].classList.contains('disabled');
      if (active === suppressed) return;
      suppressed = active;
      if (active && open) togglePanel(false);
      host.hidden = suppressed;
      intent.nextDecision = world.now + 600;
      arbitrate();
      scheduleFrame(true);
    }
    const observer = new MutationObserver(sync);
    for (const node of nodes) observer.observe(node, { attributes: true, childList: true });
    sync();
  }

  /* ---------- public high-level directive & compatibility API ---------- */

  function moveTo(x, y) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
    activity();
    const point = aimAt(x, y, { delay: 120 });
    setBehavior('approaching', 4200, { task: { behavior: 'approaching' } });
    intent.taskUntil = world.now + 4200;
    arbitrate();
    return point;
  }

  function home() {
    // Not a fixed corner: request a quiet, unobstructed resting place near the current spot.
    activity();
    if (tour) exitTour(false);
    const spot = safePoint(obstacles(), null, { x: motion.x, y: motion.y });
    if (spot) aimAt(spot.x, spot.y, { delay: 260 });
    setBehavior('resting', 5000, { task: { behavior: 'resting' } });
    intent.taskUntil = world.now + 5000;
    arbitrate();
    return spot || { x: motion.x, y: motion.y };
  }

  function applyDirective(directive) {
    if (privatePage || !directive || typeof directive !== 'object') return false;
    let applied = false;
    if (typeof directive.emotion === 'string' && emotions.includes(directive.emotion) && directive.emotion !== 'speaking') {
      directiveOverride = { name: directive.emotion, until: Date.now() + 5000 };
      applied = true;
    }
    const name = typeof directive.behavior === 'string' && behaviors.includes(directive.behavior)
      ? directive.behavior : directive.target != null ? 'approaching' : null;
    const resolved = directive.target != null ? resolveTarget(directive.target) : null;
    const fileTarget = resolved && resolved.file;
    if (name === 'guiding' && resolved?.element && guide(resolved.element)) {
      const message = typeof directive.message === 'string' ? directive.message.trim().slice(0, 3000) : '';
      if (message && tourFlight) { tourFlight.message = message; if (tourFlight.revealed) revealStep(); }
      return true;
    }
    if (name || fileTarget) activity();
    if (resolved && resolved.point) aimAt(resolved.point.x, resolved.point.y);
    else if (resolved && resolved.box) {
      const spot = safePoint(obstacles(), resolved.box);
      if (spot) aimAt(spot.x, spot.y);
      glanceToward(resolved.box.x + resolved.box.w / 2, resolved.box.y + resolved.box.h / 2, 2600);
    }
    if (typeof directive.message === 'string' && directive.message.trim()) {
      const text = directive.message.trim().slice(0, 3000);
      if (!privatePage) {
        finishReply({ text, links: [] });
      }
      applied = true;
    }
    if (fileTarget) {
      // A named public page becomes a one-step tour; the message is already in the panel.
      if (guide()) {
        tour.steps = [{ ...catalogEntry(fileTarget), text: '点击下方链接进入这个公开页面。' }];
        tour.index = 0;
        showTourStep();
        applied = true;
      }
    }
    if (name && !tour) {
      const duration = name === 'guiding' ? 12000 : 6000;
      setBehavior(name, duration, { task: { behavior: name } });
      intent.taskUntil = world.now + duration;
      applied = true;
    }
    if (applied) arbitrate();
    return applied;
  }

  const api = Object.freeze({
    setEmotion,
    moveTo,
    lookAt(target) {
      const item = resolveTarget(target);
      if (!item?.box && !item?.point) return false;
      const point = item.point || { x: item.box.x + item.box.w / 2, y: item.box.y + item.box.h / 2 };
      glanceToward(point.x, point.y, 2400);
      scheduleFrame();
      return true;
    },
    approach(target) {
      const item = resolveTarget(target);
      if (!item?.box) return false;
      const spot = safePoint(obstacles(), item.box);
      if (!spot) return false;
      return moveTo(spot.x, spot.y);
    },
    observe(target) {
      if (!api.lookAt(target)) return false;
      holdHere(2400);
      setBehavior('observing', 2400, { task: { behavior: 'observing' } });
      arbitrate();
      return true;
    },
    speak,
    wander() { return setWandering(true); },
    rest: home,
    sleep() { if (open) togglePanel(false); forcedSleep = true; arbitrate(); scheduleFrame(); },
    wake() { forcedSleep = false; activity(); scheduleFrame(); },
    setWandering,
    setHidden,
    home,
    guide,
    applyDirective,
    setReplyProvider(nextProvider) {
      if (privatePage || (nextProvider !== null && typeof nextProvider !== 'function')) return false;
      provider = nextProvider;
      return true;
    },
    getState() {
      return { emotion, behavior: intent.behavior, x: motion.x, y: motion.y,
        targetX: motion.targetX, targetY: motion.targetY, open, page, reducedMotion: motions.matches, wanderEnabled, hidden: userHidden };
    },
  });
  window.Pearl = api;
  window.FinchBot = api; // compatibility; scripts still reference finch-bot.js

  /* ---------- events ---------- */

  launcher.addEventListener('click', () => {
    pressAt = performance.now();
    forcedSleep = false;
    if (open) togglePanel(false, true);
    else if (togglePanel(true)) {
      setEmotion('happy');
      triggerGesture(Math.random() < .5 ? 'nod' : 'hop');
      const focusTarget = !privatePage && matchMedia('(pointer: fine)').matches ? input : log;
      focusTarget.focus({ preventScroll: true });
    }
  });
  previous.addEventListener('click', () => {
    if (!tour || tour.index === 0) return;
    tour.index--;
    showTourStep();
  });
  next.addEventListener('click', () => {
    if (!tour) return;
    if (tour.index + 1 === tour.steps.length) exitTour(true);
    else {
      tour.index++;
      showTourStep();
    }
  });
  find('.bot-exit').addEventListener('click', () => exitTour(true));
  const toggleVoice = () => {
    if (voice) { stopVoice(); arbitrate(); }
    else speak();
  };
  find('.bot-tour-read').addEventListener('click', toggleVoice);
  restoreButton.addEventListener('click', () => setHidden(false));
  form.addEventListener('submit', submit);
  input.addEventListener('input', () => {
    typing = input.value.trim() !== '';
    activity();
    arbitrate();
  });
  input.addEventListener('blur', () => {
    typing = false;
    arbitrate();
  });
  shadow.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !open) return;
    event.stopPropagation();
    if (tour) exitTour(true);
    else togglePanel(false, true);
  });
  document.addEventListener('focusin', (event) => {
    if (!ready || isBotNode(event.target)) return;
    signal.focus = event.target;
    if (open && event.target.matches('input, textarea, select, [contenteditable="true"]')) togglePanel(false);
    activity();
    scheduleFrame();
  });
  document.addEventListener('focusout', (event) => {
    if (event.target === signal.focus) signal.focus = null;
    scheduleFrame();
  });
  document.addEventListener('pointermove', (event) => {
    if (suppressed || event.pointerType === 'touch') return;
    const now = performance.now();
    const point = { x: event.clientX, y: event.clientY };
    if (signal.pointer) {
      const dt = Math.max(16, now - (signal.pointer.time || now - 16));
      const speed = Math.hypot(point.x - signal.pointer.x, point.y - signal.pointer.y) / dt * 1000;
      signal.pointerSpeed = signal.pointerSpeed * .75 + speed * .25;
      const distance = Math.hypot(point.x - (motion.x + world.diameter / 2), point.y - (motion.y + world.diameter / 2));
      if (signal.pointerSpeed > 1600 && distance < 130 && now - intent.lastApproachSurprise > 3000) {
        intent.lastApproachSurprise = now;
        setEmotion(pick(['curious', 'surprised']), 900);
        if (intent.behavior !== 'guiding' && intent.behavior !== 'interacting') setBehavior('avoiding', 2000);
      }
    }
    signal.pointer = { ...point, time: now };
    signal.lastPointerAt = now;
    forcedSleep = false;
    signal.hover = event.target instanceof Element && !isBotNode(event.target) ? event.target : null;
    activity();
    scheduleFrame();
  }, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => {
    signal.pointer = null;
    signal.hover = null;
  });
  document.addEventListener('pointerdown', (event) => {
    activity();
    if (open) {
      const path = typeof event.composedPath === 'function' ? event.composedPath() : [];
      const insidePanel = path.length ? path.includes(panel) : panel.contains(event.target);
      const onLauncher = path.length ? path.includes(launcher) : launcher.contains(event.target);
      if (!insidePanel && !onLauncher) togglePanel(false);
    }
    if (!isBotNode(event.target)) {
      signal.clicked = event.target;
      signal.clickedAt = performance.now();
      signal.clickedPoint = { x: event.clientX, y: event.clientY };
      forcedSleep = false;
    }
    const now = performance.now();
    if (!isBotNode(event.target) && now - intent.lastClickSurprise > 1800) {
      intent.lastClickSurprise = now;
      setEmotion(pick(['surprised', 'happy']), 900);
    }
  }, { passive: true });
  document.addEventListener('keydown', activity, { passive: true });
  window.addEventListener('scroll', (event) => {
    if (event.target !== document && event.target !== window && event.target instanceof Element) return;
    const delta = window.scrollY - signal.scrollY;
    signal.scrollY = window.scrollY;
    if (delta) {
      signal.scrollDir = Math.sign(delta);
      signal.scrollGlanceUntil = world.now + 420;
      // Eyes and a tiny inertial glance acknowledge the scroll; no repositioning per event.
      signal.scrollPending = true;
    }
    signal.scrollSettled = performance.now();
    signal.quietUntil = signal.scrollSettled + 530;
    activity();
    scheduleFrame();
  }, { passive: true, capture: true });
  const onResize = () => { layout(false); scheduleFrame(); };
  window.addEventListener('resize', onResize, { passive: true });
  if (visualViewport) {
    visualViewport.addEventListener('resize', onResize, { passive: true });
    visualViewport.addEventListener('scroll', onResize, { passive: true });
  }
  const onMotionPreference = () => { syncPearlMotion(); layout(false); arbitrate(); };
  for (const media of [motions, touchMotion]) {
    if (media.addEventListener) media.addEventListener('change', onMotionPreference);
    else if (media.addListener) media.addListener(onMotionPreference);
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && frame) { cancelAnimationFrame(frame); frame = 0; lastFrame = 0; }
    if (!document.hidden) { activity(); scheduleFrame(true); }
    arbitrate();
  });
  window.addEventListener('pagehide', () => {
    if (world.w && world.h) saveStorage('sessionStorage', 'pearl:position', {
      x: (motion.x + world.diameter / 2 - world.x) / world.w,
      y: (motion.y + world.diameter / 2 - world.y) / world.h,
    });
    togglePanel(false);
    // Keep in-memory history for back/forward cache; reload restores from sessionStorage.
  });
  window.addEventListener('pageshow', (event) => {
    if (event.persisted && !privatePage) {
      chatLoaded = false;
      chatExpires = 0;
      transcript = [];
      lastReply = '';
      log.replaceChildren();
      loadChat();
    }
    activity();
    layout(false);
    arbitrate();
  });
  // SPA history changes: keep the very same instance and state.
  window.addEventListener('popstate', () => {
    signal.route = location.href;
    signal.quietUntil = world.now + 2200;
    intent.nextDecision = world.now + 2200;
    arbitrate();
  });
  if (window.navigation && typeof window.navigation.addEventListener === 'function') {
    window.navigation.addEventListener('navigate', () => {
      signal.route = location.href;
      signal.quietUntil = world.now + 2200;
      arbitrate();
    });
  }

  /* ---------- mount ---------- */

  function mount() {
    ready = true;
    host.hidden = false;
    syncPrefs();
    nextBlink = Date.now() + rand(3000, 8000);
    showTourMode(false);
    loadChat();
    if (window.IntersectionObserver) {
      intersectionObserver = new IntersectionObserver((entries) => {
        let changed = false;
        for (const entry of entries) {
          if (entry.isIntersecting && !visible.has(entry.target)) { visible.add(entry.target); changed = true; }
          else if (!entry.isIntersecting && visible.delete(entry.target)) changed = true;
        }
        // Only a newly visible region nudges the next decision; no churn on every callback.
        if (changed) intent.nextDecision = Math.min(intent.nextDecision, world.now + 1200);
      }, { rootMargin: '10% 0px 10% 0px', threshold: [0, .25] });
      watchContent(document.body);
    }
    if (window.ResizeObserver) {
      resizeObserver = new ResizeObserver(() => scheduleFrame(true));
      resizeObserver.observe(document.body);
      resizeObserver.observe(panel);
    }
    observeRoute();
    bindGame();
    layout(true);
    world.now = performance.now();
    intent.nextDecision = world.now + rand(1200, 2600);
    // A preview/test may opt into an earlier first stunt without changing production cadence.
    nextEdgeAt = world.now + (Number.isFinite(config.edgeTrickDelayMs)
      ? clamp(config.edgeTrickDelayMs, 1200, 90000) : rand(16000, 30000));
    nextGestureAt = world.now + rand(4500, 8500);
    arbitrate();
    scheduleFrame();
  }

  css.addEventListener('load', mount, { once: true });
  css.addEventListener('error', () => host.remove(), { once: true });
  document.body.appendChild(host);
})();

