/* MD3 Expressive shape-morphing click burst; one passive pointer listener, no business handlers. */
(function () {
  "use strict";
  if (window.__siteClickEffectsBound) return;
  window.__siteClickEffectsBound = true;

  /* Material Design 3 Expressive 标志性几何图形（星爆、四叶草、菱星、药丸、圆点） */
  var shapes = [
    '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 1l2.7 6.8L21.5 10l-6.8 2.7L12 19.5l-2.7-6.8L2.5 10l6.8-2.2z"/></svg>',
    '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2c2.2 0 4 1.8 4 4 2.2 0 4 1.8 4 4s-1.8 4-4 4c0 2.2-1.8 4-4 4s-4-1.8-4-4c-2.2 0-4-1.8-4-4s1.8-4 4-4c0-2.2 1.8-4 4-4z"/></svg>',
    '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l2.2 4.3 4.8-.7-1.7 4.5 3.7 3-4.6 1.5.5 4.8-4.9-2-4.9 2 .5-4.8-4.6-1.5 3.7-3-1.7-4.5 4.8.7z"/></svg>',
    '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="4" y="8" width="16" height="8" rx="4"/></svg>',
    '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 3l7 9-7 9-7-9z"/></svg>'
  ];
  var palette = [
    "var(--e-primary)",
    "var(--e-secondary)",
    "var(--e-tertiary)",
    "var(--e-quaternary)"
  ];

  var reduced = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
  var layer = null;
  var last = 0;
  var active = [];
  var limit = 30;

  function clear() {
    active.slice().forEach(function (item) { item.dispose(); });
    last = 0;
  }

  function spawn(x, y, idx, total, quiet) {
    if (!layer) {
      layer = document.createElement("div");
      layer.className = "site-click-layer";
      layer.setAttribute("aria-hidden", "true");
      document.documentElement.appendChild(layer);
    }
    var node = document.createElement("span");
    node.className = "site-click-symbol";
    node.innerHTML = shapes[Math.floor(Math.random() * shapes.length)];
    node.style.left = Math.max(12, Math.min(window.innerWidth - 12, x)) + "px";
    node.style.top = Math.max(12, Math.min(window.innerHeight - 12, y)) + "px";

    var angle = ((Math.PI * 2) / Math.max(1, total)) * idx + (Math.random() * 0.7 - 0.35);
    var dist = 36 + Math.random() * 34;
    var dx = Math.round(Math.cos(angle) * dist);
    var dy = Math.round(Math.sin(angle) * dist - 18);
    var turn = Math.round((Math.random() > 0.5 ? 1 : -1) * (45 + Math.random() * 95));

    node.style.setProperty("--click-x", dx + "px");
    node.style.setProperty("--click-y", dy + "px");
    node.style.setProperty("--click-turn", turn + "deg");
    node.style.setProperty("--click-color", palette[(idx + Math.floor(Math.random() * palette.length)) % palette.length]);

    var timer;
    var item = {
      dispose: function () {
        clearTimeout(timer);
        node.removeEventListener("animationend", item.dispose);
        node.removeEventListener("animationcancel", item.dispose);
        if (node.parentNode) node.parentNode.removeChild(node);
        var index = active.indexOf(item);
        if (index !== -1) active.splice(index, 1);
        if (!active.length && layer) {
          if (layer.parentNode) layer.parentNode.removeChild(layer);
          layer = null;
        }
      }
    };
    node.addEventListener("animationend", item.dispose);
    node.addEventListener("animationcancel", item.dispose);
    active.push(item);
    layer.appendChild(node);
    timer = setTimeout(item.dispose, quiet ? 380 : 900);
  }

  document.addEventListener("pointerdown", function (event) {
    if (event.button !== 0 || event.isPrimary === false) return;
    if (event.target instanceof Element && event.target.closest("pearl-world")) return;
    var now = Date.now();
    if (now - last < 40) return;
    last = now;
    var quiet = reduced && reduced.matches;
    var count = quiet ? 1 : 5;
    while (active.length + count > limit) active[0].dispose();
    for (var i = 0; i < count; i++) spawn(event.clientX, event.clientY, i, count, quiet);
  }, { passive: true, capture: true });

  window.addEventListener("pagehide", clear);
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) clear();
  });
})();
