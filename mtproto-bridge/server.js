import express from "express";
import crypto from "node:crypto";
import { TelegramClient, Api } from "telegram";
import { StringSession } from "telegram/sessions/index.js";

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "64kb" }));
const { TELEGRAM_API_ID, TELEGRAM_API_HASH, TELEGRAM_BRIDGE_TOKEN, TELEGRAM_SESSION_KEY } = process.env;
const apiId = Number(TELEGRAM_API_ID);
const sessionStoreUrl = "https://telegram-hub.huynhthuongg2505-f9b.workers.dev/v1/mtproto/session-store";
if (!apiId || !TELEGRAM_API_HASH || !TELEGRAM_BRIDGE_TOKEN || !TELEGRAM_SESSION_KEY || !sessionStoreUrl) {
  throw new Error("Missing Telegram API credentials, bridge token, session encryption key or SESSION_STORE_URL");
}
const key = crypto.createHash("sha256").update(TELEGRAM_SESSION_KEY).digest();
let client;
let phone = "";
let phoneCodeHash = "";
let authorized = false;

function seal(value) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64");
}
function unseal(value) {
  const data = Buffer.from(value, "base64");
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, data.subarray(0, 12));
  decipher.setAuthTag(data.subarray(12, 28));
  return JSON.parse(Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString("utf8"));
}
async function sessionStore(method, value) {
  const response = await fetch(sessionStoreUrl, {
    method,
    headers: { "x-bridge-token": TELEGRAM_BRIDGE_TOKEN, "content-type": "application/json" },
    ...(method === "PUT" ? { body: JSON.stringify({ value }) } : {}),
    signal: AbortSignal.timeout(15000),
    cache: "no-store"
  });
  if (!response.ok) { const detail = (await response.text()).slice(0, 240); console.error("Session store upstream rejected request", { status: response.status, host: new URL(sessionStoreUrl).host, detail }); throw new Error("Persistent Telegram session store failed (" + response.status + "): " + detail); }
  return method === "GET" ? response.json() : null;
}
async function persist() {
  await sessionStore("PUT", seal({ session: client?.session?.save() || "", phone, phoneCodeHash }));
}
async function createClient(session = "") {
  const c = new TelegramClient(new StringSession(session), apiId, TELEGRAM_API_HASH, { connectionRetries: 5, useWSS: false });
  await c.connect();
  return c;
}
async function ensureClient() {
  if (client) return client;
  const stored = await sessionStore("GET");
  if (stored?.value) {
    const saved = unseal(stored.value);
    phone = saved.phone || "";
    phoneCodeHash = saved.phoneCodeHash || "";
    client = await createClient(saved.session || "");
    authorized = await client.checkAuthorization();
  } else {
    client = await createClient("");
    authorized = false;
  }
  return client;
}
function requireBridge(req, res, next) {
  const supplied = Buffer.from(String(req.header("x-bridge-token") || ""));
  const expected = Buffer.from(TELEGRAM_BRIDGE_TOKEN);
  if (supplied.length !== expected.length || !crypto.timingSafeEqual(supplied, expected)) return res.status(401).json({ detail: "Unauthorized bridge caller" });
  next();
}
app.get("/health", (_req, res) => res.json({ status: "ok", service: "telegram-mtproto-bridge" }));
app.use("/v1/mtproto", requireBridge);

app.get("/v1/mtproto/status", async (_req, res) => {
  try {
    await ensureClient();
    const me = authorized ? await client.getMe() : null;
    const dialogs = authorized ? await client.getDialogs({ limit: 30 }) : [];
    res.json({ authorized, phone: me?.phone || phone || null, chats: dialogs.map(d => ({ id: String(d.id), title: d.title || d.name || "Telegram chat", type: d.isChannel ? "channel" : d.isGroup ? "group" : "private" })) });
  } catch (e) { res.status(502).json({ detail: e.message }); }
});
let qrExpiresAt = 0;
let qrUrl = "";
let qrAuthPromise = null;
let qrPasswordRequired = false;
let qrPasswordResolver = null;
let qrAuthError = "";
let qrFirstTokenResolve = null;

function beginQrAuthorization() {
  qrAuthError = "";
  qrUrl = "";
  qrPasswordRequired = false;
  qrAuthPromise = client.signInUserWithQrCode(
    { apiId, apiHash: TELEGRAM_API_HASH },
    {
      qrCode: async ({ token, expires }) => {
        qrExpiresAt = Number(expires || 0) * 1000;
        qrUrl = "tg://login?token=" + Buffer.from(token).toString("base64url");
        if (qrFirstTokenResolve) {
          qrFirstTokenResolve(true);
          qrFirstTokenResolve = null;
        }
      },
      password: async () => await new Promise((resolve, reject) => {
        qrPasswordRequired = true;
        const timer = setTimeout(() => {
          qrPasswordResolver = null;
          qrPasswordRequired = false;
          reject(new Error("QR_LOGIN_PASSWORD_TIMEOUT"));
        }, 180000);
        qrPasswordResolver = (password) => {
          clearTimeout(timer);
          qrPasswordRequired = false;
          resolve(password);
        };
      }),
      onError: async (error) => {
        qrAuthError = error?.message || "Telegram QR authorization failed.";
        return false;
      },
    }
  ).then(async (user) => {
    authorized = true;
    phone = user?.phone || phone;
    qrAuthError = "";
    qrUrl = "";
    qrPasswordRequired = false;
    await persist();
  }).catch((error) => {
    qrAuthError = error?.message || "Telegram QR authorization failed.";
    authorized = false;
  }).finally(() => {
    qrAuthPromise = null;
    qrFirstTokenResolve = null;
    qrPasswordResolver = null;
    qrPasswordRequired = false;
  });
}

app.post("/v1/mtproto/auth/qr/start", async (_req, res) => {
  try {
    await ensureClient();
    if (authorized || await client.checkAuthorization()) {
      authorized = true;
      await persist();
      return res.json({ ok: true, authorized: true });
    }
    if (!qrAuthPromise) {
      const firstToken = new Promise((resolve) => { qrFirstTokenResolve = resolve; });
      beginQrAuthorization();
      const ready = await Promise.race([
        firstToken,
        new Promise((resolve) => setTimeout(() => resolve(false), 12000)),
      ]);
      if (!ready) return res.status(502).json({ detail: qrAuthError || "Không lấy được liên kết đăng nhập từ Telegram. Hãy thử lại hoặc dùng OTP." });
    }
    if (!qrUrl) return res.status(202).json({ ok: true, pending: true });
    res.json({ ok: true, authorized: false, url: qrUrl, expiresAt: qrExpiresAt });
  } catch (e) { res.status(400).json({ detail: e.message }); }
});

app.get("/v1/mtproto/auth/qr/status", async (_req, res) => {
  try {
    await ensureClient();
    if (authorized || await client.checkAuthorization()) {
      authorized = true;
      if (!qrAuthPromise) await persist();
      return res.json({ ok: true, authorized: true });
    }
    if (qrPasswordRequired) return res.json({ ok: true, authorized: false, passwordRequired: true });
    if (qrAuthError) return res.json({ ok: true, authorized: false, error: qrAuthError });
    if (qrUrl) return res.json({ ok: true, authorized: false, url: qrUrl, expiresAt: qrExpiresAt });
    if (qrAuthPromise) return res.json({ ok: true, authorized: false, pending: true });
    return res.json({ ok: true, authorized: false, expired: true });
  } catch (e) { res.status(400).json({ detail: e.message }); }
});

app.post("/v1/mtproto/auth/start", async (req, res) => {
  try {
    phone = String(req.body.phone || "").trim();
    if (!/^\+[1-9]\d{7,14}$/.test(phone)) return res.status(400).json({ detail: "Nhập số điện thoại quốc tế có mã quốc gia." });
    if (client) await client.disconnect();
    client = await createClient("");
    const sent = await client.sendCode({ apiId, apiHash: TELEGRAM_API_HASH }, phone);
    phoneCodeHash = sent.phoneCodeHash;
    authorized = false;
    await persist();
    res.json({ ok: true, deliveryType: sent.isCodeViaApp ? "app" : "telegram-selected", message: "Telegram đã gửi mã xác minh đến phương thức do Telegram lựa chọn." });
  } catch (e) { res.status(400).json({ detail: e.message }); }
});
app.post("/v1/mtproto/auth/verify", async (req, res) => {
  try {
    await ensureClient();
    if (!client || !phoneCodeHash) return res.status(409).json({ detail: "Hãy yêu cầu mã xác minh trước." });
    await client.invoke(new Api.auth.SignIn({ phoneNumber: phone, phoneCodeHash, phoneCode: String(req.body.code || "").trim() }));
    authorized = true;
    await persist();
    res.json({ ok: true, authorized: true });
  } catch (e) {
    if (e?.errorMessage === "SESSION_PASSWORD_NEEDED" || e?.message === "SESSION_PASSWORD_NEEDED") { await persist(); return res.json({ ok: true, passwordRequired: true }); }
    res.status(400).json({ detail: e.message });
  }
});
app.post("/v1/mtproto/auth/password", async (req, res) => {
  try {
    await ensureClient();
    const password = String(req.body.password || "");
    if (!password) return res.status(400).json({ detail: "Nhập mật khẩu xác minh 2 bước." });
    if (qrPasswordResolver) {
      const resolvePassword = qrPasswordResolver;
      qrPasswordResolver = null;
      resolvePassword(password);
      return res.json({ ok: true, pending: true });
    }
    if (!client) return res.status(409).json({ detail: "Phiên đăng nhập chưa được khởi tạo." });
    await client.signInWithPassword({ apiId, apiHash: TELEGRAM_API_HASH }, { password: async () => password, onError: () => true });
    authorized = true;
    await persist();
    res.json({ ok: true, authorized: true });
  } catch (e) { res.status(400).json({ detail: e.message }); }
});
app.post("/v1/mtproto/auth/logout", async (_req, res) => {
  try {
    if (client && authorized) await client.logOut();
    client = await createClient("");
    authorized = false; phone = ""; phoneCodeHash = "";
    await sessionStore("DELETE");
    res.json({ ok: true });
  } catch (e) { res.status(502).json({ detail: e.message }); }
});
app.post("/v1/mtproto/chats", async (req, res) => {
  try {
    await ensureClient();
    if (!authorized) return res.status(401).json({ detail: "Telegram account is not authorized." });
    const title = String(req.body.title || "").trim();
    const about = String(req.body.about || "").trim();
    const kind = req.body.kind === "channel" ? "channel" : "group";
    if (!title || title.length > 128 || about.length > 255) return res.status(400).json({ detail: "Tên hoặc mô tả không hợp lệ." });
    const result = await client.invoke(new Api.channels.CreateChannel({ title, about, broadcast: kind === "channel", megagroup: kind === "group" }));
    const chat = result.chats?.[0];
    await persist();
    res.json({ ok: true, chat: { id: String(chat?.id || ""), title: chat?.title || title, type: kind } });
  } catch (e) { res.status(502).json({ detail: e.message }); }
});
app.get("/v1/mtproto/catalog", async (req, res) => {
  try {
    await ensureClient();
    if (!authorized) return res.status(401).json({ detail: "Telegram account is not authorized." });
    const defaults = [{"name":"HC.Clip Messages","id":"-1001075710773311"},{"name":"HC.Clip Chat","id":"-1006015662083"},{"name":"HC Clip","id":"-1005614146810"},{"name":"HC.Clip","id":"-1005710773311"},{"name":"Video","id":"-1006061968652"},{"name":"51吃瓜官方2群-51短剧交流群","id":"-1003355917427"},{"name":"51吃瓜官方活动群","id":"-1003299386824"},{"name":"51吃瓜每日大赛交流群","id":"-1002801360893"},{"name":"问题反馈群","id":"-1004484122760"},{"name":"51吃瓜官方频道","id":"-1003739145235"},{"name":"JAV Movie","id":"-1003194524250"}];
    const selectedId = String(req.query.source_id || "");
    const offsetId = Math.max(0, Number(req.query.offset_id || 0));
    const limit = Math.min(100, Math.max(1, Number(req.query.limit || 100)));
    const selected = selectedId ? defaults.filter(x => x.id === selectedId) : defaults;
    if (selectedId && !selected.length) return res.status(404).json({ detail: "Unknown video source." });
    const dialogs = await client.getDialogs({ limit: 500 });
    const results = [];
    for (const source of selected) {
      const dialog = dialogs.find(d => String(d.id) === source.id);
      if (!dialog) { results.push({ source_id: source.id, source_name: source.name, accessible: false, items: [], has_more: false, next_offset_id: null }); continue; }
      try {
        const messages = await client.getMessages(dialog.entity, { limit, ...(offsetId ? { offsetId } : {}) });
        const items = messages.filter(m => { const doc=m.media?.document; return !!doc && (doc.attributes||[]).some(a=>a.className==="DocumentAttributeVideo"); }).map(m => {
          const doc=m.media.document, video=(doc.attributes||[]).find(a=>a.className==="DocumentAttributeVideo"), internalId=source.id.replace("-100","");
          return { id:source.id+":"+m.id, source_id:source.id, source_name:source.name, message_id:m.id, title:String(m.message||"").trim().slice(0,180)||"Video Telegram", date:m.date?new Date(m.date instanceof Date?m.date.getTime():Number(m.date)*1000).toISOString():null, duration_seconds:video?.duration||null, size_bytes:Number(doc.size||0), telegram_url:"https://t.me/c/"+internalId+"/"+m.id, playback:"telegram" };
        });
        const oldest=messages.length?messages[messages.length-1]:null;
        results.push({source_id:source.id,source_name:source.name,accessible:true,items,has_more:messages.length===limit,next_offset_id:oldest?.id||null,scanned_messages:messages.length});
      } catch(error) { results.push({source_id:source.id,source_name:source.name,accessible:true,items:[],has_more:offsetId>0,next_offset_id:offsetId>0?offsetId:null,scanned_messages:0,error:error.message}); }
    }
    res.set("Cache-Control","no-store");
    res.json({ok:true,sources:results,total:results.reduce((n,x)=>n+x.items.length,0),page_size:limit});
  } catch(e) { res.status(502).json({detail:e.message}); }
});

app.post("/v1/mtproto/messages", async (req, res) => {
  try {
    await ensureClient();
    if (!authorized) return res.status(401).json({ detail: "Telegram account is not authorized." });
    const peer = String(req.body.chat_id || "");
    const message = String(req.body.message || "");
    if (!peer || !message || message.length > 4096) return res.status(400).json({ detail: "Chat ID và nội dung hợp lệ là bắt buộc." });
    const sent = await client.sendMessage(peer, { message });
    res.json({ ok: true, message_id: sent.id });
  } catch (e) { res.status(502).json({ detail: e.message }); }
});
app.use((err, _req, res, _next) => res.status(400).json({ detail: err.message || "Invalid request" }));
const port = Number(process.env.PORT || 8788);
app.listen(port, "0.0.0.0", () => console.log("Telegram MTProto Bridge listening on " + port));
