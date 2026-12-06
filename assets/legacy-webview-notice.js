/* Keep this standalone script ES5 so very old WebViews can show the notice. */
(function () {
  'use strict';

  var ua = navigator.userAgent || '';
  if (!/\bAndroid\b/i.test(ua) || !/;\s*wv\b/i.test(ua)) return;
  var chrome = /\bChrome\/(\d+)(?:[.\s]|$)/i.exec(ua);
  // Below 92, APIs used by Pearl and the start page may be absent.
  if (!chrome || Number(chrome[1]) >= 92) return;

  var key = 'finch:legacy-webview-notice:dismissed:v1';
  try { if (window.sessionStorage.getItem(key)) return; } catch (error) { /* Storage is optional. */ }

  function insertNotice() {
    if (!document.body || document.getElementById('finch-legacy-webview')) return;

    var style = document.createElement('style');
    style.textContent = [
      '#finch-legacy-webview{box-sizing:border-box;position:fixed;z-index:2147483000;bottom:12px;right:12px;width:calc(100% - 24px);max-width:390px;max-height:calc(100vh - 24px);overflow:auto;padding:15px 16px;border:1px solid #59676b;border-radius:12px;background:#192022;color:#f1f5f4;box-shadow:0 8px 24px #0007;font:14px/1.55 system-ui,sans-serif;text-align:left}',
      '@supports (bottom: env(safe-area-inset-bottom)){#finch-legacy-webview{bottom:calc(12px + env(safe-area-inset-bottom))}}',
      '#finch-legacy-webview h2{margin:0 0 6px;color:#fff;font-size:17px;line-height:1.4;font-weight:700}',
      '#finch-legacy-webview p{margin:0 0 7px;color:#d0d9d7;font:inherit}',
      '#finch-legacy-webview ul{margin:0 0 9px;padding:0 0 0 1.4em;list-style:disc}',
      '#finch-legacy-webview li{margin:0 0 4px;color:#e1e9e7;line-height:1.45}',
      '#finch-legacy-webview button{margin:2px 0 0;padding:7px 13px;min-height:40px;border:1px solid #71837f;border-radius:7px;background:#30413e;color:#fff;font:inherit;cursor:pointer}',
      '#finch-legacy-webview button:focus{outline:2px solid #b8eacb;outline-offset:2px}'
    ].join('\n');
    (document.head || document.documentElement).appendChild(style);

    var panel = document.createElement('aside');
    panel.id = 'finch-legacy-webview';
    panel.setAttribute('role', 'region');
    panel.setAttribute('aria-labelledby', 'finch-legacy-webview-title');

    function append(parent, tag, text) {
      var node = document.createElement(tag);
      node.textContent = text;
      parent.appendChild(node);
      return node;
    }
    append(panel, 'h2', '当前应用内的浏览器版本较旧').id = 'finch-legacy-webview-title';
    var summary = append(panel, 'p', '检测到安卓 WebView（Chromium ' + Number(chrome[1]) + '）。以下功能可能受影响：');
    summary.setAttribute('role', 'status');
    var list = document.createElement('ul');
    panel.appendChild(list);
    append(list, 'li', 'Pearl 悬浮球可能不出现，聊天、Markdown 排版和逐段回复可能不可用。');
    append(list, 'li', '起始页的日历、快捷磁贴或搜索引擎菜单可能显示不完整。');
    append(list, 'li', '部分过渡动画可能缺失。');
    append(panel, 'p', '可以复制网页地址，换用最新版 Edge、Firefox 或 QQ 浏览器打开。');
    var close = append(panel, 'button', '继续浏览');
    close.type = 'button';
    close.addEventListener('click', function (event) {
      event.stopPropagation();
      try { window.sessionStorage.setItem(key, '1'); } catch (error) { /* Still dismiss. */ }
      if (panel.parentNode) panel.parentNode.removeChild(panel);
    });
    panel.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' || event.keyCode === 27) close.click();
    });

    document.body.appendChild(panel);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', insertNotice);
  else insertNotice();
}());
