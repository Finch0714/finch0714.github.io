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
      '<div class="blog-code__bar">' +
      "<span>" + esc(label) + "</span>" +
      '<button type="button" class="blog-code__copy">复制</button>' +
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
        out.push("<table>" + thead + tbody + "</table>");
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
      '<div class="blog-list">' +
      [0, 1, 2]
        .map(function () {
          return (
            '<div class="md-card md-card--elevated blog-skeleton">' +
            '<div class="blog-skel-bar blog-skel-bar--short"></div>' +
            '<div class="blog-skel-bar blog-skel-bar--title"></div>' +
            '<div class="blog-skel-bar"></div>' +
            "</div>"
          );
        })
        .join("") +
      "</div>";
  }

  function renderError(err) {
    root.innerHTML =
      '<article class="md-card md-card--elevated blog-state">' +
      '<div><span class="md-chip">连接失败</span></div>' +
      "<h2>暂时拉不到博客内容</h2>" +
      "<p>无法连接到 Sanity 内容接口（" + esc(err && err.message ? err.message : "网络超时或跨域未放行") +
      "）。如果你刚建好项目，请确认已在 Sanity 控制台的 <code>API → CORS origins</code> 中添加当前域名。</p>" +
      '<div class="blog-state__actions">' +
      '<button type="button" class="md-btn md-btn--tonal md-ripple" id="blog-retry">重新加载</button>' +
      '<a class="md-btn md-btn--outlined md-ripple" href="./about.html">返回关于页</a>' +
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
      '<article class="md-card md-card--elevated blog-state">' +
      '<div><span class="md-chip">已连接 Sanity</span></div>' +
      "<h2>还没有发布的文章</h2>" +
      "<p>博客已经接好 Sanity，去你的 Sanity Studio 写下第一篇并点击 Publish，刷新这里就会自动出现。</p>" +
      '<div class="blog-state__actions">' +
      '<a class="md-btn md-btn--tonal md-ripple" href="./about.html#features">逛逛工具</a>' +
      '<a class="md-btn md-btn--outlined md-ripple" href="./changelog.html">查看更新日志</a>' +
      "</div>" +
      "</article>";
  }

  function renderList(posts) {
    document.title = CONFIG.siteTitle;
    if (hero) hero.hidden = false;

    if (!posts.length) {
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

    var toolbarHtml =
      '<div class="blog-toolbar">' +
      '<div class="blog-search">' +
      '<input type="search" id="blog-search-input" placeholder="搜索标题、摘要或标签…" value="' + esc(state.query) + '" aria-label="搜索文章" />' +
      (state.query ? '<button type="button" class="blog-search__clear" id="blog-search-clear" aria-label="清空搜索">✕</button>' : "") +
      "</div>" +
      '<span class="blog-count md-mono">共 ' + filtered.length + " 篇</span>" +
      "</div>";

    var tagsHtml = tags.length
      ? '<div class="blog-tags">' +
        '<button type="button" class="blog-tag-btn' + (!state.activeTag ? " is-active" : "") + '" data-tag="">全部</button>' +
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

    var cardsHtml = filtered.length
      ? '<div class="blog-list">' +
        filtered
          .map(function (p) {
            var cover = p.coverUrl ? sanityImageUrl(p.coverUrl, 640) : "";
            var mins = estimateMinutes(p);
            var tagChips = Array.isArray(p.tags) && p.tags.length
              ? '<div class="blog-card__tags">' +
                p.tags.map(function (t) { return '<span class="md-chip">#' + esc(t) + "</span>"; }).join("") +
                "</div>"
              : "";
            return (
              '<a class="md-card md-card--elevated blog-card' + (cover ? " has-cover" : "") + '" href="./blog.html?post=' + encodeURIComponent(p.slug) + '" data-slug="' + esc(p.slug) + '">' +
              '<div class="blog-card__body">' +
              '<div class="blog-card__meta">' +
              (p.pinned ? '<span class="blog-pin">置顶</span>' : "") +
              '<time class="md-mono" datetime="' + esc(p.publishedAt || "") + '">' + esc(formatDate(p.publishedAt)) + "</time>" +
              "<span>约 " + mins + " 分钟阅读</span>" +
              "</div>" +
              '<h2 class="blog-card__title">' + esc(p.title || "未命名文章") + "</h2>" +
              (p.summary ? '<p class="blog-card__summary">' + esc(p.summary) + "</p>" : "") +
              tagChips +
              "</div>" +
              (cover ? '<img class="blog-card__cover" src="' + esc(cover) + '" alt="' + esc(p.coverAlt || p.title || "") + '" loading="lazy" />' : "") +
              "</a>"
            );
          })
          .join("") +
        "</div>"
      : '<article class="md-card md-card--elevated blog-state"><h2>没有找到匹配的文章</h2><p>换个关键词或切换标签试试。</p></article>';

    root.innerHTML = toolbarHtml + tagsHtml + cardsHtml;

    var searchInput = document.getElementById("blog-search-input");
    if (searchInput) {
      searchInput.addEventListener("input", function (e) {
        state.query = e.target.value;
        var pos = e.target.selectionStart;
        renderList(posts);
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
        renderList(posts);
      });
    }

    root.querySelectorAll(".blog-tag-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.activeTag = btn.getAttribute("data-tag") || "";
        renderList(posts);
      });
    });

    root.querySelectorAll(".blog-card[data-slug]").forEach(function (a) {
      a.addEventListener("click", function (e) {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
        e.preventDefault();
        navigateTo(a.getAttribute("data-slug"));
      });
    });
  }

  function renderArticle(post) {
    if (hero) hero.hidden = true;

    if (!post) {
      document.title = "文章不存在 · " + CONFIG.siteTitle;
      root.innerHTML =
        '<article class="md-card md-card--elevated blog-state">' +
        "<h2>找不到这篇文章</h2>" +
        "<p>它可能已经被撤回，或者链接地址不对。</p>" +
        '<div class="blog-state__actions">' +
        '<a class="md-btn md-btn--tonal md-ripple" href="./blog.html" id="blog-go-list">返回博客列表</a>' +
        "</div>" +
        "</article>";
      var back = document.getElementById("blog-go-list");
      if (back) {
        back.addEventListener("click", function (e) {
          e.preventDefault();
          navigateTo("");
        });
      }
      return;
    }

    document.title = (post.title || "文章") + " · Finch0714";
    var mins = estimateMinutes(post);
    var cover = post.coverUrl ? sanityImageUrl(post.coverUrl, 1280) : "";
    var bodyHtml =
      post.markdown && post.markdown.trim()
        ? renderMarkdown(post.markdown)
        : renderPortableText(post.body);
    if (!bodyHtml) {
      bodyHtml = "<p>这篇文章暂时还没有正文内容。</p>";
    }

    var tagChips = Array.isArray(post.tags) && post.tags.length
      ? '<div class="blog-card__tags">' +
        post.tags.map(function (t) { return '<span class="md-chip">#' + esc(t) + "</span>"; }).join("") +
        "</div>"
      : "";

    // 上一篇 / 下一篇
    var pagerHtml = "";
    if (Array.isArray(state.posts) && state.posts.length > 1) {
      var idx = state.posts.findIndex(function (p) { return p.slug === post.slug; });
      if (idx !== -1) {
        var prev = idx > 0 ? state.posts[idx - 1] : null;
        var next = idx + 1 < state.posts.length ? state.posts[idx + 1] : null;
        pagerHtml =
          '<nav class="blog-article__pager" aria-label="相邻文章">' +
          (prev
            ? '<a class="md-card md-card--elevated blog-pager-link" href="./blog.html?post=' + encodeURIComponent(prev.slug) + '" data-slug="' + esc(prev.slug) + '">' +
              '<span class="blog-pager-link__label">← 上一篇</span>' +
              '<span class="blog-pager-link__title">' + esc(prev.title) + "</span></a>"
            : "<div></div>") +
          (next
            ? '<a class="md-card md-card--elevated blog-pager-link blog-pager-link--next" href="./blog.html?post=' + encodeURIComponent(next.slug) + '" data-slug="' + esc(next.slug) + '">' +
              '<span class="blog-pager-link__label">下一篇 →</span>' +
              '<span class="blog-pager-link__title">' + esc(next.title) + "</span></a>"
            : "<div></div>") +
          "</nav>";
      }
    }

    root.innerHTML =
      '<div class="blog-article-nav">' +
      '<a class="md-btn md-btn--outlined md-ripple blog-back" href="./blog.html" id="blog-back-btn">← 返回列表</a>' +
      "</div>" +
      '<article class="md-card md-card--elevated blog-article">' +
      '<header class="blog-article__head">' +
      '<h1 class="blog-article__title">' + esc(post.title || "未命名文章") + "</h1>" +
      '<div class="blog-article__meta">' +
      '<time class="md-mono" datetime="' + esc(post.publishedAt || "") + '">' + esc(formatDate(post.publishedAt)) + "</time>" +
      "<span>约 " + mins + " 分钟阅读</span>" +
      "</div>" +
      tagChips +
      "</header>" +
      (cover ? '<img class="blog-article__cover" src="' + esc(cover) + '" alt="' + esc(post.coverAlt || post.title || "") + '" />' : "") +
      '<div class="blog-prose">' + bodyHtml + "</div>" +
      "</article>" +
      pagerHtml;

    var backBtn = document.getElementById("blog-back-btn");
    if (backBtn) {
      backBtn.addEventListener("click", function (e) {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
        e.preventDefault();
        navigateTo("");
      });
    }

    root.querySelectorAll(".blog-pager-link[data-slug]").forEach(function (a) {
      a.addEventListener("click", function (e) {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
        e.preventDefault();
        navigateTo(a.getAttribute("data-slug"));
      });
    });

    root.querySelectorAll(".blog-code__copy").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var pre = btn.closest(".blog-code") && btn.closest(".blog-code").querySelector("pre");
        if (!pre || !navigator.clipboard) return;
        navigator.clipboard.writeText(pre.textContent || "").then(function () {
          btn.textContent = "已复制";
          setTimeout(function () { btn.textContent = "复制"; }, 1400);
        });
      });
    });
  }

  function renderRoute() {
    var slug = getSlugFromUrl();
    renderLoading();
    if (slug) {
      fetchSinglePost(slug)
        .then(function (post) {
          renderArticle(post);
          // 后台顺手把列表也拉一下，方便显示上一篇/下一篇
          if (!state.posts) {
            fetchPostList().then(function () {
              if (getSlugFromUrl() === slug && post) renderArticle(post);
            }).catch(function () {});
          }
        })
        .catch(renderError);
    } else {
      fetchPostList().then(renderList).catch(renderError);
    }
  }

  window.addEventListener("popstate", renderRoute);
  renderRoute();
})();
