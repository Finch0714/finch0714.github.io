/**
 * Cloudflare Pages Function: /api/steam-data
 * 实时从 Steam Web API 拉取完整游戏库、游玩时长与个人资料（合并手动记录游戏），
 * 在 Cloudflare 边缘缓存 5 分钟，无需每日触发 GitHub Actions 重新部署。
 */
const DEFAULT_STEAM_ID = "76561199778292070";

const CACHED_ICONS = new Set([
  "1881340.jpg",
  "2358720.jpg",
  "245390.jpg",
  "2567870.jpg",
  "2600140.jpg",
  "271590.jpg",
  "322330.jpg",
  "3240220.jpg",
  "413150.jpg",
  "420530.jpg",
  "431960.jpg",
  "438100.jpg",
  "578080.jpg",
  "730.jpg",
  "avatar.jpg",
  "manual_01.jpg",
  "manual_02.jpg",
]);

const GAME_IMAGE_OVERRIDES = {
  3240220: "https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/3240220/header.jpg",
};

const MANUAL_GAMES = [
  {
    appid: "manual_01",
    name: "Cyberpunk 2077",
    playtime: 66.4,
    icon: "./assets/steam/manual_01.jpg",
  },
  {
    appid: "manual_02",
    name: "Minecraft Java Edition",
    playtime: 843,
    icon: "./assets/steam/manual_02.jpg",
  },
];

function jsonResponse(body, status = 200, maxAge = 300) {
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

function resolveIcon(appid) {
  const filename = `${appid}.jpg`;
  if (CACHED_ICONS.has(filename)) {
    return `./assets/steam/${filename}`;
  }
  return (
    GAME_IMAGE_OVERRIDES[appid] ||
    `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${appid}/capsule_184x69.jpg`
  );
}

export async function onRequestGet(context) {
  const env = context.env || {};
  const steamId = String(env.STEAM_ID || DEFAULT_STEAM_ID).trim();
  const steamKey = String(env.STEAM_KEY || "").trim();

  if (!steamKey) {
    return jsonResponse(
      { ok: false, live: false, needs_key: true, error: "STEAM_KEY not configured" },
      200,
      15
    );
  }

  const summaryUrl =
    `https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v0002/` +
    `?key=${encodeURIComponent(steamKey)}&steamids=${encodeURIComponent(steamId)}`;
  const libraryUrl =
    `https://api.steampowered.com/IPlayerService/GetOwnedGames/v0001/` +
    `?key=${encodeURIComponent(steamKey)}&steamid=${encodeURIComponent(steamId)}` +
    `&format=json&include_appinfo=true&include_played_free_games=true&skip_unvetted_apps=false&include_free_sub=true`;

  try {
    const [summaryRes, libraryRes] = await Promise.all([
      fetch(summaryUrl, { cf: { cacheTtl: 60, cacheEverything: true } }),
      fetch(libraryUrl, { cf: { cacheTtl: 300, cacheEverything: true } }),
    ]);

    if (!summaryRes.ok) throw new Error(`Summary HTTP ${summaryRes.status}`);
    if (!libraryRes.ok) throw new Error(`Library HTTP ${libraryRes.status}`);

    const [summaryJson, libraryJson] = await Promise.all([
      summaryRes.json(),
      libraryRes.json(),
    ]);

    const player = summaryJson?.response?.players?.[0];
    if (!player) throw new Error("Empty Steam player profile");

    const allGames = libraryJson?.response?.games || [];
    const processedGames = [];
    let steamTotalMin = 0;

    for (const g of allGames) {
      const mins = Number(g.playtime_forever) || 0;
      if (mins > 0) {
        steamTotalMin += mins;
        processedGames.push({
          appid: g.appid,
          name: g.name,
          playtime: Math.round((mins / 60) * 10) / 10,
          icon: resolveIcon(g.appid),
        });
      }
    }

    for (const m of MANUAL_GAMES) {
      processedGames.push({ ...m });
    }
    processedGames.sort((a, b) => b.playtime - a.playtime);

    const manualTotalH = MANUAL_GAMES.reduce((sum, g) => sum + g.playtime, 0);
    const totalHours = Math.round((steamTotalMin / 60 + manualTotalH) * 10) / 10;
    const nowSec = Math.floor(Date.now() / 1000);

    return jsonResponse(
      {
        ok: true,
        live: true,
        name: player.personaname || "Steam 用户",
        avatar: CACHED_ICONS.has("avatar.jpg") ? "./assets/steam/avatar.jpg" : player.avatarfull,
        avatar_remote: player.avatarfull || null,
        state: typeof player.personastate === "number" ? player.personastate : 0,
        game_ingame: player.gameextrainfo || null,
        game_id: player.gameid || null,
        lastlogoff: player.lastlogoff || null,
        profile_url: player.profileurl || `https://steamcommunity.com/profiles/${steamId}/`,
        total_hours: totalHours,
        game_count: processedGames.length,
        updated_at: player.lastlogoff || nowSec,
        fetched_at: nowSec,
        games_list: processedGames,
      },
      200,
      300
    );
  } catch (err) {
    return jsonResponse(
      {
        ok: false,
        live: false,
        error: err && err.message ? err.message : "Steam data unavailable",
      },
      200,
      15
    );
  }
}
