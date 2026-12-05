function decodeQP(s) {
  return s.replace(/=\r?\n/g, "").replace(/=([A-Fa-f0-9]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
}
function decodeBase64Blocks(raw) {
  const blocks = raw.match(/(?:[A-Za-z0-9+\/]{60,}={0,2}\r?\n)+/g) || [];
  let out = "";
  for (const b of blocks) {
    try { out += " " + atob(b.replace(/\s+/g, "")); } catch (_) {}
  }
  return out;
}
function extractCode(raw) {
  let t = raw + " " + decodeQP(raw) + " " + decodeBase64Blocks(raw);
  t = t.replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ");
  const near = t.match(/(?:code|kód|cod)[^0-9]{0,60}(\d{4,8})(?!\d)/i);
  if (near) return near[1];
  const any = t.match(/(?<![#\w])(\d{6})(?!\w)/);
  return any ? any[1] : null;
}
function cors(env) {
  return {
    "Access-Control-Allow-Origin": env.ALLOWED_ORIGIN || "*",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Content-Type": "application/json",
    "Cache-Control": "no-store"
  };
}
const ALLOWED_SENDERS = ["tiktok", "instagram"];
export default {
  async email(message, env, ctx) {
    const alias = (message.to || "").toLowerCase().split("@")[0];
    if (!/^[a-z0-9]{8,24}$/.test(alias)) return;
    if (env.FORWARD_TO) {
      try { await message.forward(env.FORWARD_TO); } catch (_) {}
    }
    const fromHeader = (message.headers.get("from") || "").toLowerCase();
    if (!ALLOWED_SENDERS.some((s) => fromHeader.includes(s))) return;
    if (message.rawSize > 1e6) return;
    const raw = await new Response(message.raw).text();
    const code = extractCode(raw);
    if (!code) return;
    await env.CODES.put("code:" + alias, JSON.stringify({ code, ts: Date.now() }), { expirationTtl: 900 });
  },
  async fetch(request, env) {
    const headers = cors(env);
    if (request.method === "OPTIONS") return new Response(null, { headers });
    const url = new URL(request.url);
    if (url.pathname !== "/api/code") {
      return new Response(JSON.stringify({ error: "not found" }), { status: 404, headers });
    }
    const alias = (url.searchParams.get("alias") || "").toLowerCase();
    if (!/^[a-z0-9]{8,24}$/.test(alias)) {
      return new Response(JSON.stringify({ error: "bad alias" }), { status: 400, headers });
    }
    const v = await env.CODES.get("code:" + alias);
    const data = v ? JSON.parse(v) : null;
    return new Response(JSON.stringify({ code: data ? data.code : null }), { headers });
  }
};
