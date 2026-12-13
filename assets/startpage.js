(() => {
  'use strict';

  const storageKey = 'finch-startpage-v1';
  const bing = { id: 'bing', title: '必应', template: 'https://cn.bing.com/search?q={q}' };
  const colors = ['blue', 'mint', 'pine', 'lavender', 'sand'];
  const legacySizes = { small: [1, 1], wide: [2, 1], large: [2, 2] };
  const kinds = { link: '网站', todo: '待办', countdown: '倒计时', calendar: '迷你日历', note: '便笺', date: '日期', art: '色块' };
  // Brand assets and colors are documented in assets/startpage-brands/SOURCES.md.
  const presets = [
    { id: 'bilibili', title: '哔哩哔哩', url: 'https://www.bilibili.com/', hosts: ['bilibili.com', 'b23.tv'], color: '#FF5CA1', asset: 'bilibili-wordmark.svg', wordmark: true, markFilter: 'none' },
    { id: 'netease-mail', title: '网易邮箱', url: 'https://mail.163.com/', hosts: ['mail.163.com', 'mail.126.com', 'mail.yeah.net', 'email.163.com'], color: '#DB0816', asset: 'netease-mail.png' },
    { id: 'deepseek', title: 'DeepSeek', url: 'https://chat.deepseek.com/', hosts: ['deepseek.com'], color: '#FFFFFF', markFilter: 'none' },
    { id: 'github', title: 'GitHub', url: 'https://github.com/', hosts: ['github.com'], color: '#181717' },
    { id: 'bing', title: '必应', url: 'https://cn.bing.com/', hosts: ['bing.com'], color: '#258FFA' },
    { id: 'baidu', title: '百度', url: 'https://www.baidu.com/', hosts: ['baidu.com'], color: '#2932E1' },
    { id: 'steam', title: 'Steam', url: 'https://store.steampowered.com/', hosts: ['steampowered.com', 'steamcommunity.com'], color: '#000000' },
    { id: 'zhihu', title: '知乎', url: 'https://www.zhihu.com/', hosts: ['zhihu.com'], color: '#0084FF' },
    { id: 'youtube', title: 'YouTube', url: 'https://www.youtube.com/', hosts: ['youtube.com', 'youtu.be'], color: '#FF0000' },
    { id: 'wikipedia', title: '维基百科', url: 'https://zh.wikipedia.org/', hosts: ['wikipedia.org'], color: '#000000' },
    { id: 'reddit', title: 'Reddit', url: 'https://www.reddit.com/', hosts: ['reddit.com', 'redd.it'], color: '#FF4500' },
  ];
  const maxWidth = 6;
  const maxHeight = 4;
  const maxGap = 24;
  const automaticTileInset = 7;
  const maxTileInset = 640;
  const wallpaperDatabase = 'finch-startpage-wallpaper';
  const maxTimer = 1440 * 60;
  const defaultTheme = { mode: 'scheduled', start: '19:00', end: '07:00' };
  const defaultTiles = [
    { id: 'home', kind: 'link', title: 'Finch 的主页', url: 'https://finch0714.github.io/', size: 'large', color: 'blue' },
    { id: 'todo', kind: 'todo', title: '待办', width: 2, height: 2, color: 'sand' },
    { id: 'countdown', kind: 'countdown', title: '倒计时', width: 2, height: 1, color: 'mint' },
    { id: 'calendar', kind: 'calendar', title: '迷你日历', width: 2, height: 2, color: 'pine' },
    { id: 'github', kind: 'link', title: 'GitHub', url: 'https://github.com/', size: 'small', color: 'lavender' },
    { id: 'bilibili', kind: 'link', title: '哔哩哔哩', url: 'https://www.bilibili.com/', size: 'small', color: 'mint' },
  ];
  const weekdays = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
  const get = (id) => document.getElementById(id);
  const pad = (number) => String(number).padStart(2, '0');
  const minutes = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
  const isTime = (value) => typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
  const text = (value, max) => typeof value === 'string' ? value.trim().slice(0, max) : '';
  const pick = (value, options, fallback) => options.includes(value) ? value : fallback;

  function webUrl(value) {
    if (!/^https?:\/\/[^/\\?#]/i.test(value) || /[\x00-\x20\x7f\\]/.test(value)) return null;
    try {
      const url = new URL(value);
      return url.hostname && !url.username && !url.password ? url : null;
    } catch (error) {
      return null;
    }
  }

  function matchPreset(url) {
    if (!url) return null;
    const host = url.hostname.replace(/\.$/, '');
    return presets.find((preset) => preset.hosts.some((name) => host === name || host.endsWith(`.${name}`))) || null;
  }

  function imageUrl(value) {
    if (typeof value !== 'string') return '';
    const src = value.trim();
    if (src.length <= 2048) {
      const url = webUrl(src);
      if (url && url.href.length <= 2048) return url.href;
    }
    if (src.length > 1400000) return '';
    const data = /^data:image\/(png|jpeg|gif|webp|x-icon|vnd\.microsoft\.icon);base64,([A-Za-z0-9+/]+={0,2})$/i.exec(src);
    if (!data || data[2].length % 4 !== 0) return '';
    const header = atob(data[2].slice(0, 16));
    const signatures = {
      png: /^\x89PNG\r\n\x1a\n/,
      jpeg: /^\xff\xd8\xff/,
      gif: /^GIF8[79]a/,
      webp: /^RIFF[\s\S]{4}WEBP/,
      'x-icon': /^\x00\x00\x01\x00/,
      'vnd.microsoft.icon': /^\x00\x00\x01\x00/,
    };
    return signatures[data[1].toLowerCase()].test(header) ? src : '';
  }

  function brandColor(value) {
    if (value === 'transparent') return value;
    if (typeof value !== 'string') return '';
    if (/^#[a-f0-9]{3}$/i.test(value)) value = `#${value.slice(1).replace(/./g, '$&$&')}`;
    return /^#[a-f0-9]{6}$/i.test(value) ? value.toUpperCase() : '';
  }

  function searchUrl(template, query) {
    // Keep the host and protocol fixed when expanding user input.
    if (!template.includes('{q}') || /^https?:\/\/[^/?#]*\{q\}/i.test(template)) return null;
    const wellFormed = Array.from(query, (character) => /^[\uD800-\uDFFF]$/.test(character) ? '\uFFFD' : character).join('');
    return webUrl(template.split('{q}').join(encodeURIComponent(wellFormed)));
  }

  function storedItems(values, normalize) {
    const items = [];
    const ids = new Set();
    for (const value of values) {
      if (!value || typeof value !== 'object' || typeof value.id !== 'string' || !value.id || ids.has(value.id)) continue;
      const item = normalize(value);
      if (item) {
        items.push(item);
        ids.add(item.id);
      }
    }
    return items;
  }

  function integer(value, min, max, fallback) {
    return Number.isInteger(value) && value >= min && value <= max ? value : fallback;
  }

  function normalizeTimer(value = {}) {
    const duration = integer(value.duration, 1, maxTimer, 300);
    return {
      duration,
      remaining: integer(value.remaining, 0, duration, duration),
      paused: value.paused === true && value.remaining > 0,
      endsAt: integer(value.endsAt, 1, 8640000000000000, 0),
    };
  }

  function normalizeState(raw) {
    const value = raw && typeof raw === 'object' ? raw : {};
    const engines = storedItems(Array.isArray(value.engines) ? value.engines : [], (item) => {
      const title = text(item.title, 24);
      const template = text(item.template, 2048);
      return item.id !== bing.id && title && searchUrl(template, '示例') ? { id: item.id, title, template } : null;
    });
    const tiles = storedItems(Array.isArray(value.tiles) ? value.tiles : defaultTiles, (item) => {
      const kind = pick(item.kind, Object.keys(kinds));
      const title = text(item.title, 36);
      const url = kind === 'link' ? webUrl(text(item.url, 2048)) : null;
      if (!kind || !title || (kind === 'link' && !url)) return null;
      const [width, height] = legacySizes[pick(item.size, Object.keys(legacySizes), 'small')];
      const tile = {
        id: item.id, kind, title, color: pick(item.color, colors, 'blue'),
        anchors: {},
        width: integer(item.width, 1, maxWidth, width),
        height: integer(item.height, 1, maxHeight, height),
      };
      for (const columns of [2, 4, 6]) {
        const anchor = item.anchors && item.anchors[columns];
        if (anchor && Number.isInteger(anchor.row) && anchor.row >= 0 && anchor.row < 10000 &&
            Number.isInteger(anchor.column) && anchor.column >= 0 && anchor.column < columns) {
          tile.anchors[columns] = { row: anchor.row, column: anchor.column };
        }
      }
      if (kind === 'link') {
        const icon = imageUrl(item.iconUrl);
        Object.assign(tile, {
          url: url.href,
          iconUrl: icon,
          iconText: text(item.iconText, 12),
          artMode: pick(item.artMode, ['logo', 'cover'], icon && item.iconMode === 'cover' ? 'cover' : 'logo'),
          brandColor: brandColor(item.brandColor),
          localArtOnly: item.localArtOnly === true,
        });
      } else if (kind === 'note') {
        tile.note = text(item.note, 500);
      } else if (kind === 'todo') {
        tile.tasks = storedItems(Array.isArray(item.tasks) ? item.tasks : [], (task) => {
          const title = text(task.title, 120);
          return title ? { id: task.id, title, done: task.done === true } : null;
        });
      } else if (kind === 'countdown') {
        tile.timer = normalizeTimer(item.timer || {});
      }
      return tile;
    });
    const theme = value.theme || {};
    const validHours = isTime(theme.start) && isTime(theme.end) && theme.start !== theme.end;
    return {
      engines, tiles,
      tileGap: integer(value.tileGap, 0, maxGap, 0),
      tileSideInset: integer(value.tileSideInset, automaticTileInset, maxTileInset, automaticTileInset),
      tileOpacity: integer(value.tileOpacity, 0, 100, 100),
      wallpaperOpacity: integer(value.wallpaperOpacity, 0, 100, 100),
      wallpaperCoexist: value.wallpaperCoexist === true,
      clockFont: text(value.clockFont, 80),
      clockSize: integer(value.clockSize, 24, 240, 0),
      faviconFallback: pick(value.faviconFallback, ['direct', 'google'], 'direct'),
      engineId: engines.some((engine) => engine.id === value.engineId) ? value.engineId : bing.id,
      theme: {
        mode: pick(theme.mode, ['scheduled', 'light', 'dark'], defaultTheme.mode),
        start: validHours ? theme.start : defaultTheme.start,
        end: validHours ? theme.end : defaultTheme.end,
      },
    };
  }

  function isDark(theme, now) {
    if (theme.mode !== 'scheduled') return theme.mode === 'dark';
    const current = now.getHours() * 60 + now.getMinutes();
    const start = minutes(theme.start);
    const end = minutes(theme.end);
    return start < end ? current >= start && current < end : current >= start || current < end;
  }

  function setMessage(element, message) {
    element.textContent = message;
    element.hidden = !message;
  }

  let state;
  let savedState;
  try {
    savedState = localStorage.getItem(storageKey);
    state = normalizeState(JSON.parse(savedState));
  } catch (error) {
    state = normalizeState(null);
    setMessage(get('storage-warning'), '无法读取已保存的配置，已载入默认设置。');
  }

  const tiles = get('tiles');
  const themeToggle = get('theme-toggle');
  const board = get('board');
  const revealedTiles = new Set();
  const tileRevealObserver = typeof IntersectionObserver === 'function'
    ? new IntersectionObserver((entries, observer) => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting || !tiles.contains(target) || board.hidden) continue;
        observer.unobserve(target);
        const id = target.dataset.tileId;
        if (revealedTiles.has(id)) continue;
        revealedTiles.add(id);
        target.classList.add('tile-entered');
      }
    }) : null;
  const tileMenu = get('tile-menu');
  const resizePreview = get('resize-preview');
  const previewEdges = Array.from(resizePreview.children);
  const siteArt = new Map();
  const tileDialog = get('tile-dialog');
  const tileForm = get('tile-form');
  const tileFields = tileForm.elements;
  const settings = get('settings-dialog');
  const themeForm = get('theme-form');
  const themeFields = themeForm.elements;
  const engineSelect = get('engine');
  const engineList = get('engine-list');
  const engineForm = get('engine-form');
  const engineFields = engineForm.elements;
  const deleteDialog = get('delete-dialog');
  const queryInput = get('query');
  let menuTrigger = null;
  let touchPress = null;
  let suppressTouchClick = false;
  let tileId = null;
  let customTileSize = false;
  let engineId = null;
  let pendingDelete = null;
  let feedbackTimer;
  let displayedDate;
  const sizeForm = get('size-form');
  const sizeFields = sizeForm.elements;
  const calendarViews = new Map();
  const calendarDraws = new Map();
  const timerViews = new Map();
  let sizedTile = null;
  let sizeTrigger = null;
  let resizeDrag = null;
  let layoutColumns = 0;
  const clockToggle = get('clock-toggle');
  const wallpaper = get('wallpaper');
  const wallpaperSource = get('wallpaper-source');
  const wallpaperFile = get('wallpaper-file');
  const wallpaperUrl = get('wallpaper-url');
  let wallpaperObjectUrl = '';
  let wallpaperOnly = false;

  function announce(message, statusId) {
    if (statusId || settings.open) {
      get(statusId || 'settings-feedback').textContent = message;
      return;
    }
    get('feedback').textContent = message;
    clearTimeout(feedbackTimer);
    feedbackTimer = setTimeout(() => { get('feedback').textContent = ''; }, 3200);
  }

  function save(message, statusId, nextState = state) {
    try {
      if (nextState !== state && localStorage.getItem(storageKey) !== savedState) {
        announce('另一标签页已更新配置，请刷新此页后重新导入。', statusId);
        return false;
      }
      const serialized = JSON.stringify(nextState);
      localStorage.setItem(storageKey, serialized);
      savedState = serialized;
    } catch (error) {
      const warning = nextState === state ? '更改已在当前页面生效，刷新后可能丢失。' : '无法保存导入的磁贴，请检查浏览器存储后重试。';
      setMessage(get('storage-warning'), warning);
      announce(warning, statusId);
      return false;
    }
    state = nextState;
    setMessage(get('storage-warning'), '');
    announce(message, statusId);
    return true;
  }

  function newId() {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  }

  function make(tag, className, value) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (value) element.textContent = value;
    return element;
  }

  function action(label, callback, accessibleLabel) {
    const button = make('button', 'button compact', label);
    button.type = 'button';
    if (accessibleLabel) button.setAttribute('aria-label', accessibleLabel);
    button.addEventListener('click', callback);
    return button;
  }

  function dateKey(now) {
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  }

  function updateDates(now) {
    const key = dateKey(now);
    const weekday = weekdays[now.getDay()];
    const today = get('today');
    today.dateTime = key;
    today.textContent = `${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日 · ${weekday}`;
    for (const card of tiles.querySelectorAll('.tile-date')) {
      card.dateTime = key;
      card.firstElementChild.textContent = pad(now.getDate());
      card.lastElementChild.textContent = `${now.getMonth() + 1}月 · ${weekday}`;
    }
    for (const draw of calendarDraws.values()) draw(now);
    displayedDate = key;
  }

  function refreshTime() {
    const now = new Date();
    const time = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
    const clock = get('clock');
    clock.dateTime = time;
    clock.textContent = time;
    if (dateKey(now) !== displayedDate) updateDates(now);
    const dark = isDark(state.theme, now);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    const themeLabel = dark ? '切换日间主题' : '切换夜间主题';
    themeToggle.firstElementChild.textContent = dark ? '☀' : '☾';
    themeToggle.setAttribute('aria-label', themeLabel);
    themeToggle.title = state.theme.mode === 'scheduled' ? `${themeLabel}，暂停按时段切换` : themeLabel;
    updateTimers(now.getTime());
  }

  function readSiteArt(origin) {
    if (siteArt.has(origin)) return siteArt.get(origin);
    const request = (async () => {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 2200);
      try {
        const response = await fetch(origin, {
          mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer', signal: controller.signal,
        });
        if (!response.ok || !/^text\/html\b/i.test(response.headers.get('content-type') || '')) return null;
        const template = make('template');
        template.innerHTML = await response.text();
        const head = template.content;
        const media = (selector, attribute) => {
          const value = head.querySelector(selector)?.getAttribute(attribute);
          if (!value) return '';
          try {
            const url = webUrl(new URL(value, response.url).href);
            return url ? url.href : '';
          } catch (error) {
            return '';
          }
        };
        const theme = head.querySelector('meta[name="theme-color"]:not([media])')?.content.trim() || '';
        const color = /^#[a-f0-9]{3}$/i.test(theme)
          ? brandColor(`#${theme.slice(1).replace(/./g, '$&$&')}`) : brandColor(theme);
        return {
          color,
          image: media('meta[property="og:image:secure_url"]', 'content') || media('meta[property="og:image"]', 'content'),
          icon: media('link[rel~="apple-touch-icon"]', 'href') || media('link[rel~="icon"]', 'href'),
        };
      } catch (error) {
        return null;
      } finally {
        clearTimeout(timeout);
      }
    })();
    siteArt.set(origin, request);
    return request;
  }

  function setBrandColor(item, color, markFilter) {
    if (!color) return;
    item.style.setProperty('--brand-color', color);
    if (color === 'transparent') return;
    const channels = color.slice(1).match(/../g).map((channel) => {
      const value = parseInt(channel, 16) / 255;
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    const brightness = channels[0] * .2126 + channels[1] * .7152 + channels[2] * .0722;
    item.style.setProperty('--brand-ink', brightness > .179 ? '#111' : '#fff');
    item.style.setProperty('--brand-mark-filter', markFilter || (brightness > .179 ? 'brightness(0)' : 'brightness(0) invert(1)'));
  }

  function renderLink(item, face, tile) {
    const url = new URL(tile.url);
    const preset = matchPreset(url);
    face.href = url.href;
    if (tile.localArtOnly) face.referrerPolicy = 'no-referrer';
    face.setAttribute('aria-label', tile.title);
    face.setAttribute('aria-haspopup', 'menu');
    face.classList.add('website-art');
    if (tile.brandColor) setBrandColor(item, tile.brandColor, preset && preset.markFilter);
    else if (preset) setBrandColor(item, preset.color, preset.markFilter);

    const fallback = make('span', 'link-fallback', tile.iconText || Array.from(tile.title)[0].toUpperCase());
    if (tile.iconText && Array.from(tile.iconText).length > 1) fallback.classList.add('link-fallback-text');
    fallback.setAttribute('aria-hidden', 'true');
    const picture = make('img', 'link-image');
    picture.alt = '';
    picture.draggable = false;
    picture.decoding = 'async';
    picture.referrerPolicy = 'no-referrer';
    picture.hidden = true;
    const name = make('span', 'link-name', tile.title);
    name.setAttribute('aria-hidden', 'true');
    face.append(fallback, picture, name);

    const sources = [];
    const addSource = (src, style = '') => {
      if (src && !sources.some((source) => source.src === src)) sources.push({ src, style });
    };
    if (tile.iconUrl) addSource(tile.iconUrl, tile.artMode === 'cover' ? 'full-bleed' : '');
    const addRepoArt = (path, style) => {
      if (!tile.localArtOnly && location.protocol !== 'file:') {
        addSource(`https://jsd.cdn.noisework.cn/gh/Finch0714/finch0714.github.io@0c34bf2ef3ebec97ce31d3a8808503cc8b866d49/${path}`, style);
      }
      addSource(`./${path}`, style);
    };
    if (preset) {
      const brandAsset = preset.asset || `${preset.id}.svg`;
      addRepoArt(`assets/startpage-brands/${brandAsset}`, preset.wordmark ? 'brand-mark brand-wordmark' : 'brand-mark');
    } else if (!tile.localArtOnly && ['finch0714.github.io', 'finch.xn--0iv.gay'].includes(url.hostname)) {
      addRepoArt('apple-touch-icon.png');
    }
    let nextIndex = 0;
    let triedSite = false;
    async function nextImage() {
      if (nextIndex === sources.length && !triedSite && !tile.localArtOnly) {
        triedSite = true;
        const metadata = preset ? null : await readSiteArt(url.origin);
        if (!face.isConnected) return;
        if (!tile.brandColor && metadata) setBrandColor(item, metadata.color);
        if (metadata) {
          addSource(metadata.image);
          addSource(metadata.icon);
        }
        addSource(`${url.origin}/favicon.ico`, 'site-favicon');
        if (state.faviconFallback === 'google') {
          addSource(`https://www.google.com/s2/favicons?domain=${encodeURIComponent(url.hostname)}&sz=128`, 'site-favicon');
        }
      }
      if (nextIndex >= sources.length) return;
      const source = sources[nextIndex++];
      picture.className = ['link-image', source.style].filter(Boolean).join(' ');
      picture.src = source.src;
    }
    picture.addEventListener('load', () => {
      picture.hidden = false;
      fallback.hidden = true;
    });
    picture.addEventListener('error', () => {
      if (face.isConnected) nextImage();
    });
    nextImage();
  }

  function renderTodo(face, tile) {
    const form = make('form', 'widget-input');
    const input = make('input');
    input.required = true;
    input.maxLength = 120;
    input.placeholder = '添加待办';
    input.setAttribute('aria-label', `${tile.title}的待办事项`);
    const add = make('button', 'button compact', '＋');
    add.type = 'submit';
    add.setAttribute('aria-label', '添加待办');
    form.append(input, add);
    const list = make('ul', 'task-list');
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const title = text(input.value, 120);
      if (!title) return;
      const task = { id: newId(), title, done: false };
      tile.tasks.push(task);
      appendTask(task);
      input.value = '';
      save('待办已添加');
      input.focus();
    });
    function appendTask(task) {
      const row = make('li', 'task-row');
      const label = make('label');
      const check = make('input');
      check.type = 'checkbox';
      check.checked = task.done;
      check.addEventListener('change', () => {
        task.done = check.checked;
        save(task.done ? '待办已完成' : '待办已恢复');
      });
      label.append(check, make('span', '', task.title));
      const remove = action('×', () => {
        tile.tasks = tile.tasks.filter((entry) => entry !== task);
        const next = row.nextElementSibling || row.previousElementSibling;
        row.remove();
        (next ? next.querySelector('button') : input).focus();
        save('待办已删除');
      }, `删除待办 ${task.title}`);
      row.append(label, remove);
      list.append(row);
    }
    for (const task of tile.tasks) appendTask(task);
    face.append(form, list);
  }

  function secondsLeft(timer, now) {
    return timer.endsAt ? Math.min(timer.duration, Math.max(0, Math.ceil((timer.endsAt - now) / 1000))) : timer.remaining;
  }

  function updateTimers(now) {
    for (const draw of timerViews.values()) draw(now);
  }

  function renderCountdown(face, tile) {
    const timer = tile.timer;
    const readout = make('span', 'countdown-value');
    readout.setAttribute('role', 'timer');
    const form = make('form', 'widget-input timer-input');
    const input = make('input');
    input.type = 'number';
    input.min = '1';
    input.max = '1440';
    input.step = '1';
    input.required = true;
    input.inputMode = 'numeric';
    input.value = String(Math.ceil(timer.duration / 60));
    input.setAttribute('aria-label', `${tile.title}的分钟数`);
    const start = make('button', 'button compact');
    start.type = 'submit';
    const reset = action('重置', () => {
      timer.endsAt = 0;
      timer.paused = false;
      timer.remaining = timer.duration;
      input.value = String(Math.ceil(timer.duration / 60));
      draw(Date.now());
      save('倒计时已重置');
    });
    function draw(now) {
      const left = secondsLeft(timer, now);
      const finished = timer.endsAt && left === 0;
      if (finished) {
        timer.endsAt = 0;
        timer.remaining = 0;
        save(`「${tile.title}」时间到`);
      }
      const hours = Math.floor(left / 3600);
      const value = `${hours ? `${pad(hours)}:` : ''}${pad(Math.floor(left / 60) % 60)}:${pad(left % 60)}`;
      if (readout.textContent !== value) readout.textContent = value;
      const label = timer.endsAt ? '暂停' : timer.paused ? '继续' : '开始';
      if (start.textContent !== label) start.textContent = label;
      input.disabled = Boolean(timer.endsAt || timer.paused);
    }
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const now = Date.now();
      if (timer.endsAt) {
        timer.remaining = secondsLeft(timer, now);
        if (!timer.remaining) {
          draw(now);
          return;
        }
        timer.endsAt = 0;
        timer.paused = true;
        draw(now);
        save('倒计时已暂停');
      } else {
        const resuming = timer.paused;
        if (!resuming) timer.remaining = timer.duration = input.valueAsNumber * 60;
        timer.paused = false;
        timer.endsAt = now + timer.remaining * 1000;
        draw(now);
        save(resuming ? '倒计时已继续' : '倒计时已开始');
      }
    });
    form.append(input, make('span', '', '分'), start, reset);
    face.append(readout, form);
    timerViews.set(tile.id, draw);
    draw(Date.now());
  }

  function renderCalendar(face, tile) {
    const month = make('span', 'calendar-month');
    month.setAttribute('aria-live', 'polite');
    const days = make('div', 'calendar-grid');
    const changeMonth = (offset) => {
      const shown = calendarViews.get(tile.id) || new Date();
      calendarViews.set(tile.id, new Date(shown.getFullYear(), shown.getMonth() + offset, 1));
      draw();
    };
    const controls = make('div', 'calendar-controls');
    controls.append(action('‹', () => changeMonth(-1), '上个月'), month,
      action('›', () => changeMonth(1), '下个月'), action('今天', () => {
        calendarViews.delete(tile.id);
        draw();
      }));
    function draw(now = new Date()) {
      const shown = calendarViews.get(tile.id) || now;
      const year = shown.getFullYear();
      const index = shown.getMonth();
      month.textContent = `${year}年${index + 1}月`;
      const firstDay = (new Date(year, index, 1).getDay() + 6) % 7;
      const lastDay = new Date(year, index + 1, 0).getDate();
      days.replaceChildren();
      for (const weekday of ['一', '二', '三', '四', '五', '六', '日']) days.append(make('span', 'calendar-weekday', weekday));
      for (let i = 0; i < firstDay; i++) days.append(make('span'));
      for (let day = 1; day <= lastDay; day++) {
        const key = dateKey(new Date(year, index, day));
        const cell = make('time', 'calendar-day', String(day));
        cell.dateTime = key;
        if (key === dateKey(now)) cell.setAttribute('aria-current', 'date');
        days.append(cell);
      }
    }
    face.append(controls, days);
    calendarDraws.set(tile.id, draw);
  }

  function setTileDimensions(item, tile) {
    item.style.setProperty('--width', tile.width);
    item.style.setProperty('--height', tile.height);
  }

  function renderTiles() {
    closeSize(false);
    closeMenu(false);
    if (tileRevealObserver) tileRevealObserver.disconnect();
    tiles.replaceChildren();
    timerViews.clear();
    calendarDraws.clear();
    get('empty-tiles').hidden = state.tiles.length > 0;
    state.tiles.forEach((tile) => {
      const item = make('li', 'tile');
      item.dataset.tileId = tile.id;
      item.addEventListener('pointerenter', (event) => {
        if (event.pointerType === 'mouse') item.classList.add('mouse-hover');
      });
      item.addEventListener('pointerleave', (event) => {
        if (event.pointerType === 'mouse') item.classList.remove('mouse-hover');
      });
      item.tabIndex = tile.kind === 'link' ? -1 : 0;
      if (tile.kind !== 'link') item.setAttribute('aria-haspopup', 'menu');
      item.dataset.color = tile.color;
      item.dataset.kind = tile.kind;
      setTileDimensions(item, tile);
      const face = make(tile.kind === 'link' ? 'a' : 'div', 'tile-face');
      const title = make('h3', 'tile-title', tile.title);
      if (tile.kind === 'link') {
        renderLink(item, face, tile);
      } else if (['todo', 'countdown', 'calendar'].includes(tile.kind)) {
        face.classList.add('widget-face');
        face.append(title);
        if (tile.kind === 'todo') renderTodo(face, tile);
        if (tile.kind === 'countdown') renderCountdown(face, tile);
        if (tile.kind === 'calendar') renderCalendar(face, tile);
      } else if (tile.kind === 'date') {
        const date = make('time', 'tile-date');
        date.append(make('span', 'date-number'), make('span', 'date-detail'));
        face.append(title, date);
      } else if (tile.kind === 'note') {
        const note = make('p', 'tile-note', tile.note || '空白便笺');
        note.tabIndex = 0;
        note.setAttribute('aria-label', tile.title);
        face.append(title, note);
      } else {
        face.append(make('span', 'tile-kind', kinds[tile.kind]), title);
      }
      item.append(face);
      for (const edge of ['left', 'right', 'top', 'bottom']) {
        const handle = make('span', 'resize-handle');
        handle.dataset.edge = edge;
        handle.setAttribute('aria-hidden', 'true');
        handle.addEventListener('pointerdown', (event) => startResize(event, item, tile, edge));
        handle.addEventListener('pointermove', moveResize);
        handle.addEventListener('pointerup', (event) => {
          moveResize(event);
          if (resizeDrag && event.pointerId === resizeDrag.pointerId) finishResize(true);
        });
        for (const type of ['pointercancel', 'lostpointercapture']) {
          handle.addEventListener(type, (event) => {
            if (resizeDrag && event.pointerId === resizeDrag.pointerId) finishResize(false);
          });
        }
        item.append(handle);
      }
      tiles.append(item);
      if (tileRevealObserver && !revealedTiles.has(tile.id)) tileRevealObserver.observe(item);
    });
    applyTileAnchors();
    updateDates(new Date());
  }

  function gridColumns() {
    return Number(getComputedStyle(tiles).getPropertyValue('--columns')) || maxWidth;
  }

  function tileArea(tile, anchor, columns) {
    const width = Math.min(tile.width, columns);
    return { ...anchor, right: anchor.column + width, bottom: anchor.row + tile.height };
  }

  function areasOverlap(a, b) {
    return a.column < b.right && b.column < a.right && a.row < b.bottom && b.row < a.bottom;
  }

  function applyTileAnchors() {
    // Reserve the snapped cells before the grid places the remaining tiles.
    const columns = layoutColumns = gridColumns();
    const reserved = [];
    state.tiles.forEach((tile, index) => {
      const item = tiles.children[index];
      item.style.removeProperty('grid-column-start');
      item.style.removeProperty('grid-row-start');
      const anchor = tile.anchors[columns];
      if (!anchor) return;
      const area = tileArea(tile, anchor, columns);
      if (area.right > columns || reserved.some((other) => areasOverlap(area, other))) return;
      reserved.push(area);
      item.style.gridColumnStart = anchor.column + 1;
      item.style.gridRowStart = anchor.row + 1;
    });
  }

  function syncSizeForm(width, height) {
    sizeFields.width.value = width;
    sizeFields.height.value = height;
    const columns = gridColumns();
    get('size-hint').textContent = width > columns
      ? `当前布局最多显示 ${columns} 列，较宽窗口会恢复保存的宽度。`
      : '拖动任意一边预览，松开后吸附到网格。';
  }

  function openSize(tile, item, trigger) {
    closeSize(false);
    sizedTile = tile;
    sizeTrigger = trigger;
    item.classList.add('size-selected');
    get('size-title').textContent = `调整「${tile.title}」的尺寸`;
    const rect = item.getBoundingClientRect();
    sizeForm.classList.toggle('size-panel-top', (rect.top + rect.bottom) / 2 > window.innerHeight / 2);
    syncSizeForm(tile.width, tile.height);
    sizeForm.hidden = false;
    const focusTarget = window.matchMedia('(pointer: coarse)').matches ? get('size-title') : sizeFields.width;
    focusTarget.focus({ preventScroll: true });
  }

  function closeSize(restoreFocus = true) {
    if (!sizedTile) return;
    finishResize(false);
    const item = tiles.querySelector('.size-selected');
    if (item) item.classList.remove('size-selected');
    sizeForm.hidden = true;
    if (restoreFocus) (sizeTrigger && sizeTrigger.isConnected ? sizeTrigger : item || board).focus({ preventScroll: true });
    sizedTile = null;
    sizeTrigger = null;
  }

  function startResize(event, item, tile, edge) {
    if (!event.isPrimary || event.button !== 0 || resizeDrag) return;
    event.preventDefault();
    const handle = event.currentTarget;
    const grid = tiles.getBoundingClientRect();
    const rect = item.getBoundingClientRect();
    const style = getComputedStyle(tiles);
    const columns = Number(style.getPropertyValue('--columns')) || maxWidth;
    const columnGap = parseFloat(style.columnGap) || 0;
    const rowGap = parseFloat(style.rowGap) || 0;
    const columnStep = (grid.width + columnGap) / columns;
    const rowStep = (rect.height + rowGap) / tile.height;
    const column = Math.round((rect.left - grid.left) / columnStep);
    const row = Math.round((rect.top - grid.top) / rowStep);
    const horizontal = edge === 'left' || edge === 'right';
    const leading = edge === 'left' || edge === 'top';
    const span = horizontal ? Math.min(columns, tile.width) : tile.height;
    const maxSpan = horizontal
      ? (leading ? column + span : columns - column)
      : (leading ? Math.min(maxHeight, row + span) : maxHeight);
    const position = horizontal ? event.clientX : event.clientY;
    handle.setPointerCapture(event.pointerId);
    resizeDrag = {
      handle, item, tile, rect, column, row, horizontal, leading, span, maxSpan,
      pointerId: event.pointerId, start: position, position,
      scrollX: window.scrollX, scrollY: window.scrollY,
      step: horizontal ? columnStep : rowStep, gap: horizontal ? columnGap : rowGap,
      pixels: horizontal ? rect.width : rect.height,
      frame: 0,
    };
    item.classList.add('tile-resizing');
    paintResize();
    resizePreview.hidden = false;
  }

  function resizePixels(drag) {
    const scroll = drag.horizontal ? window.scrollX - drag.scrollX : window.scrollY - drag.scrollY;
    const distance = drag.position - drag.start + scroll;
    const change = drag.leading ? -distance : distance;
    return Math.max(drag.step - drag.gap, Math.min(drag.maxSpan * drag.step - drag.gap, drag.pixels + change));
  }

  function paintResize() {
    const drag = resizeDrag;
    drag.frame = 0;
    const pixels = resizePixels(drag);
    const shift = drag.leading ? drag.pixels - pixels : 0;
    const x = drag.rect.left + drag.scrollX - window.scrollX + (drag.horizontal ? shift : 0);
    const y = drag.rect.top + drag.scrollY - window.scrollY + (drag.horizontal ? 0 : shift);
    const width = drag.horizontal ? pixels : drag.rect.width;
    const height = drag.horizontal ? drag.rect.height : pixels;
    resizePreview.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    previewEdges[0].style.transform = `scaleX(${width})`;
    previewEdges[1].style.transform = `translateY(${height - 2}px) scaleX(${width})`;
    previewEdges[2].style.transform = `scaleY(${height})`;
    previewEdges[3].style.transform = `translateX(${width - 2}px) scaleY(${height})`;
  }

  function queueResizePaint() {
    if (resizeDrag && !resizeDrag.frame) resizeDrag.frame = requestAnimationFrame(paintResize);
  }

  function moveResize(event) {
    const drag = resizeDrag;
    if (!drag || event.pointerId !== drag.pointerId) return;
    drag.position = drag.horizontal ? event.clientX : event.clientY;
    queueResizePaint();
  }

  function finishResize(commit) {
    const drag = resizeDrag;
    if (!drag) return;
    resizeDrag = null;
    if (drag.frame) cancelAnimationFrame(drag.frame);
    if (drag.handle.hasPointerCapture(drag.pointerId)) drag.handle.releasePointerCapture(drag.pointerId);
    resizePreview.hidden = true;
    drag.item.classList.remove('tile-resizing');
    if (!commit) return;
    // A span includes its internal gaps and ends before the next gap.
    const span = Math.round((resizePixels(drag) + drag.gap) / drag.step);
    if (span === drag.span) return;
    const shift = drag.leading ? drag.span - span : 0;
    const anchor = { column: drag.column, row: drag.row };
    if (drag.horizontal) anchor.column += shift;
    else anchor.row += shift;
    saveDimensions(drag.tile, drag.item,
      drag.horizontal ? span : drag.tile.width, drag.horizontal ? drag.tile.height : span, anchor);
  }

  function saveDimensions(tile, item, width, height, anchor) {
    if (width !== tile.width || height !== tile.height) tile.anchors = {};
    tile.width = width;
    tile.height = height;
    if (anchor) {
      const columns = gridColumns();
      const area = tileArea(tile, anchor, columns);
      for (const other of state.tiles) {
        const previous = other.anchors[columns];
        if (previous && areasOverlap(area, tileArea(other, previous, columns))) delete other.anchors[columns];
      }
      tile.anchors[columns] = anchor;
    }
    setTileDimensions(item, tile);
    applyTileAnchors();
    syncSizeForm(width, height);
    save(`「${tile.title}」尺寸已保存为 ${width} × ${height}`);
  }

  sizeForm.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!sizedTile || resizeDrag) return;
    saveDimensions(sizedTile, tiles.querySelector('.size-selected'), sizeFields.width.valueAsNumber, sizeFields.height.valueAsNumber);
    closeSize();
  });
  get('size-close').addEventListener('click', () => closeSize());
  document.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || event.key !== 'Escape' || sizeForm.hidden || tileDialog.open || settings.open || deleteDialog.open) return;
    event.preventDefault();
    if (resizeDrag) finishResize(false);
    else closeSize();
  });
  window.addEventListener('resize', () => {
    finishResize(false);
    closeMenu();
    if (gridColumns() !== layoutColumns) applyTileAnchors();
    if (sizedTile) syncSizeForm(sizeFields.width.valueAsNumber, sizeFields.height.valueAsNumber);
  });
  window.addEventListener('scroll', () => {
    queueResizePaint();
    closeMenu();
  }, { passive: true });

  function focusTile(index) {
    const item = tiles.children[index];
    ((item && (item.querySelector('a.tile-face') || item)) || board).focus();
  }

  function moveTile(index, offset) {
    const destination = index + offset;
    const [tile] = state.tiles.splice(index, 1);
    state.tiles.splice(destination, 0, tile);
    for (const entry of state.tiles) entry.anchors = {};
    renderTiles();
    focusTile(destination);
    save(`「${tile.title}」已移到第 ${destination + 1} 位`);
  }

  function closeMenu(restoreFocus = true) {
    if (tileMenu.hidden) return;
    tileMenu.hidden = true;
    if (restoreFocus && menuTrigger && menuTrigger.isConnected) menuTrigger.focus({ preventScroll: true });
    menuTrigger = null;
  }

  function menuContext(target) {
    if (board.hidden) return null;
    if (target.closest('form, dialog, input, textarea, select, button, label, [contenteditable]:not([contenteditable="false"])')) return null;
    const item = target.closest('.tile');
    if (!item && !target.matches('body, html, .shell, main, .topbar, .hero, #board, #tiles, #empty-tiles')) return null;
    const index = item ? Array.prototype.indexOf.call(tiles.children, item) : -1;
    const trigger = item ? item.querySelector('a.tile-face') || item : board;
    return { item, index, trigger };
  }

  function openMenu(context, x, y) {
    closeMenu(false);
    closeSize(false);
    const { item, index, trigger } = context;
    menuTrigger = trigger;
    tileMenu.replaceChildren();
    tileMenu.removeAttribute('aria-labelledby');
    const addItem = (label, callback, disabled = false) => {
      const button = action(label, () => {
        closeMenu();
        callback();
      });
      button.setAttribute('role', 'menuitem');
      button.tabIndex = -1;
      button.disabled = disabled;
      tileMenu.append(button);
    };
    if (item) {
      const tile = state.tiles[index];
      if (tile.kind === 'link') {
        const title = make('div', 'tile-menu-title', tile.title);
        title.id = 'tile-menu-title';
        title.setAttribute('role', 'presentation');
        tileMenu.append(title);
        tileMenu.setAttribute('aria-labelledby', title.id);
      }
      addItem('编辑磁贴', () => openTile(tile));
      addItem('调整尺寸', () => openSize(tile, item, trigger));
      addItem('前移', () => moveTile(index, -1), index === 0);
      addItem('后移', () => moveTile(index, 1), index === state.tiles.length - 1);
      addItem('删除磁贴', () => confirmDelete(tile.title, () => {
        calendarViews.delete(tile.id);
        state.tiles.splice(index, 1);
        renderTiles();
        save('磁贴已删除');
        focusTile(Math.min(index, state.tiles.length - 1));
      }));
    } else {
      addItem('添加磁贴', () => openTile(null));
    }
    tileMenu.style.left = tileMenu.style.top = '0px';
    tileMenu.hidden = false;
    const rect = tileMenu.getBoundingClientRect();
    const viewport = document.documentElement;
    tileMenu.style.left = `${Math.max(8, Math.min(x, viewport.clientWidth - rect.width - 8))}px`;
    tileMenu.style.top = `${Math.max(8, Math.min(y, viewport.clientHeight - rect.height - 8))}px`;
    tileMenu.querySelector('button').focus({ preventScroll: true });
  }

  document.addEventListener('contextmenu', (event) => {
    const fromTouch = Boolean(touchPress) || event.pointerType === 'touch' ||
      Boolean(event.sourceCapabilities && event.sourceCapabilities.firesTouchEvents);
    cancelTouchPress();
    if (event.target.closest('#tile-menu')) {
      event.preventDefault();
      return;
    }
    const context = menuContext(event.target);
    if (!context || event.defaultPrevented) return;
    event.preventDefault();
    if (suppressTouchClick || resizeDrag) return;
    suppressTouchClick = fromTouch;
    openMenu(context, event.clientX, event.clientY);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return;
    const context = menuContext(event.target);
    if (!context) return;
    event.preventDefault();
    const rect = context.trigger.getBoundingClientRect();
    openMenu(context, rect.left, rect.top + Math.min(rect.height, 24));
  });
  tileMenu.addEventListener('keydown', (event) => {
    const items = Array.from(tileMenu.querySelectorAll('button:enabled'));
    const index = items.indexOf(document.activeElement);
    if (event.key === 'Tab') {
      closeMenu();
      return;
    }
    if (event.key === 'Escape') closeMenu();
    else if (event.key === 'Home') items[0].focus();
    else if (event.key === 'End') items[items.length - 1].focus();
    else if (event.key === 'ArrowDown') items[(index + 1) % items.length].focus();
    else if (event.key === 'ArrowUp') items[(index - 1 + items.length) % items.length].focus();
    else return;
    event.preventDefault();
  });

  function cancelTouchPress() {
    if (!touchPress) return;
    clearTimeout(touchPress.timer);
    touchPress = null;
  }

  document.addEventListener('pointerdown', (event) => {
    suppressTouchClick = false;
    cancelTouchPress();
    if (!event.target.closest('#tile-menu')) closeMenu(false);
    if (event.pointerType !== 'touch' || !event.isPrimary || event.target.closest('.resize-handle')) return;
    const context = menuContext(event.target);
    if (!context) return;
    const { clientX: x, clientY: y, pointerId } = event;
    const timer = setTimeout(() => {
      touchPress = null;
      if (!context.trigger.isConnected) return;
      suppressTouchClick = true;
      openMenu(context, x, y);
    }, 550);
    touchPress = { timer, x, y, pointerId };
  });
  document.addEventListener('pointermove', (event) => {
    if (touchPress && event.pointerId === touchPress.pointerId &&
        Math.hypot(event.clientX - touchPress.x, event.clientY - touchPress.y) > 10) cancelTouchPress();
  });
  for (const type of ['pointerup', 'pointercancel']) document.addEventListener(type, cancelTouchPress);
  document.addEventListener('click', (event) => {
    if (!suppressTouchClick || event.detail === 0) return;
    suppressTouchClick = false;
    event.preventDefault();
    event.stopPropagation();
  }, true);

  function updateTileFields() {
    const kind = tileFields.kind.value;
    const link = kind === 'link';
    get('tile-brand-fields').hidden = !link;
    get('tile-art-fields').hidden = !link;
    for (const name of ['preset', 'url', 'iconUrl', 'artMode', 'brandColor']) tileFields[name].disabled = !link;
    tileFields.url.required = link;
    updatePreset();
    get('tile-note-field').hidden = kind !== 'note';
    tileFields.note.disabled = kind !== 'note';
  }

  function updatePreset() {
    const url = webUrl(tileFields.url.value.trim());
    const preset = matchPreset(url);
    tileFields.preset.value = preset ? preset.id : '';
    get('tile-brand-hint').textContent = preset
      ? `已识别 ${preset.title} · ${preset.color}`
      : url ? '尝试读取网站图片与主题色，或使用网站图标。' : '';
  }

  for (const preset of presets) tileFields.preset.add(new Option(preset.title, preset.id));
  tileFields.url.addEventListener('input', updatePreset);
  tileFields.url.addEventListener('change', () => {
    const preset = matchPreset(webUrl(tileFields.url.value.trim()));
    if (preset && !tileFields.title.value.trim()) tileFields.title.value = preset.title;
  });
  tileFields.preset.addEventListener('change', () => {
    const preset = presets.find((entry) => entry.id === tileFields.preset.value);
    if (!preset) {
      tileFields.url.focus();
      return;
    }
    const previous = matchPreset(webUrl(tileFields.url.value.trim()));
    if (!tileFields.title.value.trim() || (previous && tileFields.title.value === previous.title)) {
      tileFields.title.value = preset.title;
    }
    if (previous !== preset) tileFields.url.value = preset.url;
    updatePreset();
  });

  function openTile(tile) {
    tileId = tile ? tile.id : null;
    customTileSize = false;
    tileForm.reset();
    get('tile-dialog-title').textContent = tile ? '编辑磁贴' : '添加磁贴';
    if (tile) {
      for (const name of ['kind', 'title', 'url', 'iconUrl', 'artMode', 'brandColor', 'note', 'width', 'height', 'color']) {
        if (tile[name] !== undefined) tileFields[name].value = tile[name];
      }
    }
    setMessage(get('tile-error'), '');
    updateTileFields();
    tileDialog.showModal();
  }

  function readItabTiles(data, existing) {
    const groups = data && data.navConfig;
    if (!Array.isArray(groups) || !groups.every((group) => group && Array.isArray(group.children))) {
      return null;
    }
    const tiles = existing.slice();
    const byUrl = new Map();
    tiles.forEach((tile, index) => {
      if (tile.kind !== 'link') return;
      if (!byUrl.has(tile.url)) byUrl.set(tile.url, []);
      byUrl.get(tile.url).push(index);
    });
    const updated = new Set();
    let duplicates = 0;
    let unsupported = 0;
    for (const group of groups) {
      const items = group.children.slice().reverse();
      while (items.length) {
        const item = items.pop();
        if (item && item.type === 'folder' && Array.isArray(item.children)) {
          for (let index = item.children.length - 1; index >= 0; index--) items.push(item.children[index]);
          continue;
        }
        const value = item && typeof item.url === 'string' ? item.url.trim() : '';
        const url = value.length <= 2048 && webUrl(value);
        if (!url || url.href.length > 2048 || !['icon', 'text'].includes(item.type)) {
          unsupported++;
          continue;
        }
        const art = {
          iconUrl: imageUrl(item.editedCurrentSrc) || imageUrl(item.src),
          brandColor: brandColor(item.backgroundColor),
          iconText: text(item.iconText, 12),
        };
        const matches = byUrl.get(url.href);
        if (matches) {
          let changed = false;
          for (const index of matches) {
            const tile = tiles[index];
            const missing = Object.keys(art).filter((key) => art[key] && !tile[key]);
            if (!missing.length) continue;
            const next = { ...tile };
            for (const key of missing) next[key] = art[key];
            tiles[index] = next;
            if (index < existing.length) updated.add(index);
            changed = true;
          }
          if (!changed) duplicates++;
          continue;
        }
        const size = /^(\d)x(\d)$/.exec(item.size);
        byUrl.set(url.href, [tiles.length]);
        tiles.push({
          id: newId(), kind: 'link', title: text(item.name, 36) || text(url.hostname, 36),
          url: url.href, color: 'blue',
          width: size ? integer(Number(size[1]), 1, maxWidth, 1) : 1,
          height: size ? integer(Number(size[2]), 1, maxHeight, 1) : 1,
          anchors: {}, localArtOnly: true, artMode: 'logo', ...art,
        });
      }
    }
    return { tiles, added: tiles.length - existing.length, updated: updated.size, duplicates, unsupported };
  }

  const itabImportButton = get('settings-itab-import');
  const itabImportFile = get('itab-import-file');
  itabImportButton.addEventListener('click', () => itabImportFile.click());
  itabImportFile.addEventListener('change', async () => {
    const file = itabImportFile.files[0];
    itabImportFile.value = '';
    if (!file) return;
    const status = get('itab-import-status');
    status.textContent = '正在读取备份…';
    itabImportButton.disabled = true;
    try {
      if (file.size > 32 * 1024 * 1024) {
        status.textContent = '备份文件超过 32 MB，无法导入。';
        return;
      }
      let data;
      try {
        data = JSON.parse(await file.text());
      } catch (error) {
        status.textContent = '无法读取备份，请选择 UTF-8 编码的 iTab 备份文件。';
        return;
      }
      const result = readItabTiles(data, state.tiles);
      if (!result) {
        status.textContent = '文件缺少 iTab 导航分组，请选择 iTab 导出的备份。';
        return;
      }
      const { added, updated, duplicates, unsupported } = result;
      const message = `已添加 ${added} 个磁贴，补全 ${updated} 个已有磁贴的图标或品牌样式，跳过 ${duplicates} 个无需更新的重复条目和 ${unsupported} 个不支持的条目。`;
      if (!added && !updated) {
        status.textContent = message;
        return;
      }
      const nextState = { ...state, tiles: result.tiles };
      if (save(message, status.id, nextState)) renderTiles();
    } finally {
      itabImportButton.disabled = false;
    }
  });

  get('settings-tile-add').addEventListener('click', () => openTile(null));
  get('tile-cancel').addEventListener('click', () => tileDialog.close());
  for (const name of ['width', 'height']) {
    tileFields[name].addEventListener('input', () => { customTileSize = true; });
  }
  tileFields.kind.addEventListener('change', () => {
    if (tileId === null && !customTileSize) {
      const kind = tileFields.kind.value;
      tileFields.width.value = ['todo', 'countdown', 'calendar'].includes(kind) ? 2 : 1;
      tileFields.height.value = ['todo', 'calendar'].includes(kind) ? 2 : 1;
    }
    updateTileFields();
    setMessage(get('tile-error'), '');
  });
  tileForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const kind = tileFields.kind.value;
    const title = text(tileFields.title.value, 36);
    const url = kind === 'link' ? webUrl(tileFields.url.value.trim()) : null;
    if (!title || (kind === 'link' && !url)) {
      setMessage(get('tile-error'), title ? '请输入完整的 HTTP 或 HTTPS 网址，例如 https://example.com。' : '请输入磁贴名称。');
      (title ? tileFields.url : tileFields.title).focus();
      return;
    }
    const iconInput = kind === 'link' ? tileFields.iconUrl.value.trim() : '';
    const icon = imageUrl(iconInput);
    if (iconInput && !icon) {
      setMessage(get('tile-error'), '请输入完整的 HTTP、HTTPS 图片网址，或受支持的 Base64 位图。');
      tileFields.iconUrl.focus();
      return;
    }
    const index = tileId ? state.tiles.findIndex((entry) => entry.id === tileId) : state.tiles.length;
    const previous = state.tiles[index];
    const tile = {
      id: tileId || newId(), kind, title, color: tileFields.color.value,
      width: tileFields.width.valueAsNumber, height: tileFields.height.valueAsNumber,
    };
    tile.anchors = previous && previous.width === tile.width && previous.height === tile.height ? previous.anchors : {};
    if (kind === 'link') Object.assign(tile, {
      url: url.href, iconUrl: icon, artMode: tileFields.artMode.value,
      iconText: previous && previous.url === url.href ? previous.iconText : '',
      brandColor: brandColor(tileFields.brandColor.value),
      localArtOnly: previous && previous.localArtOnly === true,
    });
    if (kind === 'note') tile.note = text(tileFields.note.value, 500);
    if (kind === 'todo') tile.tasks = previous && previous.kind === kind ? previous.tasks : [];
    if (kind === 'countdown') tile.timer = previous && previous.kind === kind ? previous.timer : normalizeTimer();
    if (kind !== 'calendar') calendarViews.delete(tile.id);
    state.tiles[index] = tile;
    tileDialog.close();
    renderTiles();
    if (!settings.open) focusTile(index);
    save(tileId ? '磁贴已更新' : '磁贴已添加');
  });

  function confirmDelete(title, callback) {
    pendingDelete = callback;
    get('delete-copy').textContent = `确定删除「${title}」吗？`;
    deleteDialog.returnValue = '';
    deleteDialog.showModal();
  }

  deleteDialog.addEventListener('close', () => {
    const callback = pendingDelete;
    pendingDelete = null;
    if (deleteDialog.returnValue === 'delete' && callback) callback();
  });

  function renderEngines() {
    engineSelect.replaceChildren();
    engineList.replaceChildren();
    for (const engine of [bing, ...state.engines]) {
      const current = engine.id === state.engineId;
      engineSelect.add(new Option(engine.title, engine.id, false, current));
      const row = make('li', 'engine-row');
      const name = make('span', 'engine-name', engine.title);
      const controls = make('div', 'engine-controls');
      if (current) {
        controls.append(make('span', 'hint', '使用中'));
      } else {
        controls.append(action('设为当前', () => {
          selectEngine(engine.id);
          const target = engineList.querySelector('[data-current]');
          target.focus();
        }, `使用 ${engine.title} 搜索`));
      }
      if (engine.id !== bing.id) {
        controls.append(action('编辑', () => editEngine(engine), `编辑 ${engine.title}`));
        controls.append(action('删除', () => confirmDelete(engine.title, () => {
          state.engines = state.engines.filter((entry) => entry.id !== engine.id);
          if (current) state.engineId = bing.id;
          if (engineId === engine.id) editEngine(null, false);
          renderEngines();
          engineFields.title.focus();
          save(current ? '引擎已删除，已切回必应' : '引擎已删除');
        }), `删除引擎 ${engine.title}`));
      }
      if (current) {
        row.dataset.current = '';
        row.tabIndex = -1;
      }
      row.append(name, controls);
      engineList.append(row);
    }
  }

  function selectEngine(id) {
    state.engineId = id;
    renderEngines();
    setMessage(get('search-error'), '');
    save(`已切换到${[bing, ...state.engines].find((engine) => engine.id === id).title}`);
  }

  function editEngine(engine, focus = true) {
    engineId = engine ? engine.id : null;
    engineForm.reset();
    get('engine-form-title').textContent = engine ? '编辑搜索引擎' : '添加搜索引擎';
    get('engine-save').textContent = engine ? '保存引擎' : '添加引擎';
    get('engine-cancel').hidden = !engine;
    setMessage(get('engine-error'), '');
    if (engine) {
      engineFields.title.value = engine.title;
      engineFields.template.value = engine.template;
    }
    if (focus) engineFields.title.focus();
  }

  get('engine-cancel').addEventListener('click', () => editEngine(null));
  engineForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const title = text(engineFields.title.value, 24);
    const template = engineFields.template.value.trim();
    if (!title || !searchUrl(template, '示例')) {
      setMessage(get('engine-error'), title ? '请输入有效的 HTTP 或 HTTPS 网址，并在网址路径或参数中加入 {q}。' : '请输入搜索引擎名称。');
      (title ? engineFields.template : engineFields.title).focus();
      return;
    }
    const engine = { id: engineId || newId(), title, template };
    const index = engineId ? state.engines.findIndex((entry) => entry.id === engineId) : state.engines.length;
    state.engines[index] = engine;
    save(engineId ? '引擎已更新' : '引擎已添加，可在搜索栏选择');
    editEngine(null);
    renderEngines();
  });

  engineSelect.addEventListener('change', () => selectEngine(engineSelect.value));
  get('search').addEventListener('submit', (event) => {
    event.preventDefault();
    const query = queryInput.value.trim();
    const engine = state.engines.find((entry) => entry.id === state.engineId) || bing;
    const url = query && searchUrl(engine.template, query);
    if (url) window.location.assign(url.href);
    else {
      setMessage(get('search-error'), query ? '搜索网址无效。请在设置中修改模板。' : '请输入搜索关键词。');
      queryInput.focus();
    }
  });
  queryInput.addEventListener('input', () => setMessage(get('search-error'), ''));

  function renderDisplay() {
    const showWallpaper = (wallpaperOnly || state.wallpaperCoexist) && Boolean(wallpaper.firstElementChild);
    const root = document.documentElement;
    board.hidden = get('search-panel').hidden = wallpaperOnly;
    wallpaper.hidden = !showWallpaper;
    root.toggleAttribute('data-wallpaper-visible', showWallpaper && state.wallpaperOpacity > 0);
    const tileViewLabel = state.wallpaperCoexist ? '背景图与磁贴' : '磁贴';
    const wallpaperViewLabel = wallpaper.firstElementChild ? '仅背景图' : '仅背景（未设置图片）';
    const actionLabel = `切换到${wallpaperOnly ? tileViewLabel : wallpaperViewLabel}`;
    clockToggle.setAttribute('aria-expanded', String(!wallpaperOnly));
    clockToggle.title = actionLabel;
    get('clock-action').textContent = `，${actionLabel}`;
    get('wallpaper-mode-hint').textContent = `点击时间，在${tileViewLabel}与仅背景之间切换。仅背景视图保留时钟和设置。`;
  }

  function setWallpaperOnly(value) {
    if (value) {
      const focused = document.activeElement;
      if (focused && focused.closest('#board, #search-panel, #tile-menu, #size-form')) clockToggle.focus({ preventScroll: true });
      closeMenu(false);
      closeSize(false);
      cancelTouchPress();
    }
    wallpaperOnly = value;
    renderDisplay();
  }

  const displaySliders = [
    ['tile-side-inset', 'tileSideInset', ' px', automaticTileInset],
    ['tile-gap', 'tileGap', ' px'],
    ['tile-opacity', 'tileOpacity', '%'],
    ['wallpaper-opacity', 'wallpaperOpacity', '%'],
  ];

  function applyDisplaySettings() {
    const root = document.documentElement;
    root.style.setProperty('--tile-gap', `${state.tileGap}px`);
    root.style.setProperty('--tile-opacity', state.tileOpacity / 100);
    root.style.setProperty('--wallpaper-opacity', state.wallpaperOpacity / 100);
    board.style.setProperty('--tile-side-inset', `${state.tileSideInset}px`);
    board.toggleAttribute('data-custom-inset', state.tileSideInset !== automaticTileInset);
    for (const [id, setting, unit, automaticValue] of displaySliders) {
      const value = state[setting] === automaticValue ? '自动' : `${state[setting]}${unit}`;
      get(id).setAttribute('aria-valuetext', value);
      get(`${id}-value`).textContent = value;
    }
    renderDisplay();
  }

  clockToggle.addEventListener('click', () => setWallpaperOnly(!wallpaperOnly));
  const coexistField = get('wallpaper-coexist');
  coexistField.checked = state.wallpaperCoexist;
  coexistField.addEventListener('change', () => {
    state.wallpaperCoexist = coexistField.checked;
    setWallpaperOnly(false);
    save('显示模式已保存', 'display-feedback');
  });
  for (const [id, setting] of displaySliders) {
    const input = get(id);
    input.value = state[setting];
    input.addEventListener('input', () => {
      if (setting === 'tileGap' || setting === 'tileSideInset') finishResize(false);
      state[setting] = input.valueAsNumber;
      applyDisplaySettings();
    });
    input.addEventListener('change', () => save('显示设置已保存', 'display-feedback'));
  }

  function openWallpaperDatabase() {
    return new Promise((resolve, reject) => {
      const request = window.indexedDB.open(wallpaperDatabase, 1);
      let blocked = false;
      request.onupgradeneeded = () => request.result.createObjectStore('images');
      request.onerror = () => reject(request.error);
      request.onblocked = () => {
        blocked = true;
        reject(new Error('Wallpaper storage is blocked'));
      };
      request.onsuccess = () => {
        if (blocked) request.result.close();
        else resolve(request.result);
      };
    });
  }

  async function storedWallpaper(read, source) {
    const db = await openWallpaperDatabase();
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction('images', read ? 'readonly' : 'readwrite');
        const images = tx.objectStore('images');
        const request = read ? images.get('current') :
          source ? images.put(source, 'current') : images.delete('current');
        tx.oncomplete = () => resolve(request.result);
        tx.onabort = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  }

  function loadWallpaper(url) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.alt = '';
      image.draggable = false;
      image.referrerPolicy = 'no-referrer';
      function finish(loaded) {
        clearTimeout(timeout);
        image.onload = image.onerror = null;
        if (loaded) resolve(image);
        else {
          image.removeAttribute('src');
          reject(new Error('Wallpaper image failed to load'));
        }
      }
      const timeout = setTimeout(() => finish(false), 12000);
      image.onload = () => finish(image.naturalWidth > 0);
      image.onerror = () => finish(false);
      image.src = url;
    });
  }

  async function updateWallpaper(source, restore = false) {
    if (wallpaperSource.disabled) return;
    const status = get('wallpaper-status');
    wallpaperSource.disabled = true;
    status.textContent = restore ? '正在恢复背景图…' : '正在更新背景图…';
    let objectUrl = '';
    let message = restore ? '无法读取已保存的背景图。' : '浏览器无法保存更改，原背景保持不变。';
    try {
      if (restore) {
        source = await storedWallpaper(true);
        wallpaperUrl.value = source && source.url ? source.url : '';
      }
      let image;
      if (source) {
        message = restore ? '已保存的背景图无法加载，可重新选择或清除。' : '图片无法加载，请检查地址或格式。原背景保持不变。';
        const url = source.blob ? (objectUrl = URL.createObjectURL(source.blob)) : webUrl(source.url);
        if (!url) throw new Error('Invalid wallpaper source');
        image = await loadWallpaper(String(url));
      }
      if (!restore) {
        message = '浏览器无法保存更改，原背景保持不变。';
        await storedWallpaper(false, source);
      }
      if (image) wallpaper.replaceChildren(image);
      else wallpaper.replaceChildren();
      if (wallpaperObjectUrl) URL.revokeObjectURL(wallpaperObjectUrl);
      wallpaperObjectUrl = objectUrl;
      objectUrl = '';
      wallpaperUrl.value = source && source.url ? source.url : '';
      status.textContent = source ? (source.blob ? '当前背景图来自本机。' : '当前背景图来自 URL。') : '未设置背景图。';
      if (restore) renderDisplay();
      else setWallpaperOnly(Boolean(image) && !state.wallpaperCoexist);
    } catch (error) {
      status.textContent = message;
      if (!restore && !settings.open) announce(message);
    } finally {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      wallpaperSource.disabled = false;
    }
  }

  wallpaperFile.addEventListener('change', () => {
    const file = wallpaperFile.files[0];
    wallpaperFile.value = '';
    if (file) updateWallpaper({ blob: file.slice(0, file.size, file.type) });
  });
  get('wallpaper-url-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const url = webUrl(wallpaperUrl.value.trim());
    if (url) updateWallpaper({ url: url.href });
    else get('wallpaper-status').textContent = '请输入 HTTP 或 HTTPS 图片地址。';
  });
  get('wallpaper-clear').addEventListener('click', () => updateWallpaper(null));

  function updateThemeFields() {
    const scheduled = themeFields.mode.value === 'scheduled';
    get('theme-hours').hidden = !scheduled;
    get('theme-hint').hidden = !scheduled;
    themeFields.start.disabled = !scheduled;
    themeFields.end.disabled = !scheduled;
    setMessage(get('theme-error'), '');
  }

  function applyClockStyle() {
    const clock = get('clock');
    const font = state.clockFont;
    const generic = ['system-ui', 'monospace', 'serif', 'sans-serif'];
    const family = generic.includes(font.toLowerCase()) ? font : `"${font.replace(/["\\]/g, '\\$&')}"`;
    clock.style.fontFamily = font ? `${family}, system-ui, sans-serif` : '';
    clock.style.setProperty('--clock-size', state.clockSize ? `${state.clockSize}px` : '');
  }

  get('settings-open').addEventListener('click', () => {
    closeSize(false);
    for (const name of ['mode', 'start', 'end']) themeFields[name].value = state.theme[name];
    themeFields.clockFont.value = state.clockFont;
    themeFields.clockSize.value = state.clockSize || '';
    themeFields.faviconFallback.value = state.faviconFallback;
    get('settings-feedback').textContent = '';
    get('theme-feedback').textContent = '';
    get('display-feedback').textContent = '';
    updateThemeFields();
    editEngine(null, false);
    settings.showModal();
  });
  get('settings-close').addEventListener('click', () => settings.close());
  themeFields.mode.addEventListener('change', updateThemeFields);
  themeForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const mode = themeFields.mode.value;
    const start = themeFields.start.value;
    const end = themeFields.end.value;
    if (mode === 'scheduled') {
      if (!isTime(start) || !isTime(end) || start === end) {
        setMessage(get('theme-error'), '请选择有效且不同的开始和结束时间。');
        themeFields.end.focus();
        return;
      }
      state.theme = { mode, start, end };
    } else {
      state.theme.mode = mode;
    }
    state.clockFont = text(themeFields.clockFont.value, 80);
    state.clockSize = integer(themeFields.clockSize.valueAsNumber, 24, 240, 0);
    const faviconFallback = themeFields.faviconFallback.value;
    if (faviconFallback !== state.faviconFallback) {
      state.faviconFallback = faviconFallback;
      renderTiles();
    }
    setMessage(get('theme-error'), '');
    applyClockStyle();
    refreshTime();
    save('外观已保存', 'theme-feedback');
  });
  themeToggle.addEventListener('click', () => {
    state.theme.mode = isDark(state.theme, new Date()) ? 'light' : 'dark';
    refreshTime();
    save(state.theme.mode === 'dark' ? '已切换为夜间模式' : '已切换为日间模式');
  });

  applyDisplaySettings();
  renderEngines();
  renderTiles();
  applyClockStyle();
  refreshTime();
  for (const id of ['theme-toggle', 'settings-open', 'engine']) get(id).hidden = false;
  clockToggle.disabled = false;
  updateWallpaper(null, true);
  setInterval(refreshTime, 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshTime(); });
  window.addEventListener('focus', refreshTime);
  window.addEventListener('pageshow', refreshTime);
})();
