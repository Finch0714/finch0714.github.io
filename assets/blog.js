/* ==========================================================================
   博客前端（直连 Sanity Headless CMS）
   - 列表页：blog.html
   - 正文页：blog.html?post=<slug>
   - 同时兼容 Sanity Portable Text（富文本）与 Markdown 正文
   ========================================================================== */
(function () {
  "use strict";

  var CONFIG = {
    projectId: "7t8eb4my",
    dataset: "production",
    apiVersion: "2024-01-01",
    siteTitle: "博客 / Blog · Finch0714",
  };

  var root = document.getElementById("blog-app");
  var hero = document.getElementById("blog-hero");
  if (!root) return;

  var state = {
    posts: null,
    postCache: Object.create(null),
    activeTag: "",
    query: "",
  };

  /* ---------- 工具函数 ---------- */
  function esc(str) {
    return String(str == null ? "" : str).replace(/[&<>"']/g, function (ch) {
      return {
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      }[ch];
    });
  }

  function safeUrl(url) {
    var s = String(url || "").trim();
    if (!s) return "";
    if (/^(https?:|mailto:|\/|\.\/|#)/i.test(s)) return s;
    return "";
  }

  function formatDate(iso) {
    if (!iso) return "";
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso).slice(0, 10);
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1).padStart(2, "0");
    var day = String(d.getDate()).padStart(2, "0");
    return y + "-" + m + "-" + day;
  }

  function sanityImageUrl(source, width) {
    if (!source) return "";
    if (typeof source === "string") {
      return source.indexOf("?") === -1
        ? source + "?auto=format&w=" + (width || 1200) + "&q=82"
        : source;
    }
    var ref = source.asset && source.asset._ref;
    if (!ref) {
      if (source.asset && source.asset.url) {
        return sanityImageUrl(source.asset.url, width);
      }
      return "";
    }
    // image-<id>-<WxH>-<ext>
    var parts = ref.split("-");
    if (parts.length < 4 || parts[0] !== "image") return "";
    var ext = parts.pop();
    var dims = parts.pop();
    var id = parts.slice(1).join("-");
    return (
      "https://cdn.sanity.io/images/" +
      CONFIG.projectId +
      "/" +
      CONFIG.dataset +
      "/" +
      id +
      "-" +
      dims +
      "." +
      ext +
      "?auto=format&w=" +
      (width || 1200) +
      "&q=82"
    );
  }

  function estimateMinutes(post) {
    var text = "";
    if (post.markdown) {
      text = post.markdown;
    } else if (Array.isArray(post.body)) {
      text = post.body
        .map(function (b) {
          if (!b || b._type !== "block" || !Array.isArray(b.children)) return "";
          return b.children
            .map(function (c) {
              return c.text || "";
            })
            .join("");
        })
        .join("\n");
    } else if (post.summary) {
      text = post.summary;
    }
    var cjk = (text.match(/[\u4e00-\u9fff]/g) || []).length;
    var words = (text.replace(/[\u4e00-\u9fff]/g, " ").match(/\b\w+\b/g) || []).length;
    var mins = Math.max(1, Math.round(cjk / 350 + words / 200));
    return mins;
  }

  function getSlugFromUrl() {
    var params = new URLSearchParams(location.search);
    var p = params.get("post");
    if (p) return p.trim();
    if (location.hash && location.hash.indexOf("#post=") === 0) {
      return decodeURIComponent(location.hash.slice(6)).trim();
    }
    return "";
  }

  function navigateTo(slug) {
    var url = slug ? "./blog.html?post=" + encodeURIComponent(slug) : "./blog.html";
    history.pushState({ slug: slug || "" }, "", url);
    renderRoute();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  /* ---------- Sanity GROQ 查询 ---------- */
  function querySanity(groq, params) {
    var qs = ["query=" + encodeURIComponent(groq)];
    if (params) {
      Object.keys(params).forEach(function (k) {
        qs.push("$" + encodeURIComponent(k) + "=" + encodeURIComponent(JSON.stringify(params[k])));
      });
    }
    var suffix =
      "/v" +
      CONFIG.apiVersion +
      "/data/query/" +
      CONFIG.dataset +
      "?" +
      qs.join("&");

    var endpoints = [
      "https://" + CONFIG.projectId + ".apicdn.sanity.io" + suffix,
      "https://" + CONFIG.projectId + ".api.sanity.io" + suffix,
    ];

    function tryFetch(idx) {
      var ctrl = "AbortController" in window ? new AbortController() : null;
      var timer = setTimeout(function () {
        if (ctrl) ctrl.abort();
      }, 9000);
      return fetch(endpoints[idx], {
        method: "GET",
        mode: "cors",
        signal: ctrl ? ctrl.signal : undefined,
      })
        .then(function (res) {
          clearTimeout(timer);
          if (!res.ok) throw new Error("HTTP " + res.status);
          return res.json();
        })
        .then(function (json) {
          return json.result;
        })
        .catch(function (err) {
          clearTimeout(timer);
          if (idx + 1 < endpoints.length) return tryFetch(idx + 1);
          throw err;
        });
    }

    return tryFetch(0);
  }

  function fetchPostList() {
    if (state.posts) return Promise.resolve(state.posts);
    var groq =
      '*[_type == "post" && !(_id in path("drafts.**"))] | order(coalesce(pinned, false) desc, coalesce(publishedAt, _createdAt) desc) {' +
      '  _id,' +
      '  title,' +
      '  "slug": coalesce(slug.current, _id),' +
      '  "publishedAt": coalesce(publishedAt, _createdAt),' +
      '  tags,' +
      '  summary,' +
      '  pinned,' +
      '  "coverUrl": cover.asset->url,' +
      '  "coverAlt": cover.alt,' +
      '  markdown,' +
      '  body' +
      '}';
    return querySanity(groq).then(function (list) {
      state.posts = Array.isArray(list) ? list : [];
      state.posts.forEach(function (p) {
        if (p && p.slug) state.postCache[p.slug] = p;
      });
      return state.posts;
    });
  }

  function fetchSinglePost(slug) {
    if (state.postCache[slug]) return Promise.resolve(state.postCache[slug]);
    var groq =
      '*[_type == "post" && !(_id in path("drafts.**")) && (slug.current == $slug || _id == $slug)][0] {' +
      '  _id,' +
      '  title,' +
      '  "slug": coalesce(slug.current, _id),' +
      '  "publishedAt": coalesce(publishedAt, _createdAt),' +
      '  tags,' +
      '  summary,' +
      '  pinned,' +
      '  "coverUrl": cover.asset->url,' +
      '  "coverAlt": cover.alt,' +
      '  markdown,' +
      '  body' +
      '}';
    return querySanity(groq, { slug: slug }).then(function (post) {
      if (post && post.slug) state.postCache[post.slug] = post;
      return post || null;
    });
  }

  /* ---------- 轻量 Markdown 渲染器 ---------- */
  function renderInlineMd(raw) {
    var codeHolders = [];
    var s = raw.replace(/`([^`]+)`/g, function (_, code) {
      var idx = codeHolders.length;
      codeHolders.push("<code>" + esc(code) + "</code>");
      return "\u0000CODE" + idx + "\u0000";
    });

    s = esc(s);
    // 图片 ![alt](url)
    s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, function (_, alt, url) {
      var u = safeUrl(url);
      return u ? '<img src="' + esc(u) + '" alt="' + alt + '" loading="lazy" />' : "";
    });
    // 链接 [text](url)
    s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, function (_, label, url) {
      var u = safeUrl(url);
      if (!u) return label;
      var ext = /^https?:/i.test(u) ? ' target="_blank" rel="noopener noreferrer"' : "";
      return '<a href="' + esc(u) + '"' + ext + ">" + label + "</a>";
    });
    s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    s = s.replace(/__([^_]+)__/g, "<strong>$1</strong>");
    s = s.replace(/~~([^~]+)~~/g, "<del>$1</del>");
    s = s.replace(/(^|[^*])\*([^*]+)\*(?!\*)/g, "$1<em>$2</em>");

    s = s.replace(/\u0000CODE(\d+)\u0000/g, function (_, i) {
      return codeHolders[Number(i)] || "";
    });
    return s;
  }

  function codeBlockHtml(code, lang) {
    var label = (lang || "text").trim();
    return (
      '<div class="blog-code">' +
      '<div class="blog-code__head">' +
      "<span>" + esc(label) + "</span>" +
      '<button type="button" class="blog-code__copy">COPY</button>' +
      "</div>" +
      "<pre><code>" + esc(code) + "</code></pre>" +
      "</div>"
    );
  }

  function renderMarkdown(md) {
    var lines = String(md || "").replace(/\r\n/g, "\n").split("\n");
    var out = [];
    var i = 0;

    while (i < lines.length) {
      var line = lines[i];

      // 围栏代码块
      var fence = line.match(/^```([\w+-]*)\s*$/);
      if (fence) {
        var lang = fence[1] || "code";
        var buf = [];
        i++;
        while (i < lines.length && !/^```\s*$/.test(lines[i])) {
          buf.push(lines[i]);
          i++;
        }
        i++;
        out.push(codeBlockHtml(buf.join("\n"), lang));
        continue;
      }

      // 空行
      if (!line.trim()) {
        i++;
        continue;
      }

      // 分隔线
      if (/^(\*{3,}|-{3,}|_{3,})\s*$/.test(line.trim())) {
        out.push("<hr />");
        i++;
        continue;
      }

      // 标题
      var heading = line.match(/^(#{1,4})\s+(.*)$/);
      if (heading) {
        var lvl = heading[1].length;
        out.push("<h" + lvl + ">" + renderInlineMd(heading[2].trim()) + "</h" + lvl + ">");
        i++;
        continue;
      }

      // 引用
      if (/^>\s?/.test(line)) {
        var qLines = [];
        while (i < lines.length && /^>\s?/.test(lines[i])) {
          qLines.push(lines[i].replace(/^>\s?/, ""));
          i++;
        }
        out.push("<blockquote>" + renderMarkdown(qLines.join("\n")) + "</blockquote>");
        continue;
      }

      // 无序列表
      if (/^\s*[-*+]\s+/.test(line)) {
        var ul = [];
        while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
          ul.push("<li>" + renderInlineMd(lines[i].replace(/^\s*[-*+]\s+/, "")) + "</li>");
          i++;
        }
        out.push("<ul>" + ul.join("") + "</ul>");
        continue;
      }

      // 有序列表
      if (/^\s*\d+\.\s+/.test(line)) {
        var ol = [];
        while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
          ol.push("<li>" + renderInlineMd(lines[i].replace(/^\s*\d+\.\s+/, "")) + "</li>");
          i++;
        }
        out.push("<ol>" + ol.join("") + "</ol>");
        continue;
      }

      // 表格
      if (
        line.indexOf("|") !== -1 &&
        i + 1 < lines.length &&
        /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1])
      ) {
        var splitRow = function (r) {
          return r
            .trim()
            .replace(/^\|/, "")
            .replace(/\|$/, "")
            .split("|")
            .map(function (c) {
              return c.trim();
            });
        };
        var headers = splitRow(line);
        i += 2;
        var rows = [];
        while (i < lines.length && lines[i].indexOf("|") !== -1 && lines[i].trim()) {
          rows.push(splitRow(lines[i]));
          i++;
        }
        var thead =
          "<thead><tr>" +
          headers.map(function (h) { return "<th>" + renderInlineMd(h) + "</th>"; }).join("") +
          "</tr></thead>";
        var tbody =
          "<tbody>" +
          rows
            .map(function (r) {
              return (
                "<tr>" +
                r.map(function (c) { return "<td>" + renderInlineMd(c) + "</td>"; }).join("") +
                "</tr>"
              );
            })
            .join("") +
          "</tbody>";
        out.push('<div class="blog-table-wrap"><table>' + thead + tbody + "</table></div>");
        continue;
      }

      // 普通段落
      var para = [];
      while (
        i < lines.length &&
        lines[i].trim() &&
        !/^(```|#{1,4}\s|>|\s*[-*+]\s+|\s*\d+\.\s+|(\*{3,}|-{3,}|_{3,})\s*$)/.test(lines[i])
      ) {
        para.push(renderInlineMd(lines[i]));
        i++;
      }
      out.push("<p>" + para.join("<br />") + "</p>");
    }

    return out.join("\n");
  }

  /* ---------- Sanity Portable Text 渲染器 ---------- */
  function renderPortableText(blocks) {
    if (!Array.isArray(blocks) || !blocks.length) return "";
    var out = [];
    var listType = null;

    function closeList() {
      if (!listType) return;
      out.push(listType === "number" ? "</ol>" : "</ul>");
      listType = null;
    }

    function renderSpan(child, markDefs) {
      var text = esc(child.text || "").replace(/\n/g, "<br />");
      var marks = Array.isArray(child.marks) ? child.marks : [];
      marks.forEach(function (m) {
        if (m === "strong") text = "<strong>" + text + "</strong>";
        else if (m === "em") text = "<em>" + text + "</em>";
        else if (m === "code") text = "<code>" + text + "</code>";
        else if (m === "strike-through") text = "<del>" + text + "</del>";
        else if (m === "underline") text = "<u>" + text + "</u>";
        else if (markDefs && markDefs[m]) {
          var def = markDefs[m];
          if (def._type === "link" && def.href) {
            var u = safeUrl(def.href);
            if (u) {
              var ext = /^https?:/i.test(u) ? ' target="_blank" rel="noopener noreferrer"' : "";
              text = '<a href="' + esc(u) + '"' + ext + ">" + text + "</a>";
            }
          }
        }
      });
      return text;
    }

    blocks.forEach(function (b) {
      if (!b || !b._type) return;

      if (b._type === "image") {
        closeList();
        var src = sanityImageUrl(b, 1200);
        if (!src) return;
        var alt = esc(b.alt || b.caption || "");
        var cap = b.caption ? "<figcaption>" + esc(b.caption) + "</figcaption>" : "";
        out.push('<figure><img src="' + esc(src) + '" alt="' + alt + '" loading="lazy" />' + cap + "</figure>");
        return;
      }

      if (b._type === "code") {
        closeList();
        out.push(codeBlockHtml(b.code || "", b.language || "code"));
        return;
      }

      if (b._type !== "block") return;

      var markDefs = Object.create(null);
      if (Array.isArray(b.markDefs)) {
        b.markDefs.forEach(function (d) {
          if (d && d._key) markDefs[d._key] = d;
        });
      }
      var inner = (b.children || [])
        .map(function (c) {
          return renderSpan(c, markDefs);
        })
        .join("");

      if (b.listItem) {
        if (listType !== b.listItem) {
          closeList();
          listType = b.listItem;
          out.push(listType === "number" ? "<ol>" : "<ul>");
        }
        out.push("<li>" + inner + "</li>");
        return;
      }

      closeList();
      var style = b.style || "normal";
      if (style === "h1" || style === "h2" || style === "h3" || style === "h4") {
        out.push("<" + style + ">" + inner + "</" + style + ">");
      } else if (style === "blockquote") {
        out.push("<blockquote><p>" + inner + "</p></blockquote>");
      } else {
        out.push("<p>" + inner + "</p>");
      }
    });

    closeList();
    return out.join("\n");
  }

  /* ---------- 视图渲染 ---------- */
  function renderLoading() {
    root.innerHTML =
      '<div class="blog-frame blog-state">' +
      '<p class="blog-kicker">[ LOADING ]</p>' +
      '<div style="margin: 14px 0 8px"><span class="e-loader-wrap"><span class="e-loader e-loader--contained" aria-hidden="true"><span class="e-loader__shape"></span></span><h2 style="margin:0">正在连接博客内容…</h2></span></div>' +
      "<p>正在从 Sanity 读取最新文章归档。</p>" +
      "</div>";
  }

  function renderError(err) {
    root.innerHTML =
      '<article class="blog-frame blog-state">' +
      '<p class="blog-kicker">[ CONNECTION ERROR ]</p>' +
      "<h2>暂时拉不到博客内容</h2>" +
      "<p>无法连接到 Sanity 内容接口（" + esc(err && err.message ? err.message : "网络超时或跨域未放行") +
      "）。请稍后重试，或确认 Sanity CORS 配置。</p>" +
      '<div class="blog-state__actions">' +
      '<button type="button" class="md-btn md-btn--tonal md-ripple" id="blog-retry">重新加载</button>' +
      '<a class="md-btn md-btn--outlined md-ripple" href="./home.html">返回主页</a>' +
      "</div>" +
      "</article>";
    var retry = document.getElementById("blog-retry");
    if (retry) {
      retry.addEventListener("click", function () {
        state.posts = null;
        renderRoute();
      });
    }
  }

  function renderEmpty() {
    root.innerHTML =
      '<article class="blog-frame blog-state">' +
      '<p class="blog-kicker">[ ARCHIVE / 00 ]</p>' +
      "<h2>还没有发布的文章</h2>" +
      "<p>博客已经接好 Sanity，去 Sanity Studio 写下第一篇并点击 Publish，刷新这里就会自动出现。</p>" +
      '<div class="blog-state__actions">' +
      '<a class="md-btn md-btn--tonal md-ripple" href="./home.html#features">逛逛工具</a>' +
      '<a class="md-btn md-btn--outlined md-ripple" href="./changelog.html">查看更新日志</a>' +
      "</div>" +
      "</article>";
  }

  var MONTHS_EN = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

  function monthGroupKey(iso) {
    var d = iso ? new Date(iso) : null;
    if (!d || isNaN(d.getTime())) return "ARCHIVE";
    return d.getFullYear() + " / " + MONTHS_EN[d.getMonth()];
  }

  function shortMonthDay(iso) {
    var d = iso ? new Date(iso) : null;
    if (!d || isNaN(d.getTime())) return "--.--";
    var m = String(d.getMonth() + 1).padStart(2, "0");
    var day = String(d.getDate()).padStart(2, "0");
    return m + "." + day;
  }

  function padNum(n, width) {
    return String(n).padStart(width, "0");
  }

  function slugFileName(post) {
    var raw = (post && (post.slug || post._id)) || "article";
    var cleaned = String(raw).replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "");
    return (cleaned || "article") + ".md";
  }

  function renderWorkspace(posts, activeSlug) {
    if (!posts.length) {
      document.title = CONFIG.siteTitle;
      renderEmpty();
      return;
    }

    var tagMap = Object.create(null);
    posts.forEach(function (p) {
      if (Array.isArray(p.tags)) {
        p.tags.forEach(function (t) {
          if (t) tagMap[t] = (tagMap[t] || 0) + 1;
        });
      }
    });
    var tags = Object.keys(tagMap).sort(function (a, b) {
      return tagMap[b] - tagMap[a];
    });

    var q = state.query.trim().toLowerCase();
    var filtered = posts.filter(function (p) {
      if (state.activeTag && (!Array.isArray(p.tags) || p.tags.indexOf(state.activeTag) === -1)) {
        return false;
      }
      if (!q) return true;
      var hay = [
        p.title || "",
        p.summary || "",
        Array.isArray(p.tags) ? p.tags.join(" ") : "",
      ]
        .join(" ")
        .toLowerCase();
      return hay.indexOf(q) !== -1;
    });

    // 确定右侧当前展示的文章：优先匹配 URL slug，否则默认选中过滤列表第一篇
    var activePost = null;
    if (activeSlug) {
      activePost =
        posts.find(function (p) { return p.slug === activeSlug; }) ||
        state.postCache[activeSlug] ||
        null;
    }
    if (!activePost && filtered.length) {
      activePost = filtered[0];
    } else if (!activePost && posts.length) {
      activePost = posts[0];
    }

    document.title =
      activeSlug && activePost && activePost.title
        ? activePost.title + " · " + CONFIG.siteTitle
        : CONFIG.siteTitle;

    // 按 YYYY / MMM 分组左侧归档
    var groups = [];
    var groupIndex = Object.create(null);
    filtered.forEach(function (p) {
      var key = monthGroupKey(p.publishedAt);
      if (groupIndex[key] == null) {
        groupIndex[key] = groups.length;
        groups.push({ label: key, items: [] });
      }
      groups[groupIndex[key]].items.push(p);
    });

    var tagsHtml = tags.length
      ? '<div class="blog-archive__tags e-btn-group" role="group" aria-label="按标签筛选">' +
        '<button type="button" class="blog-tag-btn' + (!state.activeTag ? " is-active" : "") + '" data-tag="">ALL</button>' +
        tags
          .map(function (t) {
            return (
              '<button type="button" class="blog-tag-btn' +
              (state.activeTag === t ? " is-active" : "") +
              '" data-tag="' + esc(t) + '">#' + esc(t) + "</button>"
            );
          })
          .join("") +
        "</div>"
      : "";

    var archiveListHtml = groups.length
      ? groups
          .map(function (g) {
            return (
              '<div class="blog-month-group">' +
              '<div class="blog-month-group__label">' + esc(g.label) + "</div>" +
              g.items
                .map(function (p) {
                  var isActive = activePost && p.slug === activePost.slug;
                  var firstTag = Array.isArray(p.tags) && p.tags.length ? p.tags[0] : "";
                  var metaText = shortMonthDay(p.publishedAt) + (firstTag ? " / " + firstTag.toUpperCase() : "");
                  return (
                    '<a class="blog-archive-item' + (isActive ? " is-active" : "") + '" href="./blog.html?post=' + encodeURIComponent(p.slug) + '" data-slug="' + esc(p.slug) + '">' +
                    '<div class="blog-archive-item__title">' +
                    '<span class="blog-archive-item__caret" aria-hidden="true">›</span>' +
                    "<span>" + esc(p.title || "未命名文章") + "</span>" +
                    "</div>" +
                    '<div class="blog-archive-item__meta">' +
                    (p.pinned ? '<span class="blog-pin">PIN</span>' : "") +
                    "<span>" + esc(metaText) + "</span>" +
                    "</div>" +
                    "</a>"
                  );
                })
                .join("") +
              "</div>"
            );
          })
          .join("")
      : '<div class="blog-archive__empty">没有匹配的文章，换个关键词试试。</div>';

    var leftPaneHtml =
      '<aside class="blog-frame blog-archive" aria-label="文章归档">' +
      '<div class="blog-pane__head">' +
      '<span class="blog-pane__label">[ ARCHIVE ]</span>' +
      '<span class="blog-pane__count">' + padNum(filtered.length, 2) + "</span>" +
      "</div>" +
      '<div class="blog-archive__search">' +
      '<input type="search" id="blog-search-input" placeholder="$ search..." value="' + esc(state.query) + '" aria-label="搜索文章" />' +
      (state.query ? '<button type="button" class="blog-archive__clear" id="blog-search-clear" aria-label="清空搜索">✕</button>' : "") +
      "</div>" +
      tagsHtml +
      '<div class="blog-archive__list">' + archiveListHtml + "</div>" +
      '<div class="blog-pane__foot"><span>~ KEEP EXPLORING</span></div>' +
      "</aside>";

    // 右栏正文内容
    var readerHtml = "";
    if (!activePost) {
      readerHtml =
        '<article class="blog-frame blog-reader">' +
        '<div class="blog-pane__head">' +
        '<div class="blog-cmd"><span class="blog-cmd__host">finch@home:~</span> $ cat empty.md</div>' +
        "</div>" +
        '<div class="blog-reader__body"><p class="blog-archive__empty">找不到这篇文章，请从左侧归档重新选择。</p></div>' +
        '<div class="blog-pane__foot blog-pane__foot--end"><span>END OF FILE</span></div>' +
        "</article>";
    } else {
      var postIdx = posts.findIndex(function (p) { return p.slug === activePost.slug; });
      var articleNo = postIdx !== -1 ? padNum(postIdx + 1, 3) : "001";
      var cover = activePost.coverUrl ? sanityImageUrl(activePost.coverUrl, 1280) : "";
      var bodyHtml =
        activePost.markdown && activePost.markdown.trim()
          ? renderMarkdown(activePost.markdown)
          : renderPortableText(activePost.body);
      if (!bodyHtml) {
        bodyHtml = "<p>这篇文章暂时还没有正文内容。</p>";
      }

      var articleTagsHtml = Array.isArray(activePost.tags) && activePost.tags.length
        ? '<div class="blog-article__tags">' +
          activePost.tags.map(function (t) { return '<span class="blog-article__tag">#' + esc(t) + "</span>"; }).join("") +
          "</div>"
        : "";

      var pagerHtml = "";
      if (posts.length > 1 && postIdx !== -1) {
        var prev = postIdx > 0 ? posts[postIdx - 1] : null;
        var next = postIdx + 1 < posts.length ? posts[postIdx + 1] : null;
        pagerHtml =
          '<nav class="blog-article__pager" aria-label="相邻文章">' +
          (prev
            ? '<a class="blog-pager-link" href="./blog.html?post=' + encodeURIComponent(prev.slug) + '" data-slug="' + esc(prev.slug) + '">' +
              '<span class="blog-pager-link__label">← PREV</span>' +
              '<span class="blog-pager-link__title">' + esc(prev.title) + "</span></a>"
            : "<div></div>") +
          (next
            ? '<a class="blog-pager-link blog-pager-link--next" href="./blog.html?post=' + encodeURIComponent(next.slug) + '" data-slug="' + esc(next.slug) + '">' +
              '<span class="blog-pager-link__label">NEXT →</span>' +
              '<span class="blog-pager-link__title">' + esc(next.title) + "</span></a>"
            : "<div></div>") +
          "</nav>";
      }

      readerHtml =
        '<article class="blog-frame blog-reader" id="blog-reader">' +
        '<div class="blog-pane__head">' +
        '<div class="blog-cmd"><span class="blog-cmd__host">finch@home:~</span> $ cat <span class="blog-cmd__file">' + esc(slugFileName(activePost)) + "</span></div>" +
        '<div class="e-split e-split--sm e-split--tonal"><button type="button" class="e-split__main" id="blog-copy-link" title="复制文章链接" aria-label="复制文章链接">↗ 复制链接</button><button type="button" class="e-split__toggle" aria-label="更多阅读操作" aria-expanded="false" aria-haspopup="menu"><span class="e-split__caret" aria-hidden="true">▾</span></button><div class="e-split__menu" role="menu" style="left:auto;right:0;transform-origin:top right"><button type="button" class="e-split__item" role="menuitem" onclick="window.scrollTo({top:0,behavior:\'smooth\'})">⬆ 回到页面顶部</button><a class="e-split__item" href="./home.html#features" role="menuitem">🧰 探索小工具</a></div></div>' +
        "</div>" +
        '<div class="blog-reader__body">' +
        '<p class="blog-article__num">[ ARTICLE / ' + articleNo + " ]</p>" +
        '<h2 class="blog-article__title">' + esc(activePost.title || "未命名文章") + "</h2>" +
        '<div class="blog-article__meta">' +
        '<time datetime="' + esc(activePost.publishedAt || "") + '">FINCH0714 / ' + esc(formatDate(activePost.publishedAt)) + "</time>" +
        articleTagsHtml +
        "</div>" +
        (cover ? '<img class="blog-article__cover" src="' + esc(cover) + '" alt="' + esc(activePost.coverAlt || activePost.title || "") + '" />' : "") +
        '<div class="blog-prose">' + bodyHtml + "</div>" +
        pagerHtml +
        "</div>" +
        '<div class="blog-pane__foot blog-pane__foot--end"><span>END OF FILE</span></div>' +
        "</article>";
    }

    root.innerHTML = '<div class="blog-workspace">' + leftPaneHtml + readerHtml + "</div>";

    var searchInput = document.getElementById("blog-search-input");
    if (searchInput) {
      searchInput.addEventListener("input", function (e) {
        state.query = e.target.value;
        var pos = e.target.selectionStart;
        renderWorkspace(posts, activeSlug);
        var next = document.getElementById("blog-search-input");
        if (next) {
          next.focus();
          if (typeof pos === "number") next.setSelectionRange(pos, pos);
        }
      });
    }

    var clearBtn = document.getElementById("blog-search-clear");
    if (clearBtn) {
      clearBtn.addEventListener("click", function () {
        state.query = "";
        renderWorkspace(posts, activeSlug);
      });
    }

    root.querySelectorAll(".blog-tag-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.activeTag = btn.getAttribute("data-tag") || "";
        renderWorkspace(posts, activeSlug);
      });
    });

    root.querySelectorAll("[data-slug]").forEach(function (a) {
      a.addEventListener("click", function (e) {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
        e.preventDefault();
        var targetSlug = a.getAttribute("data-slug");
        if (!targetSlug) return;
        var url = "./blog.html?post=" + encodeURIComponent(targetSlug);
        history.pushState({ slug: targetSlug }, "", url);
        renderWorkspace(posts, targetSlug);
        if (window.innerWidth <= 900) {
          var readerEl = document.getElementById("blog-reader");
          if (readerEl) readerEl.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      });
    });

    var copyLinkBtn = document.getElementById("blog-copy-link");
    if (copyLinkBtn && activePost) {
      copyLinkBtn.addEventListener("click", function () {
        var shareUrl =
          location.origin +
          location.pathname +
          "?post=" +
          encodeURIComponent(activePost.slug);
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(shareUrl).then(function () {
            copyLinkBtn.textContent = "✓ 已复制"; if (window.MD && MD.toast) MD.toast("已复制文章链接");
            setTimeout(function () { copyLinkBtn.textContent = "↗ 复制链接"; }, 1400);
          }).catch(function () {});
        }
      });
    }

    root.querySelectorAll(".blog-code__copy").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var pre = btn.closest(".blog-code") && btn.closest(".blog-code").querySelector("pre");
        if (!pre || !navigator.clipboard) return;
        navigator.clipboard.writeText(pre.textContent || "").then(function () {
          btn.textContent = "COPIED";
          setTimeout(function () { btn.textContent = "COPY"; }, 1400);
        });
      });
    });
  }

  function renderRoute() {
    var slug = getSlugFromUrl();
    if (!state.posts) {
      renderLoading();
    }
    fetchPostList()
      .then(function (posts) {
        if (slug && !posts.some(function (p) { return p.slug === slug; })) {
          return fetchSinglePost(slug).then(function (single) {
            if (single) {
              var merged = [single].concat(posts);
              renderWorkspace(merged, slug);
            } else {
              renderWorkspace(posts, slug);
            }
          });
        }
        renderWorkspace(posts, slug);
      })
      .catch(renderError);
  }

  window.addEventListener("popstate", renderRoute);
  renderRoute();
})();
