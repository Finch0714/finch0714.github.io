/* ==========================================================================
   站点数据 —— 功能入口的单一数据源
   顶部导航与首页功能网格都从这里读取，改一处全站生效。
   新增功能只需在 SITE_FEATURES 里加一项。
   ========================================================================== */

window.SITE = {
  name: "Finch0714",
  tagline: "海浪的声音平静了我的心灵。",
  avatar: "./assets/avatar-160.jpg",
  bio: "你好！欢迎来到我的主页。我是一个热衷于终身学习和影视、游戏的探索者。",
  bilibili: "https://space.bilibili.com/2066563707",
  contacts: [
    { label: "QQ", value: "861288676" },
    { label: "EMAIL", value: "finch0714@qq.com" },
    { label: "STEAM", value: "76561199778292070" },
  ],
  /* 资源预热：进站就在空闲时把跨网/跨域的开销提前付掉。
     由 assets/nav.js 执行（状态页自己会取数，所以会跳过）。 */
  warmup: {
    /* 状态页经家里小主机取这份 JSON（IPv6 首选，失败自动切 Tailscale） */
    statusPath: "/status.json",
    statusUrl: "https://nav.classdisk.dynv6.net:9443/status.json",
    statusPage: "status.html",
    /* 字体样式表：自托管（assets/fonts.css）。 */
    fontCss: "./assets/fonts.css",
    /* 外域预连接由 assets/home-route.js 按探测结果动态决定 */
    origins: [],
  },
};

window.SITE_NAV = [
  { id: "home", title: "主页", icon: "🏠", url: "./home.html" },
  { id: "tools", title: "工具", icon: "🧰", url: "./home.html#features" },
  { id: "campus", title: "庐中漫游", icon: "🏫", url: "./campus/" },
  { id: "startpage", title: "起始页", icon: "🧭", url: "./startpage.html" },
  { id: "steam_status", title: "Steam 信息", icon: "🎮", url: "./steaminfo.html" },
  { id: "letter", title: "信", icon: "✉️", url: "./letter.html" },
  { id: "changelog", title: "更新日志", icon: "🗓️", url: "./changelog.html" },
  { id: "blog", title: "博客", icon: "✍️", url: "./blog.html" },
  { id: "about", title: "关于", icon: "ℹ️", url: "./about.html" },
];

window.SITE_FEATURES = [
  {
    id: "home",
    title: "主页",
    icon: "🏠",
    url: "./home.html",
    btn: "回到主页",
    desc: "个人简介、联系方式，以及这个站点的全部功能入口。",
    tags: ["Home"],
    panel: false,
  },
  {
    id: "about",
    title: "关于本站",
    icon: "ℹ️",
    url: "./about.html",
    btn: "查看详情",
    desc: "站点基本信息、技术架构与致谢名单。",
    tags: ["About", "致谢"],
  },
  {
    id: "campus",
    title: "庐中漫游",
    icon: "🏫",
    url: "./campus/",
    btn: "进入漫游",
    desc: "安徽省庐江中学校园 3D WebGL 漫游，支持键鼠/触屏移动与小地图传送。",
    tags: ["3D", "WebGL"],
  },
  {
    id: "startpage",
    title: "浏览器起始页",
    icon: "🧭",
    url: "./startpage.html",
    btn: "打开起始页",
    desc: "简洁无广告的自用浏览器起始页，支持聚合搜索与常用站点快捷导航。",
    tags: ["导航", "起始页"],
  },
  {
    id: "mc_query",
    title: "MC 智能查询",
    icon: "⛏️",
    url: "./mcquery.html",
    btn: "进入查询",
    desc: "输入服务器 IP 或玩家 ID，秒查在线状态、在线人数、版本与正版皮肤。",
    tags: ["Minecraft", "实时"],
  },
  {
    id: "steam_status",
    title: "Steam 信息",
    icon: "🎮",
    url: "./steaminfo.html",
    btn: "查看游戏库",
    desc: "自动同步的 Steam 游戏库，含总游戏数、累计时长与每个游戏的时长排行。",
    tags: ["每日同步"],
  },
  {
    id: "server_status",
    title: "家庭服务器",
    icon: "🖥️",
    url: "./status.html",
    btn: "查看状态",
    desc: "我家那台 Phicomm N1 小主机的实时状态：负载、CPU 温度、内存、磁盘与运行中的容器。",
    tags: ["实时"],
  },
  {
    id: "visitor_stats",
    title: "访客统计",
    icon: "📊",
    url: "./stats.html",
    btn: "看看数据",
    desc: "自己搭的统计：总浏览、总访客、最近 30 天走势，以及访客的浏览器、系统、设备与来源分布。",
    tags: ["自建"],
  },
  {
    id: "reaction_test",
    title: "反应速度测试",
    icon: "⚡",
    url: "./reactiontest.html",
    btn: "进入测试",
    desc: "三轮随机延迟测试，看变绿的一瞬间你有多快。",
    tags: ["3 轮"],
  },
  {
    id: "cps_test",
    title: "点击速度测试",
    icon: "👆",
    url: "./cps.html",
    btn: "开始挑战",
    desc: "5 秒 / 10 秒两种模式，测出你的 CPS 手速并给出称号。",
    tags: ["CPS"],
  },
  {
    id: "rank_list",
    title: "夯到拉排行",
    icon: "🏆",
    url: "./rank.html",
    btn: "开始排行",
    desc: "拖拽排序生成「夯 → 拉完了」五档排行榜，一键导出 4K 高清图。",
    tags: ["可导出"],
  },
  {
    id: "lucky_draw",
    title: "抽大奖",
    icon: "🎁",
    url: "./luckydraw.html",
    btn: "去抽奖",
    desc: "九宫格转盘抽奖，每天 3 次机会，看看能不能抽到超级大奖。",
    tags: ["每日 3 次"],
    hide: true,
  },
  {
    id: "private_sites",
    title: "个人私藏网站",
    icon: "🔗",
    url: "https://b23.tv/to79uAN",
    btn: "点击进入",
    external: true,
    desc: "我自己收藏整理的一批好用的网站，持续更新中。",
    tags: ["外链"],
  },
  {
    id: "letter",
    title: "信",
    icon: "✉️",
    url: "./letter.html",
    btn: "展开阅读",
    desc: "写给自己，也写给一些人。",
    tags: ["随笔"],
  },
  {
    id: "changelog",
    title: "更新日志",
    icon: "🗓️",
    url: "./changelog.html",
    btn: "查看更新",
    desc: "按日期浏览站点的主要功能更新与修复。",
    tags: ["Changelog"],
  },
  {
    id: "blog",
    title: "博客",
    icon: "✍️",
    url: "./blog.html",
    btn: "进入博客",
    desc: "独立博客，记录技术折腾、生活随笔与偶然产生的想法，支持云端实时发文。",
    tags: ["Blog", "随笔"],
  },
];

(function mountPearl() {
  var siteScript = document.currentScript;
  if (!siteScript) return;
  var src = new URL("finch-bot.js", siteScript.src).href;
  var botPage = (location.pathname.split("/").pop() || "index").replace(/\.html$/i, "");
  function inject() {
    if (window.Pearl) return;
    var pearl = document.createElement("script");
    pearl.src = src;
    pearl.async = true;
    pearl.dataset.botPage = botPage;
    document.head.appendChild(pearl);
  }
  function schedule() {
    if ("requestIdleCallback" in window) {
      requestIdleCallback(inject, { timeout: 1500 });
    } else {
      setTimeout(inject, 300);
    }
  }
  if (document.readyState === "complete") {
    schedule();
  } else {
    window.addEventListener("load", schedule, { once: true });
  }
})();
