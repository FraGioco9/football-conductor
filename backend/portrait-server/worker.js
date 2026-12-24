// Football Conductor photo server: hands one player text at a time to the owner's ChatGPT and stores the
// photo it sends back until the owner reviews it. Separate Cloudflare Worker, isolated from the game and its
// database. See docs/portrait-server.md before changing or publishing it.
//
// The Worker name, the PortraitTest class, the TEST binding, the tool names and the storage keys are kept
// from the first version: renaming them would lose stored photos or force the owner to reconnect ChatGPT.
import { DurableObject } from "cloudflare:workers";
const ASPECT_RATIO = "3:4",
  MAX = 20971520,
  PART = 1000000,
  CLIENT = "chatgpt-portrait-test";
const enc = new TextEncoder();
const hash = async (s) =>
  [...new Uint8Array(await crypto.subtle.digest("SHA-256", typeof s === "string" ? enc.encode(s) : s))]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
const rnd = () =>
  [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, "0")).join("");
const H = {
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
};
const json = (b, status = 200, h = {}) => Response.json(b, { status, headers: { ...H, ...h } });
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
const okRedirect = (u) => {
  try {
    const x = new URL(u);
    return (
      x.origin === "https://chatgpt.com" &&
      !x.username &&
      !x.hash &&
      (x.pathname === "/connector_platform_oauth_redirect" || x.pathname.startsWith("/connector/oauth/"))
    );
  } catch {
    return false;
  }
};
const okFile = (u) => {
  try {
    const x = new URL(u);
    return (
      x.protocol === "https:" &&
      !x.port &&
      !x.username &&
      /(^|\.)(oaiusercontent\.com|openai\.com|chatgpt\.com)$/.test(x.hostname)
    );
  } catch {
    return false;
  }
};
const kind = (b) =>
  b[0] === 137 && b[1] === 80 && b[2] === 78 && b[3] === 71
    ? "image/png"
    : b[0] === 255 && b[1] === 216
      ? "image/jpeg"
      : b[0] === 82 && b[1] === 73 && b[8] === 87 && b[9] === 69
        ? "image/webp"
        : null;
const EV = "player_photo.requested",
  EXT = "io.modelcontextprotocol/events",
  WAIT = 600000;
const EVENTS = [
  {
    name: EV,
    title: "Foto giocatore richiesta",
    description:
      "Fires when the owner presses the Generate photo button in Football Conductor. For each event call get_next_player, generate exactly one new image natively from its image_prompt, then pass the original file to save_player_photo.",
    delivery: ["webhook"],
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    payloadSchema: {
      type: "object",
      properties: {
        player_id: { type: "integer" },
        request: { type: "integer" },
        instructions: { type: "string" },
      },
      required: ["player_id", "request", "instructions"],
    },
  },
];
const host = (u) => {
  try {
    return new URL(u).hostname;
  } catch {
    return null;
  }
};
const okHook = (u) => {
  try {
    const x = new URL(u);
    return (
      x.protocol === "https:" &&
      !x.port &&
      !x.username &&
      !x.hash &&
      /(^|\.)(openai\.com|chatgpt\.com|oaiusercontent\.com)$/.test(x.hostname)
    );
  } catch {
    return false;
  }
};
const secretBytes = (v) => {
  try {
    if (typeof v !== "string" || !v.startsWith("whsec_")) return null;
    const b = Uint8Array.from(atob(v.slice(6)), (c) => c.charCodeAt(0));
    return b.length >= 24 && b.length <= 64 ? b : null;
  } catch {
    return null;
  }
};
const sign = async (v, id, ts, body) => {
  const k = await crypto.subtle.importKey("raw", secretBytes(v), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
  ]);
  return (
    "v1," +
    btoa(
      String.fromCharCode(
        ...new Uint8Array(await crypto.subtle.sign("HMAC", k, enc.encode(id + "." + ts + "." + body))),
      ),
    )
  );
};
const subId = (h) => "sub_" + h.slice(0, 16);
const hashes = (v) => {
  const l = typeof v === "string" ? v.split(",").map((x) => x.trim()) : [];
  return l.length && l.every((x) => /^[a-f0-9]{64}$/.test(x)) ? l : [];
};
const okJob = (j) =>
  j &&
  Number.isSafeInteger(j.player_id) &&
  j.player_id > 0 &&
  /^[a-f0-9]{16}$/.test(j.appearance_fingerprint) &&
  typeof j.image_prompt === "string" &&
  j.image_prompt.length >= 200 &&
  j.image_prompt.length <= 12000;
const INFO = {
  name: "football-conductor-photo-test",
  title: "Football Conductor",
  version: "1.5.0",
  icons: [
    {
      src: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAMAAABEpIrGAAAAYFBMVEUenpEbXlrW3NoYMDQUKCxWYmWep6e5wsEdh3x4g4QWJSsoPUEXJisAQEAXJivx9vMXJisgtqVueXsAAAAXJiuzu7ooNjtHVFcZSEgceHGPmZk2REhCT1MepZdXY2bR19ZQMt4BAAAAIHRSTlP////uKf//////RP+7BP7/gv//AHX////////8/////ymwO0EAAAGJSURBVHjajZPpdoQgDIUDKjpLjRv7CO//lg06Ip5Oe3p/4IH7hYQIMM9zfV8+qiZvBvKr/hdVdQLq/g/VM/yMfxhjtkUv+ucM94tpLIybVts3QtEWsBQ2W5MHYK3tmBRpaYHhYq+W7ZMQm8rQdzgBSzY7Jq599H1nC6CCwtbRbWujOQEYbc5142EPGiEDsJrD9pz7I+l6ABZyNyYujiPD2L0BA4etJG9OP9eQq2t49IVvL8ekcIGpeXtTYAR27QOF460I38sugAnj692T7uxZBoJUUuXNIVf1Bl4t4lY962DtWHEDNoCKo+0rxixYZq6XYwMiopRt20pSCPItVQB8mpxzlAZR6zS2NJ3KGnzCJaLQ9CvpK9NZfAHIGLVCdESqR+8QlY5RnABty/sbotcphfZIHeOIrwzwFExDUK3WUoXEuz3RkC6tbppGURjyrXJFKHpFizpdWno34UVyqXoulBLJR5fWqHd3mJ83LLQf81Covujp+alQCOXM1/95vOn9L8MHLfcv8r4BMGQ8mbGV/b0AAAAASUVORK5CYII=",
      mimeType: "image/png",
      sizes: ["32x32"],
    },
  ],
};
const sec = [{ type: "oauth2", scopes: ["portrait"] }];
const TOOLS = [
  {
    name: "get_next_player",
    title: "Prossimo giocatore",
    description:
      "Use this when the user asks to generate the next Football Conductor player photo. Returns the exact image text for one player, or says that nothing is left. Generate ONE new image natively from image_prompt, word for word, without a reference image, in the vertical 3:4 format given by aspect_ratio (not 2:3), then pass that original file to save_player_photo.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    securitySchemes: sec,
    _meta: { securitySchemes: sec },
  },
  {
    name: "save_player_photo",
    title: "Invia foto",
    description:
      "Use this right after generating the image, to hand the original full-resolution image file to Football Conductor. Never send an edited, resized, converted or older image. Do not generate a second image if it fails: report the error.",
    inputSchema: {
      type: "object",
      properties: {
        player_id: { type: "integer" },
        appearance_fingerprint: { type: "string" },
        photo: {
          type: "object",
          description: "The generated image file.",
          properties: {
            download_url: { type: "string" },
            file_id: { type: "string" },
            mime_type: { type: "string" },
            file_name: { type: "string" },
          },
          required: ["download_url", "file_id"],
        },
      },
      required: ["player_id", "appearance_fingerprint", "photo"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    securitySchemes: sec,
    _meta: { securitySchemes: sec, "openai/fileParams": ["photo"] },
  },
];

export class PortraitTest extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.owners = hashes(env.OWNER_KEY_HASHES);
    this.pair = hashes(env.PAIR_CODE_HASH)[0];
  }
  async log(event, extra = {}) {
    const l = (await this.ctx.storage.get("log")) || [];
    l.push({ at: new Date().toISOString(), event, ...extra });
    await this.ctx.storage.put("log", l.slice(-60));
  }
  async verify(url, secret, sid) {
    const challenge = rnd(),
      id = "msg_verification_" + rnd().slice(0, 24),
      body = JSON.stringify({ type: "verification", challenge }),
      ts = String(Math.floor(Date.now() / 1000));
    try {
      const r = await fetch(url, {
          method: "POST",
          redirect: "manual",
          signal: AbortSignal.timeout(5000),
          headers: {
            "content-type": "application/json",
            "webhook-id": id,
            "webhook-timestamp": ts,
            "webhook-signature": await sign(secret, id, ts, body),
            "x-mcp-subscription-id": sid,
          },
          body,
        }),
        t = await r.text();
      let e;
      try {
        e = JSON.parse(t).challenge;
      } catch {}
      return { ok: r.status >= 200 && r.status < 300 && e === challenge, status: r.status };
    } catch {
      return { ok: false, status: 0 };
    }
  }
  async deliver(data) {
    const s = this.ctx.storage,
      b = await s.get("sub");
    if (!b || Date.parse(b.until) <= Date.now()) return { listening: false, delivered: false };
    const id = "msg_" + rnd().slice(0, 32),
      body = JSON.stringify({
        eventId: "evt_" + rnd().slice(0, 24),
        name: EV,
        timestamp: new Date().toISOString(),
        data,
        cursor: null,
      });
    let status = 0;
    for (let i = 0; i < 3; i++) {
      if (i) await new Promise((r) => setTimeout(r, 1000 * i));
      const ts = String(Math.floor(Date.now() / 1000));
      try {
        const r = await fetch(b.url, {
          method: "POST",
          redirect: "manual",
          signal: AbortSignal.timeout(5000),
          headers: {
            "content-type": "application/json",
            "webhook-id": id,
            "webhook-timestamp": ts,
            "webhook-signature": await sign(b.secret, id, ts, body),
            "x-mcp-subscription-id": b.id,
          },
          body,
        });
        status = r.status;
        await r.body?.cancel();
      } catch {
        status = 0;
      }
      if ((status >= 200 && status < 300) || status === 413 || status === 410) break;
    }
    const delivered = status >= 200 && status < 300;
    await this.log("event_sent", { delivered, status, player_id: data.player_id });
    return { listening: true, delivered, status };
  }
  async fetch(req) {
    const u = new URL(req.url),
      o = u.origin,
      p = u.pathname,
      s = this.ctx.storage,
      m = req.method;
    // Without both secrets nobody could be told apart, so nothing is answered.
    if (!this.owners.length || !this.pair) return json({ error: "not_configured" }, 503);
    const n = (await s.get("round")) || 2,
      PK = "photo" + n,
      BK = n === 2 ? "b" : "r" + n + "_",
      JOB = (await s.get("job" + n)) || null;
    if (Number(req.headers.get("content-length") || 0) > 65536) return json({ error: "too_large" }, 413);
    if (
      m === "GET" &&
      (p === "/.well-known/oauth-protected-resource" || p === "/.well-known/oauth-protected-resource/mcp")
    )
      return json({
        resource: o + "/mcp",
        authorization_servers: [o],
        scopes_supported: ["portrait"],
        bearer_methods_supported: ["header"],
      });
    if (
      m === "GET" &&
      (p === "/.well-known/oauth-authorization-server" || p === "/.well-known/oauth-authorization-server/mcp")
    )
      return json({
        issuer: o,
        authorization_endpoint: o + "/authorize",
        token_endpoint: o + "/token",
        registration_endpoint: o + "/register",
        response_types_supported: ["code"],
        grant_types_supported: ["authorization_code", "refresh_token"],
        code_challenge_methods_supported: ["S256"],
        token_endpoint_auth_methods_supported: ["none"],
        scopes_supported: ["portrait"],
      });
    if (m === "POST" && p === "/register") {
      const b = await req.json().catch(() => null),
        r = b?.redirect_uris;
      if (!Array.isArray(r) || !r.length || !r.every(okRedirect))
        return json({ error: "invalid_redirect_uri" }, 400);
      return json(
        {
          client_id: CLIENT,
          client_id_issued_at: Math.floor(Date.now() / 1000),
          redirect_uris: r,
          token_endpoint_auth_method: "none",
          grant_types: ["authorization_code", "refresh_token"],
          response_types: ["code"],
          client_name: "ChatGPT",
        },
        201,
      );
    }
    if (p === "/authorize" && (m === "GET" || m === "POST")) {
      const f = m === "POST" ? new URLSearchParams(await req.text()) : u.searchParams,
        g = (k) => f.get(k) || "";
      if (
        g("client_id") !== CLIENT ||
        !okRedirect(g("redirect_uri")) ||
        g("response_type") !== "code" ||
        g("code_challenge_method") !== "S256" ||
        !/^[\w-]{43}$/.test(g("code_challenge")) ||
        (g("resource") && g("resource") !== o + "/mcp")
      )
        return json({ error: "invalid_request" }, 400);
      let note = "";
      if (m === "POST") {
        if (req.headers.get("origin") && req.headers.get("origin") !== o)
          return json({ error: "invalid_origin" }, 403);
        if ((await s.get("paired")) === this.pair) note = "Codice già usato.";
        else if ((await hash(g("pair").trim())) === this.pair) {
          const code = rnd();
          await s.put("code", {
            h: await hash(code),
            r: g("redirect_uri"),
            c: g("code_challenge"),
            e: Date.now() + 300000,
          });
          await this.log("access_confirmed");
          const to = new URL(g("redirect_uri"));
          to.searchParams.set("code", code);
          if (g("state")) to.searchParams.set("state", g("state"));
          to.searchParams.set("iss", o);
          return new Response(null, { status: 302, headers: { ...H, location: to.href } });
        } else note = "Codice non corretto.";
      }
      const hid = [
        "client_id",
        "redirect_uri",
        "response_type",
        "code_challenge",
        "code_challenge_method",
        "state",
        "scope",
        "resource",
      ]
        .map((k) => `<input type="hidden" name="${k}" value="${esc(g(k))}">`)
        .join("");
      return new Response(
        `<!doctype html><html lang="it"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Football Conductor - prova foto</title><style>body{font:16px system-ui;max-width:26rem;margin:12vh auto;padding:0 1rem;background:#111827;color:#f3f4f6}input,button{font:inherit;width:100%;box-sizing:border-box;padding:.7rem;margin:.5rem 0;border-radius:.5rem;border:1px solid #6b7280}button{background:#fff;color:#111;font-weight:600}</style><h1>Prova foto</h1><p>Inserisci il codice di accesso per collegare il tuo ChatGPT. Può solo leggere il testo di un giocatore e consegnare una foto.</p><form method="post" action="/authorize">${hid}<label>Codice<input name="pair" autocomplete="off" required autofocus></label><button>Collega</button></form><p role="alert">${note}</p></html>`,
        {
          status: note ? 403 : 200,
          headers: {
            ...H,
            "content-type": "text/html; charset=utf-8",
            "referrer-policy": "same-origin",
            "content-security-policy":
              "default-src 'none'; style-src 'unsafe-inline'; form-action 'self' https://chatgpt.com; frame-ancestors 'none'; base-uri 'none'",
          },
        },
      );
    }
    if (m === "POST" && p === "/token") {
      const f = new URLSearchParams(await req.text()),
        g = (k) => f.get(k) || "",
        bad = () => json({ error: "invalid_grant" }, 400);
      if (g("client_id") !== CLIENT) return json({ error: "invalid_client" }, 401);
      if (g("grant_type") === "authorization_code") {
        const c = await s.get("code");
        if (!c || c.h !== (await hash(g("code")))) return bad();
        await s.delete("code");
        const d = await crypto.subtle.digest("SHA-256", enc.encode(g("code_verifier"))),
          b = btoa(String.fromCharCode(...new Uint8Array(d)))
            .replace(/\+/g, "-")
            .replace(/\//g, "_")
            .replace(/=+$/, "");
        if (c.e < Date.now() || c.r !== g("redirect_uri") || b !== c.c) return bad();
        await s.put("paired", this.pair);
        await s.delete("sub");
      } else if (g("grant_type") === "refresh_token") {
        const t = await s.get("token");
        if (!t || t.r !== (await hash(g("refresh_token")))) return bad();
      } else return json({ error: "unsupported_grant_type" }, 400);
      const a = rnd(),
        r = rnd();
      await s.put("token", { a: await hash(a), r: await hash(r), e: Date.now() + 28800000 });
      await this.log("token_issued");
      return json({
        access_token: a,
        token_type: "Bearer",
        expires_in: 28800,
        refresh_token: r,
        scope: "portrait",
      });
    }
    const bearer = (req.headers.get("authorization") || "").replace(/^Bearer /i, ""),
      bh = await hash(bearer);
    if (m === "POST" && p === "/owner/next") {
      if (!this.owners.includes(bh)) return json({ error: "unauthorized" }, 401);
      if (!(await s.get(PK))) return json({ round: n, already_ready: true });
      await s.put("round", n + 1);
      await this.log("player_reopened", { round: n + 1 });
      return json({ round: n + 1 });
    }
    if (m === "POST" && p === "/owner/request") {
      if (!this.owners.includes(bh)) return json({ error: "unauthorized" }, 401);
      const j = await req.json().catch(() => null);
      if (!okJob(j)) return json({ error: "invalid_player" }, 400);
      const last = (await s.get("asked")) || null,
        done = !!(await s.get(PK));
      if (last && !done && Date.now() - last.at < WAIT)
        return json({ error: "photo_in_progress", player_id: JOB.player_id }, 409);
      const k = done ? n + 1 : n,
        at = Date.now();
      await s.put({
        round: k,
        asked: { at, round: k },
        ["job" + k]: {
          player_id: j.player_id,
          appearance_fingerprint: j.appearance_fingerprint,
          image_prompt: j.image_prompt,
          aspect_ratio: ASPECT_RATIO,
        },
      });
      const d = await this.deliver({
        player_id: j.player_id,
        request: k,
        instructions: EVENTS[0].description,
      });
      if (!d.delivered) {
        await s.delete("asked");
        if (done) {
          await s.put("round", n);
          await s.delete("job" + k);
        }
      }
      return json({ player_id: j.player_id, request: k, ...d }, d.delivered ? 202 : 200);
    }
    if (m === "POST" && p === "/owner/discard") {
      if (!this.owners.includes(bh)) return json({ error: "unauthorized" }, 401);
      const j = await req.json().catch(() => null);
      // Removes the pixels but keeps the record, so the finished request is never offered again.
      for (let i = 2; i <= n; i++) {
        const ph = await s.get("photo" + i);
        if (!ph || ph.discarded || ph.sha256 !== j?.sha256) continue;
        await s.put("photo" + i, { ...ph, discarded: true });
        for (let k = 0; k < ph.parts; k++) await s.delete((i === 2 ? "b" : "r" + i + "_") + k);
        await this.log("photo_discarded", { player_id: ph.player_id });
        return json({ discarded: true, player_id: ph.player_id });
      }
      return json({ error: "no_photo" }, 404);
    }
    if (m === "GET" && (p === "/owner/status" || p === "/owner/photo")) {
      if (!this.owners.includes(bh)) return json({ error: "unauthorized" }, 401);
      const meta = (await s.get(PK)) || null,
        all = new Map();
      // The latest photo of each player; a later request for the same player means the photo was discarded.
      for (let i = 2; i <= n; i++) {
        const job = await s.get("job" + i),
          ph = await s.get("photo" + i);
        if (job) all.delete(job.player_id);
        if (ph) {
          all.delete(ph.player_id);
          if (!ph.discarded) all.set(ph.player_id, { i, ph });
        }
      }
      if (p === "/owner/status") {
        const b = await s.get("sub"),
          q = await s.get("asked");
        return json({
          request: n,
          player_id: JOB?.player_id ?? null,
          waiting: !!q && !meta && Date.now() - q.at < WAIT,
          listening: !!b && Date.parse(b.until) > Date.now(),
          listening_until: b?.until || null,
          photo: meta?.discarded ? null : meta,
          photos: [...all.values()].map((x) => x.ph),
          log: (await s.get("log")) || [],
          paired: (await s.get("paired")) === this.pair,
        });
      }
      const sha = u.searchParams.get("sha256"),
        one = sha
          ? [...all.values()].find((x) => x.ph.sha256 === sha)
          : meta && !meta.discarded && { i: n, ph: meta };
      if (!one) return json({ error: "no_photo" }, 404);
      const parts = [];
      for (let i = 0; i < one.ph.parts; i++)
        parts.push(await s.get((one.i === 2 ? "b" : "r" + one.i + "_") + i));
      return new Response(new Blob(parts), { headers: { ...H, "content-type": one.ph.type } });
    }
    if (p !== "/mcp") return json({ error: "not_found" }, 404);
    const t = await s.get("token");
    if (!bearer || !t || t.a !== bh || t.e < Date.now())
      return json({ error: "unauthorized" }, 401, {
        "www-authenticate": `Bearer resource_metadata="${o}/.well-known/oauth-protected-resource/mcp", scope="portrait"`,
      });
    if (m !== "POST") return json({ error: "method_not_allowed" }, 405, { allow: "POST" });
    const q = await req.json().catch(() => null);
    if (!q || Array.isArray(q) || q.jsonrpc !== "2.0")
      return json({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid request" } }, 400);
    if (q.id === undefined) return new Response(null, { status: 202, headers: H });
    const NEW = "2026-07-28",
      OLD = ["2025-03-26", "2025-06-18", "2025-11-25"],
      hv = req.headers.get("mcp-protocol-version"),
      bv = q.params?._meta?.["io.modelcontextprotocol/protocolVersion"],
      want = bv || hv,
      modern = q.method !== "initialize" && (bv === NEW || hv === NEW);
    if (bv && hv && bv !== hv)
      return json({ jsonrpc: "2.0", id: q.id, error: { code: -32020, message: "Header mismatch" } }, 400);
    if (q.method !== "initialize" && want && want !== NEW && !OLD.includes(want)) {
      await this.log("version_refused", { version: String(want).slice(0, 20) });
      return json(
        {
          jsonrpc: "2.0",
          id: q.id,
          error: {
            code: -32022,
            message: "Unsupported protocol version",
            data: { supported: [NEW, ...OLD], requested: String(want).slice(0, 20) },
          },
        },
        400,
      );
    }
    const res = (r) =>
      json({
        jsonrpc: "2.0",
        id: q.id,
        result: modern
          ? {
              resultType: "complete",
              ...(/^(tools|events)\/list$/.test(q.method) ? { ttlMs: 0, cacheScope: "private" } : {}),
              ...r,
            }
          : r,
      });
    if (q.method === "initialize") {
      const v = q.params?.protocolVersion;
      await this.log("initialized", {
        version: String(v).slice(0, 20),
        client: String(q.params?.clientInfo?.name).slice(0, 40),
      });
      return res({
        protocolVersion: ["2025-03-26", "2025-06-18", "2025-11-25"].includes(v) ? v : "2025-06-18",
        capabilities: { tools: {}, events: {}, extensions: { [EXT]: {} } },
        serverInfo: INFO,
        instructions:
          "Photo test. When player_photo.requested fires, or when asked, get the player, generate exactly one image natively from the given text, send the original file.",
      });
    }
    if (q.method === "server/discover") {
      await this.log("discover", { version: String(want).slice(0, 20) });
      return json({
        jsonrpc: "2.0",
        id: q.id,
        result: {
          resultType: "complete",
          ttlMs: 0,
          cacheScope: "private",
          supportedVersions: [NEW, ...OLD],
          capabilities: { tools: {}, events: {}, extensions: { [EXT]: {} } },
          instructions:
            "Photo test. When player_photo.requested fires, or when asked, get the player, generate exactly one image natively from the given text, send the original file.",
          _meta: { "io.modelcontextprotocol/serverInfo": INFO },
        },
      });
    }
    if (q.method === "ping") return res({});
    const fail = (code, message, data) =>
      json({ jsonrpc: "2.0", id: q.id, error: { code, message, ...(data ? { data } : {}) } });
    if (q.method === "events/list") {
      await this.log("events_listed", { modern });
      return res({ resultType: "complete", events: EVENTS });
    }
    if (q.method === "events/subscribe" || q.method === "events/unsubscribe") {
      const e = q.params || {},
        d = e.delivery || {},
        on = q.method === "events/subscribe";
      const refuse = async (code, message, data) => {
        await this.log("subscribe_refused", { message, host: host(d.url) });
        return fail(code, message, data);
      };
      if (e.name !== EV) return refuse(-32023, "NotFound", { kind: "event" });
      if (e.arguments && Object.keys(e.arguments).length)
        return refuse(-32602, "InvalidParams: no arguments are accepted");
      const old = await s.get("sub");
      if (!on) {
        if (!old || old.url !== d.url) return fail(-32023, "NotFound", { kind: "subscription" });
        await s.delete("sub");
        await this.log("unsubscribed");
        return res({ resultType: "complete" });
      }
      if (d.mode && d.mode !== "webhook")
        return refuse(-32026, "Unsupported", { feature: "deliveryMode", value: String(d.mode).slice(0, 20) });
      if (!okHook(d.url)) return refuse(-32602, "InvalidParams: delivery.url is not allowed");
      if (!secretBytes(d.secret)) return refuse(-32602, "InvalidParams: delivery.secret");
      if (!old || old.url !== d.url) {
        const v = await this.verify(
          d.url,
          d.secret,
          subId(await hash(JSON.stringify([CLIENT, d.url, EV, {}]))),
        );
        if (!v.ok)
          return refuse(-32015, "Callback verification failed", {
            reason: v.status ? "challenge_failed" : "timeout",
            status: v.status,
          });
      }
      const ttl = Math.min(86400000, Math.max(300000, Number.isFinite(e.ttlMs) ? e.ttlMs : 86400000)),
        until = new Date(Date.now() + ttl).toISOString(),
        id = subId(await hash(JSON.stringify([CLIENT, d.url, EV, {}])));
      await s.put("sub", { id, url: d.url, secret: d.secret, until });
      await this.log(old?.id === id ? "subscription_refreshed" : "subscribed", { host: host(d.url), until });
      return res({ resultType: "complete", id, refreshBefore: until, cursor: null, truncated: false });
    }
    if (q.method === "tools/list") {
      await this.log("tools_listed", { modern });
      return res({ tools: TOOLS });
    }
    if (q.method !== "tools/call") {
      await this.log("unknown_method", { method: String(q.method).slice(0, 40) });
      return json(
        { jsonrpc: "2.0", id: q.id, error: { code: -32601, message: "Method not found" } },
        modern ? 404 : 200,
      );
    }
    const out = (d, isError = false) =>
      res({
        content: [{ type: "text", text: JSON.stringify(d) }],
        structuredContent: d,
        ...(isError ? { isError: true } : {}),
      });
    if (q.params?.name === "get_next_player") {
      const done = !JOB || !!(await s.get(PK));
      await this.log("player_read", { done });
      return out(
        done
          ? { state: "complete", message: "The test photo was already received. Do not generate another." }
          : { state: "ready", ...JOB },
      );
    }
    if (q.params?.name !== "save_player_photo")
      return json({ jsonrpc: "2.0", id: q.id, error: { code: -32602, message: "Unknown tool" } });
    const a = q.params.arguments || {},
      no = async (error, x = {}) => {
        await this.log("photo_refused", { error, ...x });
        return out({ state: "refused", error }, true);
      };
    if (!JOB || a.player_id !== JOB.player_id || a.appearance_fingerprint !== JOB.appearance_fingerprint)
      return no("wrong_player");
    if (await s.get(PK)) return out({ state: "received", player_id: JOB.player_id, already: true });
    const url = a.photo?.download_url;
    if (!okFile(url)) {
      let host = null;
      try {
        host = new URL(url).hostname;
      } catch {}
      return no("file_source_not_allowed", { host, type: typeof a.photo });
    }
    let b;
    try {
      const r = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(30000) });
      if (!r.ok) return no("download_failed", { status: r.status });
      if (Number(r.headers.get("content-length") || 0) > MAX) return no("too_large");
      const c = [];
      let n = 0;
      for await (const x of r.body) {
        n += x.length;
        if (n > MAX) return no("too_large");
        c.push(x);
      }
      b = new Uint8Array(n);
      let i = 0;
      for (const x of c) {
        b.set(x, i);
        i += x.length;
      }
    } catch (e) {
      return no("download_failed", { reason: String(e?.name || "error") });
    }
    const type = kind(b);
    if (!type) return no("not_an_image");
    if (await s.get(PK)) return out({ state: "received", player_id: JOB.player_id, already: true });
    const v = new DataView(b.buffer),
      meta = {
        type,
        bytes: b.length,
        sha256: await hash(b),
        parts: Math.ceil(b.length / PART),
        player_id: JOB.player_id,
        appearance_fingerprint: JOB.appearance_fingerprint,
        received_at: new Date().toISOString(),
        ...(type === "image/png" && b.length > 26
          ? { width: v.getUint32(16), height: v.getUint32(20), alpha: b[25] === 6 || b[25] === 4 }
          : {}),
      };
    for (let i = 0; i < meta.parts; i++) await s.put(BK + i, b.slice(i * PART, (i + 1) * PART));
    meta.format_ok = meta.width * 4 === meta.height * 3;
    await s.put(PK, meta);
    await this.log("photo_received", { bytes: b.length });
    return out({
      state: "received",
      player_id: JOB.player_id,
      width: meta.width,
      height: meta.height,
      sha256: meta.sha256,
    });
  }
}
export default { fetch: (req, env) => env.TEST.get(env.TEST.idFromName("one")).fetch(req) };
