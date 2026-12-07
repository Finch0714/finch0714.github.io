/* ==========================================================================
   家庭服务器自动选路（IPv6 首选 + Tailscale Funnel 兜底）
   - 进站（包括 index.html 主页）立刻在后台探活 IPv6 直连；
   - 成功则本会话优先走 IPv6，失败或超时自动切换到 Tailscale Funnel（双栈）；
   - 请求期若首选线路突发网络错误，自动切兜底线路重试一次（业务 4xx/5xx 不重试）。
   ========================================================================== */
(function () {
  "use strict";

  if (window.HOME_ROUTE) return;

  var PRIMARY = "https://nav.classdisk.dynv6.net:9443";
  var FALLBACK = "https://finch-server.tail36ef08.ts.net";
  var PROBE_PATH = "/status.json";
  var PROBE_TIMEOUT_MS = 2800;
  var STORAGE_KEY = "finch_home_route_v1";
  var CACHE_TTL_MS = 15 * 60 * 1000;

  var resolvedOrigin = null;
  var resolvedMode = null;
  var probePromise = null;

  function readCache() {
    try {
      var raw = sessionStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      if (!parsed || !parsed.origin || !parsed.ts) return null;
      if (Date.now() - parsed.ts > CACHE_TTL_MS) return null;
      if (parsed.origin !== PRIMARY && parsed.origin !== FALLBACK) return null;
      return parsed;
    } catch (e) {
      return null;
    }
  }

  function writeCache(origin, mode) {
    resolvedOrigin = origin;
    resolvedMode = mode;
    try {
      sessionStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ origin: origin, mode: mode, ts: Date.now() }),
      );
    } catch (e) {
      /* 隐私模式忽略 */
    }
  }

  function preconnect(origin) {
    try {
      if (!document.head) return;
      if (document.querySelector('link[rel="preconnect"][href="' + origin + '"]')) return;
      var link = document.createElement("link");
      link.rel = "preconnect";
      link.href = origin;
      link.crossOrigin = "";
      document.head.appendChild(link);
    } catch (e) {
      /* 忽略 */
    }
  }

  function probePrimary() {
    if (probePromise) return probePromise;

    var cached = readCache();
    if (cached) {
      resolvedOrigin = cached.origin;
      resolvedMode = cached.mode || (cached.origin === PRIMARY ? "ipv6" : "tailscale");
      if (resolvedOrigin === FALLBACK) preconnect(FALLBACK);
      probePromise = Promise.resolve(resolvedOrigin);
      return probePromise;
    }

    probePromise = new Promise(function (resolve) {
      if (typeof fetch !== "function") {
        writeCache(PRIMARY, "ipv6");
        resolve(PRIMARY);
        return;
      }

      var ctrl = typeof AbortController === "function" ? new AbortController() : null;
      var done = false;
      var finish = function (ok) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        if (ok) {
          writeCache(PRIMARY, "ipv6");
          resolve(PRIMARY);
        } else {
          writeCache(FALLBACK, "tailscale");
          preconnect(FALLBACK);
          resolve(FALLBACK);
        }
      };

      var timer = setTimeout(function () {
        if (ctrl) {
          try {
            ctrl.abort();
          } catch (e) {}
        }
        finish(false);
      }, PROBE_TIMEOUT_MS);

      fetch(PRIMARY + PROBE_PATH, {
        method: "GET",
        mode: "cors",
        credentials: "omit",
        cache: "default",
        signal: ctrl ? ctrl.signal : undefined,
      })
        .then(function (res) {
          finish(!!(res && res.ok));
        })
        .catch(function () {
          finish(false);
        });
    });

    return probePromise;
  }

  function normalizePath(path) {
    if (!path) return "/";
    return path.charAt(0) === "/" ? path : "/" + path;
  }

  function isAbortError(err, signal) {
    if (signal && signal.aborted) return true;
    return !!(err && err.name === "AbortError");
  }

  function routeFetch(path, init) {
    var p = normalizePath(path);
    var opts = init || {};
    return probePrimary().then(function (origin) {
      return fetch(origin + p, opts).catch(function (err) {
        if (origin === PRIMARY && !isAbortError(err, opts.signal)) {
          writeCache(FALLBACK, "tailscale");
          preconnect(FALLBACK);
          probePromise = Promise.resolve(FALLBACK);
          return fetch(FALLBACK + p, opts);
        }
        throw err;
      });
    });
  }

  window.HOME_ROUTE = {
    PRIMARY: PRIMARY,
    FALLBACK: FALLBACK,
    ready: probePrimary,
    current: function () {
      return resolvedOrigin || PRIMARY;
    },
    mode: function () {
      return resolvedMode || "ipv6";
    },
    label: function () {
      return (resolvedMode || "ipv6") === "tailscale" ? "Tailscale" : "IPv6 直连";
    },
    url: function (path) {
      return (resolvedOrigin || PRIMARY) + normalizePath(path);
    },
    fetch: routeFetch,
  };

  /* 脚本一加载即刻在后台启动 IPv6 连通性探测 */
  probePrimary();
})();
