/**
 * Cloudflare Pages Function: /api/steam-status
 * 实时查询 Steam 在线状态（优先使用 Cloudflare Pages 环境变量 STEAM_KEY 调用官方 Web API，
 * 未配置时自动尝试公开资料 XML 兜底，并带 30 秒边缘缓存）。
 */
const DEFAULT_STEAM_ID = "76561199778292070";

function jsonResponse(body, status = 200, maxAge = 30) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": maxAge > 0
        ? `public, max-age=${maxAge}, s-maxage=${maxAge}`
        : "no-store",
      "Access-Control-Allow-Origin": "*",
    },
  });
}

function decodeXml(str) {
  return String(str || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

function pickXmlTag(xml, tag) {
  const m = xml.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, "i"));
  return m ? decodeXml(m[1]) : "";
}

async function fetchViaWebApi(key, steamId) {
  const url =
    `https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v0002/` +
    `?key=${encodeURIComponent(key)}&steamids=${encodeURIComponent(steamId)}`;
  const res = await fetch(url, {
    cf: { cacheTtl: 30, cacheEverything: true },
  });
  if (!res.ok) throw new Error(`Steam Web API HTTP ${res.status}`);
  const data = await res.json();
  const player = data?.response?.players?.[0];
  if (!player) throw new Error("Empty player summary");
  return {
    ok: true,
    live: true,
    source: "steam-api",
    steamid: player.steamid || steamId,
    name: player.personaname || "",
    state: typeof player.personastate === "number" ? player.personastate : 0,
    game_ingame: player.gameextrainfo || null,
    game_id: player.gameid || null,
    lastlogoff: player.lastlogoff || null,
    profile_url: player.profileurl || `https://steamcommunity.com/profiles/${steamId}/`,
    fetched_at: Math.floor(Date.now() / 1000),
  };
}

async function fetchViaPublicXml(steamId) {
  const url = `https://steamcommunity.com/profiles/${encodeURIComponent(steamId)}/?xml=1`;
  const res = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0 (compatible; FinchSite/1.0)" },
    cf: { cacheTtl: 30, cacheEverything: true },
  });
  if (!res.ok) throw new Error(`Steam XML HTTP ${res.status}`);
  const xml = await res.text();
  const onlineState = pickXmlTag(xml, "onlineState").toLowerCase();
  if (!onlineState) throw new Error("Invalid Steam XML");
  const stateMessage = pickXmlTag(xml, "stateMessage")
    .replace(/<br\s*\/?>/gi, " · ")
    .replace(/<[^>]+>/g, "")
    .trim();
  const inGameBlock = pickXmlTag(xml, "inGameInfo");
  const gameName = inGameBlock ? pickXmlTag(inGameBlock, "gameName") : "";
  const stateMap = { offline: 0, online: 1, "in-game": 1 };
  return {
    ok: true,
    live: true,
    source: "steam-xml",
    steamid: steamId,
    name: pickXmlTag(xml, "steamID"),
    state: stateMap[onlineState] ?? 0,
    game_ingame: onlineState === "in-game" ? (gameName || stateMessage || "游戏中") : null,
    game_id: null,
    state_message: stateMessage || null,
    lastlogoff: null,
    profile_url: `https://steamcommunity.com/profiles/${steamId}/`,
    fetched_at: Math.floor(Date.now() / 1000),
  };
}

export async function onRequestGet(context) {
  const env = context.env || {};
  const steamId = String(env.STEAM_ID || DEFAULT_STEAM_ID).trim();
  const steamKey = String(env.STEAM_KEY || "").trim();

  if (steamKey) {
    try {
      const payload = await fetchViaWebApi(steamKey, steamId);
      return jsonResponse(payload, 200, 30);
    } catch (err) {
      // 官方 API 临时异常时尝试 XML 兜底
    }
  }

  try {
    const payload = await fetchViaPublicXml(steamId);
    return jsonResponse(payload, 200, 30);
  } catch (err) {
    return jsonResponse(
      {
        ok: false,
        live: false,
        needs_key: !steamKey,
        error: err && err.message ? err.message : "Steam status unavailable",
        fetched_at: Math.floor(Date.now() / 1000),
      },
      200,
      10
    );
  }
}
