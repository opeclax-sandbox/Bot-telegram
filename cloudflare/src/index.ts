import { TelegramClient } from "telegram";
import { StringSession } from "telegram/sessions";
import { Api } from "telegram";
export interface Env {
  HUB_DB: DurableObjectNamespace;
  MEDIA: R2Bucket;
  HUB_QUEUE: Queue<CampaignJob>;
  ASSETS: Fetcher;
  JWT_SECRET: string;
  BOT_ENCRYPTION_KEY: string;
  BOOTSTRAP_KEY: string;
  TELEGRAM_WEBHOOK_SECRET: string;
  APP_ORIGIN?: string;
  MTProto_API_ID?: string;
  MTProto_API_HASH?: string;
  MTPROTO_BRIDGE_URL?: string;
  MTPROTO_BRIDGE_TOKEN?: string;
}
type CampaignJob = { campaignId: number; botId: number; userId: number; telegramId: number; message: string; mediaId?: string };
const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
const b64=(bytes:Uint8Array)=>btoa(String.fromCharCode(...bytes)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const unb64=(s:string)=>Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/")),c=>c.charCodeAt(0));
const enc=new TextEncoder();
function constantTimeEqual(a:string,b:string){
 const x=enc.encode(a), y=enc.encode(b);
 if(x.length!==y.length)return false;
 let diff=0; for(let i=0;i<x.length;i++)diff|=x[i]^y[i];
 return diff===0;
}
async function hmac(secret:string,data:string){const k=await crypto.subtle.importKey("raw",enc.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);return b64(new Uint8Array(await crypto.subtle.sign("HMAC",k,enc.encode(data))))}
async function token(payload:Record<string,unknown>,secret:string){const head=b64(enc.encode(JSON.stringify({alg:"HS256",typ:"JWT"})));const body=b64(enc.encode(JSON.stringify(payload)));const input=head+"."+body;return input+"."+await hmac(secret,input)}
async function verifyJwt(value:string,secret:string){const p=value.split(".");if(p.length!==3||await hmac(secret,p[0]+"."+p[1])!==p[2])return null;try{const x=JSON.parse(new TextDecoder().decode(unb64(p[1])));return x.exp>Date.now()/1000?x:null}catch{return null}}
async function derive(password:string,salt:Uint8Array){const key=await crypto.subtle.importKey("raw",enc.encode(password),"PBKDF2",false,["deriveBits"]);return b64(new Uint8Array(await crypto.subtle.deriveBits({name:"PBKDF2",salt,iterations:100000,hash:"SHA-256"},key,256)))}
async function encrypt(value:string,secret:string){const raw=await crypto.subtle.digest("SHA-256",enc.encode(secret));const key=await crypto.subtle.importKey("raw",raw,"AES-GCM",false,["encrypt"]);const iv=crypto.getRandomValues(new Uint8Array(12));const ct=await crypto.subtle.encrypt({name:"AES-GCM",iv},key,enc.encode(value));return b64(iv)+"."+b64(new Uint8Array(ct))}
async function decrypt(value:string,secret:string){const [i,c]=value.split(".");const raw=await crypto.subtle.digest("SHA-256",enc.encode(secret));const key=await crypto.subtle.importKey("raw",raw,"AES-GCM",false,["decrypt"]);return new TextDecoder().decode(await crypto.subtle.decrypt({name:"AES-GCM",iv:unb64(i)},key,unb64(c)))}
async function api(env:Env,request:Request){const id=env.HUB_DB.idFromName("telegram-hub-primary");return env.HUB_DB.get(id).fetch(new Request("https://db.internal"+new URL(request.url).pathname+new URL(request.url).search,request))}
async function mtprotoBridge(request:Request,env:Env):Promise<Response>{
 const auth=request.headers.get("authorization")||"";
 const claims=auth.startsWith("Bearer ")?await verifyJwt(auth.slice(7),env.JWT_SECRET):null;
 if(!claims||!["admin","operator"].includes(String(claims.role)))return json({detail:"Unauthorized"},401);
 if(!env.MTPROTO_BRIDGE_URL||!env.MTPROTO_BRIDGE_TOKEN)return json({detail:"MTProto Bridge chưa được triển khai hoặc chưa cấu hình. Giao diện đã sẵn sàng nhưng cần dịch vụ MTProto Node.js và hai biến cấu hình Bridge."},503);
 let base:URL;try{base=new URL(env.MTPROTO_BRIDGE_URL)}catch{return json({detail:"MTProto Bridge URL không hợp lệ."},503)}
 if(base.protocol!=="https:")return json({detail:"MTProto Bridge bắt buộc dùng HTTPS."},503);
 const path=new URL(request.url).pathname.split("/v1/mtproto/")[1]||"";
 const method=request.method;
 let target="",payload:any={};
 if(method!=="GET"){try{payload=await request.json()}catch{return json({detail:"JSON không hợp lệ"},400)}}
 if(path==="status"&&method==="GET")target="status";
 else if(path==="auth/qr/start"&&method==="POST") {target="auth/qr/start";payload={}}
 else if(path==="auth/qr/status"&&method==="GET")target="auth/qr/status";
 else if(path==="auth/start"&&method==="POST") {target="auth/start";payload={phone:payload.phone}}
 else if(path==="auth/verify"&&method==="POST") {target="auth/verify";payload={phone:payload.phone,code:payload.code}}
 else if(path==="auth/password"&&method==="POST") {target="auth/password";payload={password:payload.password}}
 else if(path==="auth/logout"&&method==="POST") {target="auth/logout";payload={}}
 else if(path==="chats"&&method==="POST") {target="chats";payload={title:payload.title,about:payload.about,kind:payload.type==="channel"?"channel":"group"}}
 else if(path==="catalog"&&method==="GET")target="catalog";
 else if(path==="messages"&&method==="POST") {target="messages";payload}
 else return json({detail:"MTProto route not found"},404);
 try{
  const upstream=await fetch(new URL("/v1/mtproto/"+target,base),{method,headers:{"x-bridge-token":env.MTPROTO_BRIDGE_TOKEN,"content-type":"application/json"},...(method==="GET"?{}:{body:JSON.stringify(payload)}),cache:"no-store",signal:AbortSignal.timeout(30000)});
  const data=await upstream.text();
  return new Response(data,{status:upstream.status,headers:{"content-type":upstream.headers.get("content-type")||"application/json","cache-control":"no-store"}});
 }catch{return json({detail:"Không thể kết nối MTProto Bridge. Kiểm tra trạng thái dịch vụ Bridge."},502)}
}
export default {
 async fetch(request:Request,env:Env,ctx:ExecutionContext):Promise<Response>{
  const url=new URL(request.url);
  if(url.pathname === "/v1/mtproto/session-store") {
   const supplied=request.headers.get("x-bridge-token")||"";
   if(!env.MTPROTO_BRIDGE_TOKEN || !constantTimeEqual(supplied,env.MTPROTO_BRIDGE_TOKEN)) return json({detail:"Unauthorized"},401);
   return api(env,request);
  }
  if(url.pathname.startsWith("/v1/mtproto/"))return mtprotoBridge(request,env);
  if(url.pathname.startsWith("/telegram/")){const secret=request.headers.get("X-Telegram-Bot-Api-Secret-Token");if(secret!==env.TELEGRAM_WEBHOOK_SECRET)return json({error:"forbidden"},403);return api(env,request)}
  if(url.pathname.startsWith("/v1/")||url.pathname.startsWith("/external/v1/")||url.pathname.startsWith("/public/video/")||url.pathname==="/health"||url.pathname==="/setup/admin"||url.pathname==="/setup/admin/password")return api(env,request);
  if(env.APP_ORIGIN&&url.origin!==env.APP_ORIGIN&&url.pathname.startsWith("/"))return json({error:"origin_not_allowed"},403);
  return env.ASSETS?env.ASSETS.fetch(request):json({service:"Telegram Hub",status:"ok",domain:"hub.ocodejs.studio"});
 },
 async queue(batch:MessageBatch<CampaignJob>,env:Env):Promise<void>{
  for(const msg of batch.messages){try{const r=await env.HUB_DB.get(env.HUB_DB.idFromName("telegram-hub-primary")).fetch("https://db.internal/internal/delivery",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(msg.body)});if(!r.ok)throw new Error("delivery lookup failed");const d=await r.json() as any;if(d.botToken&&d.telegramId){let resp:Response;if(d.mediaId){const object=await env.MEDIA.get(d.mediaId);if(!object)throw new Error("media not found");const form=new FormData();form.set("chat_id",String(d.telegramId));if(d.message)form.set("caption",d.message);const blob=new Blob([await object.arrayBuffer()],{type:d.mimeType||"application/octet-stream"});form.set(d.mimeType?.startsWith("image/")?"photo":"document",blob,d.filename||"media");resp=await fetch("https://api.telegram.org/bot"+d.botToken+"/"+(d.mimeType?.startsWith("image/")?"sendPhoto":"sendDocument"),{method:"POST",body:form});}else{resp=await fetch("https://api.telegram.org/bot"+d.botToken+"/sendMessage",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({chat_id:d.telegramId,text:d.message})});}const result=await resp.json() as any;await env.HUB_DB.get(env.HUB_DB.idFromName("telegram-hub-primary")).fetch("https://db.internal/internal/delivery-result",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({campaignId:d.campaignId,userId:d.userId,ok:!!result.ok,error:result.description||null})});if(!result.ok&&result.error_code===429){msg.retry({delaySeconds:30});continue;}}msg.ack()}catch{msg.retry({delaySeconds:30})}}
 },
 async scheduled(_event:ScheduledController,env:Env):Promise<void>{await env.HUB_DB.get(env.HUB_DB.idFromName("telegram-hub-primary")).fetch("https://db.internal/internal/schedule",{method:"POST"})}
};
export class HubDatabase {
  state: DurableObjectState;
  env: Env;
  constructor(state: DurableObjectState, env: Env) {
    this.state = state;
    this.env = env;
    this.state.blockConcurrencyWhile(async () => {
      const sql = this.state.storage.sql;
      const statements = [
        "CREATE TABLE IF NOT EXISTS admins(id INTEGER PRIMARY KEY, username TEXT UNIQUE, password_hash TEXT, salt TEXT, role TEXT DEFAULT 'admin', enabled INTEGER DEFAULT 1, created_at TEXT DEFAULT CURRENT_TIMESTAMP)",
        "CREATE TABLE IF NOT EXISTS bots(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, token_enc TEXT, username TEXT, enabled INTEGER DEFAULT 1)",
        "CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY AUTOINCREMENT, bot_id INTEGER, telegram_id TEXT, username TEXT, first_name TEXT, status TEXT DEFAULT 'active', UNIQUE(bot_id, telegram_id))",
        "CREATE TABLE IF NOT EXISTS campaigns(id INTEGER PRIMARY KEY AUTOINCREMENT, bot_id INTEGER, title TEXT, message TEXT, media_id TEXT, status TEXT, scheduled_at TEXT, sent_count INTEGER DEFAULT 0, failed_count INTEGER DEFAULT 0)",
        "CREATE TABLE IF NOT EXISTS deliveries(campaign_id INTEGER, user_id INTEGER, status TEXT DEFAULT 'pending', error TEXT, PRIMARY KEY(campaign_id, user_id))",
        "CREATE TABLE IF NOT EXISTS telegram_chats(id INTEGER PRIMARY KEY AUTOINCREMENT, bot_id INTEGER NOT NULL, chat_id TEXT NOT NULL, title TEXT NOT NULL, username TEXT, chat_type TEXT NOT NULL, invite_link TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP, UNIQUE(bot_id,chat_id))",
        "CREATE TABLE IF NOT EXISTS ai_workflows(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, trigger_type TEXT NOT NULL, instruction TEXT NOT NULL, status TEXT DEFAULT 'draft', created_by TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP)",
        "CREATE TABLE IF NOT EXISTS ai_workflow_runs(id INTEGER PRIMARY KEY AUTOINCREMENT, workflow_id INTEGER NOT NULL, input_json TEXT, output_text TEXT, status TEXT NOT NULL, error TEXT, created_by TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP)",
        "CREATE TABLE IF NOT EXISTS mtproto_account(id INTEGER PRIMARY KEY CHECK(id=1), phone TEXT, session_enc TEXT, pending_phone TEXT, pending_hash_enc TEXT, updated_at TEXT DEFAULT CURRENT_TIMESTAMP)",
        "CREATE TABLE IF NOT EXISTS video_sources(source_id TEXT PRIMARY KEY, name TEXT NOT NULL, enabled INTEGER DEFAULT 1, created_at TEXT DEFAULT CURRENT_TIMESTAMP, rights_verified INTEGER DEFAULT 0, rights_note TEXT, rights_updated_at TEXT, rights_updated_by TEXT)",
        "CREATE TABLE IF NOT EXISTS video_catalog_items(source_id TEXT NOT NULL,message_id TEXT NOT NULL,source_name TEXT,title TEXT,date TEXT,duration_seconds INTEGER,size_bytes INTEGER,telegram_url TEXT,playback_url TEXT,rights_verified INTEGER DEFAULT 0,PRIMARY KEY(source_id,message_id))",
        "CREATE TABLE IF NOT EXISTS developer_api_keys(id TEXT PRIMARY KEY,name TEXT NOT NULL,key_hash TEXT NOT NULL,created_at TEXT DEFAULT CURRENT_TIMESTAMP,last_used_at TEXT,revoked INTEGER DEFAULT 0)",
        "CREATE TABLE IF NOT EXISTS video_source_cursors(source_id TEXT PRIMARY KEY,next_offset_id INTEGER,has_more INTEGER DEFAULT 0,scanned_messages INTEGER DEFAULT 0,accessible INTEGER DEFAULT 1,error TEXT,updated_at TEXT DEFAULT CURRENT_TIMESTAMP)",
        "CREATE TABLE IF NOT EXISTS video_archive_jobs(id TEXT PRIMARY KEY,source_id TEXT NOT NULL,message_id TEXT NOT NULL,filename TEXT NOT NULL,object_key TEXT NOT NULL,content_type TEXT NOT NULL,size_bytes INTEGER NOT NULL,status TEXT NOT NULL,progress INTEGER DEFAULT 0,error TEXT,created_by TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP,updated_at TEXT DEFAULT CURRENT_TIMESTAMP)",
        "CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY AUTOINCREMENT, action TEXT, detail TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP)"
      ];
      for (const statement of statements) sql.exec(statement);
      try { sql.exec("ALTER TABLE campaigns ADD COLUMN media_id TEXT"); } catch {}
      try { sql.exec("ALTER TABLE video_catalog_items ADD COLUMN playback_url TEXT"); } catch {}
      try { sql.exec("ALTER TABLE video_catalog_items ADD COLUMN rights_verified INTEGER DEFAULT 0"); } catch {}
      try { sql.exec("ALTER TABLE video_sources ADD COLUMN rights_verified INTEGER DEFAULT 0"); } catch {}
      try { sql.exec("ALTER TABLE video_sources ADD COLUMN rights_note TEXT"); } catch {}
      try { sql.exec("ALTER TABLE video_sources ADD COLUMN rights_updated_at TEXT"); } catch {}
      try { sql.exec("ALTER TABLE video_sources ADD COLUMN rights_updated_by TEXT"); } catch {}
      try { sql.exec("ALTER TABLE video_archive_jobs ADD COLUMN multipart_upload_id TEXT"); } catch {}
      try { sql.exec("ALTER TABLE video_archive_jobs ADD COLUMN parts_json TEXT DEFAULT '[]'"); } catch {}
      try { sql.exec("ALTER TABLE video_archive_jobs ADD COLUMN part_size INTEGER DEFAULT 10485760"); } catch {}
    });
  }
  rows(sql: string, ...args: any[]) {
    return this.state.storage.sql.exec(sql, ...args).toArray() as any[];
  }
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;
    try {
      if (path === "/health") return json({ status: "ok", storage: "durable-object-sqlite" });
      if (path === "/v1/mtproto/session-store") {
        if (request.method === "GET") {
          const row = this.rows("SELECT session_enc FROM mtproto_account WHERE id=1")[0];
          return row?.session_enc ? json({ value: row.session_enc }) : json({ value: null });
        }
        if (request.method === "PUT") {
          const body = await request.json() as any;
          if (typeof body.value !== "string" || body.value.length > 20000) return json({ detail: "Invalid session payload" }, 400);
          this.state.storage.sql.exec("INSERT INTO mtproto_account(id,session_enc,updated_at) VALUES(1,?,CURRENT_TIMESTAMP) ON CONFLICT(id) DO UPDATE SET session_enc=excluded.session_enc,updated_at=CURRENT_TIMESTAMP", body.value);
          return json({ ok: true });
        }
        if (request.method === "DELETE") {
          this.state.storage.sql.exec("DELETE FROM mtproto_account WHERE id=1");
          return json({ ok: true });
        }
        return json({ detail: "Method not allowed" }, 405);
      }

      if (path === "/setup/admin" && request.method === "POST") {
        if (!this.env.BOOTSTRAP_KEY || request.headers.get("x-bootstrap-key") !== this.env.BOOTSTRAP_KEY) return json({ detail: "Invalid bootstrap key" }, 403);
        if (this.rows("SELECT id FROM admins LIMIT 1").length) return json({ detail: "Admin bootstrap already completed" }, 409);
        const body = await request.json() as any;
        if (!/^[a-zA-Z0-9_.-]{3,80}$/.test(body.username || "") || (body.password || "").length < 8) return json({ detail: "Username invalid or password shorter than 8 characters" }, 400);
        const salt = crypto.getRandomValues(new Uint8Array(16));
        const passwordHash = await derive(body.password, salt);
        this.state.storage.sql.exec("INSERT INTO admins(username,password_hash,salt,role,enabled) VALUES(?,?,?,'admin',1)", body.username, passwordHash, b64(salt));
        this.rows("INSERT INTO audit(action,detail) VALUES('admin.provisioned',?)", body.username);
        return json({ ok: true, username: body.username, role: "admin" });
      }

      if (path === "/setup/admin/password" && request.method === "POST") {
        if (!this.env.BOOTSTRAP_KEY || request.headers.get("x-bootstrap-key") !== this.env.BOOTSTRAP_KEY) return json({ detail: "Invalid bootstrap key" }, 403);
        const body = await request.json() as any;
        const username = String(body.username || "");
        const password = String(body.password || "");
        if (!/^[a-zA-Z0-9_.-]{3,80}$/.test(username) || password.length < 8) return json({ detail: "Username invalid or password shorter than 8 characters" }, 400);
        const user = this.rows("SELECT id FROM admins WHERE username=?", username)[0];
        if (!user) return json({ detail: "Admin account not found" }, 404);
        const salt = crypto.getRandomValues(new Uint8Array(16));
        const passwordHash = await derive(password, salt);
        this.state.storage.sql.exec("UPDATE admins SET password_hash=?,salt=?,enabled=1 WHERE id=?", passwordHash, b64(salt), user.id);
        this.rows("INSERT INTO audit(action,detail) VALUES('admin.password_reset',?)", username);
        return json({ ok: true, username, message: "Admin password reset successfully" });
      }

      if (path === "/v1/auth/login" && request.method === "POST") {
        const body = await request.json() as any;
        const user = this.rows("SELECT * FROM admins WHERE username=? AND enabled=1", body.username)[0];
        if (!user || await derive(body.password || "", unb64(user.salt)) !== user.password_hash) return json({ detail: "Sai tài khoản hoặc mật khẩu" }, 401);
        const accessToken = await token({ sub: user.username, role: user.role, exp: Math.floor(Date.now() / 1000) + 86400 }, this.env.JWT_SECRET);
        return json({ access_token: accessToken, token_type: "bearer", role: user.role });
      }

      const publicVideoMatch = path.match(/^\/public\/video\/([0-9a-f-]{36})$/i);
      if (publicVideoMatch && (request.method === "GET" || request.method === "HEAD")) {
        const job = this.rows("SELECT j.object_key,j.content_type,j.filename,j.size_bytes,j.source_id,j.message_id FROM video_archive_jobs j JOIN video_sources s ON s.source_id=j.source_id JOIN video_catalog_items v ON v.source_id=j.source_id AND v.message_id=j.message_id WHERE j.id=? AND j.status='completed' AND s.enabled=1 AND s.rights_verified=1 AND v.rights_verified=1 AND v.playback_url IS NOT NULL", publicVideoMatch[1])[0];
        if (!job) return json({ detail: "Video không tồn tại hoặc quyền phát đã bị thu hồi." }, 404);
        const rangeHeader = request.headers.get("range");
        let object:any;
        let status = 200;
        const headers = new Headers({
          "content-type": job.content_type || "application/octet-stream",
          "content-disposition": 'inline; filename="' + String(job.filename).replace(/["\\\\\r\n]/g, "_") + '"',
          "accept-ranges": "bytes",
          "cache-control": "private, max-age=300",
          "x-content-type-options": "nosniff"
        });
        if (rangeHeader && /^bytes=\d*-\d*$/.test(rangeHeader)) {
          const [startText,endText] = rangeHeader.slice(6).split("-");
          const start = startText ? Number(startText) : Math.max(0, job.size_bytes - Number(endText));
          const end = startText ? Math.min(job.size_bytes - 1, endText ? Number(endText) : job.size_bytes - 1) : job.size_bytes - 1;
          if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end < start || start >= job.size_bytes) return new Response(null,{status:416,headers:{"content-range":"bytes */"+job.size_bytes}});
          const length = end - start + 1;
          object = await this.env.MEDIA.get(job.object_key,{range:{offset:start,length}});
          if (!object) return json({detail:"Archived object not found"},404);
          headers.set("content-range","bytes "+start+"-"+end+"/"+job.size_bytes);
          headers.set("content-length",String(length));
          status = 206;
        } else {
          object = await this.env.MEDIA.get(job.object_key);
          if (!object) return json({detail:"Archived object not found"},404);
          headers.set("content-length",String(job.size_bytes));
        }
        return new Response(request.method === "HEAD" ? null : object.body,{status,headers});
      }

      if (path.startsWith("/external/v1/")) {
        if (request.method !== "GET") return json({ detail: "Read-only external API" }, 405);
        const supplied = request.headers.get("x-api-key") || "";
        if (!supplied.startsWith("th_live_")) return json({ detail: "API key required" }, 401);
        const keyHash = b64(new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(supplied))));
        const keyRow = this.rows("SELECT id FROM developer_api_keys WHERE key_hash=? AND revoked=0", keyHash)[0];
        if (!keyRow) return json({ detail: "Invalid or revoked API key" }, 401);
        this.state.storage.sql.exec("UPDATE developer_api_keys SET last_used_at=CURRENT_TIMESTAMP WHERE id=?", keyRow.id);
        const externalPath = path.slice("/external/v1".length);
        if (externalPath === "/videos") {
          const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit") || 30) || 30));
          const offset = Math.max(0, Number(url.searchParams.get("offset") || 0) || 0);
          const query = String(url.searchParams.get("q") || "").slice(0, 120);
          const rows = query
            ? this.rows("SELECT v.source_id,v.message_id,v.source_name,v.title,v.date,v.duration_seconds,v.size_bytes,v.playback_url FROM video_catalog_items v JOIN video_sources s ON s.source_id=v.source_id WHERE v.rights_verified=1 AND v.playback_url IS NOT NULL AND s.enabled=1 AND s.rights_verified=1 AND (v.title LIKE ? OR v.source_name LIKE ?) ORDER BY v.date DESC LIMIT ? OFFSET ?", "%"+query+"%", "%"+query+"%", limit, offset)
            : this.rows("SELECT v.source_id,v.message_id,v.source_name,v.title,v.date,v.duration_seconds,v.size_bytes,v.playback_url FROM video_catalog_items v JOIN video_sources s ON s.source_id=v.source_id WHERE v.rights_verified=1 AND v.playback_url IS NOT NULL AND s.enabled=1 AND s.rights_verified=1 ORDER BY v.date DESC LIMIT ? OFFSET ?", limit, offset);
          return json({ data: rows.map((x:any)=>({ id:x.source_id+":"+x.message_id, title:x.title||"Untitled", source:x.source_name, published_at:x.date, duration_seconds:x.duration_seconds, size_bytes:x.size_bytes, playback_url:x.playback_url, playback_type:/\.m3u8(?:$|\?)/i.test(x.playback_url)?"hls":"file" })), pagination:{limit,offset,returned:rows.length,has_more:rows.length===limit} });
        }
        const detailMatch = externalPath.match(/^\/videos\/([^/]+)\/(\d+)$/);
        if (detailMatch) {
          const sourceId = decodeURIComponent(detailMatch[1]), messageId = detailMatch[2];
          const item = this.rows("SELECT v.source_id,v.message_id,v.source_name,v.title,v.date,v.duration_seconds,v.size_bytes,v.playback_url FROM video_catalog_items v JOIN video_sources s ON s.source_id=v.source_id WHERE v.source_id=? AND v.message_id=? AND v.rights_verified=1 AND v.playback_url IS NOT NULL AND s.enabled=1 AND s.rights_verified=1", sourceId, messageId)[0];
          if (!item) return json({ detail: "Video not found or not cleared for playback" }, 404);
          return json({ id:item.source_id+":"+item.message_id,title:item.title||"Untitled",source:item.source_name,published_at:item.date,duration_seconds:item.duration_seconds,size_bytes:item.size_bytes,playback_url:item.playback_url,playback_type:/\.m3u8(?:$|\?)/i.test(item.playback_url)?"hls":"file" });
        }
        return json({ detail: "External API route not found" }, 404);
      }

      const authorization = request.headers.get("authorization") || "";
      const claims = authorization.startsWith("Bearer ") ? await verifyJwt(authorization.slice(7), this.env.JWT_SECRET) : null;
      const role = claims?.role;
      if (path.startsWith("/v1/") && !claims) return json({ detail: "Unauthorized" }, 401);
      if (path === "/v1/auth/me") return json({ username: claims.sub, role });

      if (path === "/v1/auth/password/change" && request.method === "POST") {
        const body = await request.json() as any;
        const currentPassword = String(body.current_password || "");
        const newPassword = String(body.new_password || "");
        if (newPassword.length < 8) return json({ detail: "Mật khẩu mới phải có ít nhất 8 ký tự" }, 400);
        const user = this.rows("SELECT id,password_hash,salt FROM admins WHERE username=? AND enabled=1", claims.sub)[0];
        if (!user || await derive(currentPassword, unb64(user.salt)) !== user.password_hash) return json({ detail: "Mật khẩu hiện tại không chính xác" }, 401);
        const salt = crypto.getRandomValues(new Uint8Array(16));
        const passwordHash = await derive(newPassword, salt);
        this.state.storage.sql.exec("UPDATE admins SET password_hash=?,salt=? WHERE id=?", passwordHash, b64(salt), user.id);
        this.rows("INSERT INTO audit(action,detail) VALUES('admin.password_changed',?)", claims.sub);
        return json({ ok: true, message: "Đã đổi mật khẩu thành công." });
      }

      if (path === "/v1/dashboard") return json({
        bots: this.rows("SELECT COUNT(*) AS n FROM bots")[0].n,
        users: this.rows("SELECT COUNT(*) AS n FROM users")[0].n,
        campaigns: this.rows("SELECT COUNT(*) AS n FROM campaigns")[0].n,
        media: (await this.env.MEDIA.list()).objects.length
      });

      if (path === "/v1/admins" && request.method === "GET") {
        if (role !== "admin") return json({ detail: "Forbidden" }, 403);
        return json(this.rows("SELECT id,username,role,enabled,0 AS totp_enabled FROM admins ORDER BY id"));
      }
      if (path === "/v1/admins" && request.method === "POST") {
        if (role !== "admin") return json({ detail: "Forbidden" }, 403);
        const body = await request.json() as any;
        if (!/^[a-zA-Z0-9_.-]{3,80}$/.test(body.username || "") || (body.password || "").length < 8) return json({ detail: "Invalid admin data" }, 400);
        const salt = crypto.getRandomValues(new Uint8Array(16));
        this.state.storage.sql.exec("INSERT INTO admins(username,password_hash,salt,role,enabled) VALUES(?,?,?,?,1)", body.username, await derive(body.password, salt), b64(salt), body.role || "operator");
        return json({ id: this.rows("SELECT last_insert_rowid() AS id")[0].id, username: body.username, role: body.role || "operator", enabled: true });
      }

      if (path === "/v1/bots" && request.method === "GET") return json(this.rows("SELECT id,name,username,enabled FROM bots ORDER BY id DESC"));
      if (path === "/v1/bots" && request.method === "POST") {
        if (!["admin", "operator"].includes(role)) return json({ detail: "Forbidden" }, 403);
        const body = await request.json() as any;
        const test = await fetch("https://api.telegram.org/bot" + body.token + "/getMe");
        const me = await test.json() as any;
        if (!me.ok) return json({ detail: "Token Telegram không hợp lệ" }, 400);
        const encryptedToken = await encrypt(body.token, this.env.BOT_ENCRYPTION_KEY);
        this.state.storage.sql.exec("INSERT INTO bots(name,token_enc,username) VALUES(?,?,?)", body.name, encryptedToken, me.result.username);
        const id = this.rows("SELECT last_insert_rowid() AS id")[0].id;
        const webhook = await fetch("https://api.telegram.org/bot" + body.token + "/setWebhook", {
          method: "POST", headers: { "content-type": "application/json" },
          body: JSON.stringify({ url: "https://hub.ocodejs.studio/telegram/" + id, secret_token: this.env.TELEGRAM_WEBHOOK_SECRET })
        });
        const webhookResult = await webhook.json() as any;
        if (!webhookResult.ok) {
          this.state.storage.sql.exec("DELETE FROM bots WHERE id=?", id);
          return json({ detail: "Telegram webhook registration failed: " + (webhookResult.description || "unknown") }, 502);
        }
        this.rows("INSERT INTO audit(action,detail) VALUES('bot.created',?)", String(id));
        return json({ id, name: body.name, username: me.result.username, enabled: true });
      }
      const botMatch = path.match(/^\/v1\/bots\/(\d+)$/);
      if (botMatch && request.method === "PATCH") {
        if (!["admin", "operator"].includes(role)) return json({ detail: "Forbidden" }, 403);
        this.state.storage.sql.exec("UPDATE bots SET enabled=1-enabled WHERE id=?", Number(botMatch[1]));
        return json({ ok: true });
      }
      if (botMatch && request.method === "DELETE" && role === "admin") {
        this.state.storage.sql.exec("DELETE FROM bots WHERE id=?", Number(botMatch[1]));
        return json({ ok: true });
      }

      if (path === "/v1/workflows" && request.method === "GET") {
        return json(this.rows("SELECT id,name,trigger_type,instruction,status,created_by,created_at FROM ai_workflows ORDER BY id DESC"));
      }
      if (path === "/v1/workflows" && request.method === "POST") {
        if (!["admin", "operator"].includes(role)) return json({ detail: "Forbidden" }, 403);
        const body = await request.json() as any;
        const name = String(body.name || "").trim();
        const trigger = String(body.trigger_type || "manual");
        const instruction = String(body.instruction || "").trim();
        if (!name || name.length > 120 || !instruction || instruction.length > 8000 || !["new_subscriber","new_message","scheduled","manual"].includes(trigger)) return json({ detail: "Tên, chỉ dẫn hoặc loại kích hoạt không hợp lệ." }, 400);
        this.state.storage.sql.exec("INSERT INTO ai_workflows(name,trigger_type,instruction,created_by) VALUES(?,?,?,?)", name, trigger, instruction, claims.sub);
        const id = this.rows("SELECT last_insert_rowid() AS id")[0].id;
        this.rows("INSERT INTO audit(action,detail) VALUES('workflow.drafted',?)", String(id));
        return json(this.rows("SELECT id,name,trigger_type,instruction,status,created_by,created_at FROM ai_workflows WHERE id=?", id)[0], 201);
      }
      const workflowRunMatch = path.match(/^\/v1\/workflows\/(\d+)\/run$/);
      if (workflowRunMatch && request.method === "POST") {
        if (!["admin", "operator"].includes(role)) return json({ detail: "Forbidden" }, 403);
        const workflowId = Number(workflowRunMatch[1]);
        const workflow = this.rows("SELECT id,name,instruction FROM ai_workflows WHERE id=?", workflowId)[0];
        if (!workflow) return json({ detail: "Workflow không tồn tại." }, 404);
        const body = await request.json() as any;
        const input = body.input && typeof body.input === "object" ? body.input : {};
        const auth = request.headers.get("authorization") || "";
        try {
          const upstream = await fetch("https://telegram-hub-mtproto-bridge.apiway.app/api/mtproto/ai/run", {
            method: "POST",
            headers: { authorization: auth, "content-type": "application/json" },
            body: JSON.stringify({ instruction: workflow.instruction, input }),
            signal: AbortSignal.timeout(30000)
          });
          const result = await upstream.json() as any;
          if (!upstream.ok || !result.ok) {
            const message = result.error || result.detail || "AI runtime không phản hồi.";
            this.rows("INSERT INTO ai_workflow_runs(workflow_id,input_json,status,error,created_by) VALUES(?,?, 'failed', ?, ?)", workflowId, JSON.stringify(input), message, claims.sub);
            this.rows("INSERT INTO audit(action,detail) VALUES('workflow.run_failed',?)", JSON.stringify({ id: workflowId, error: message }));
            return json({ detail: message }, upstream.status || 502);
          }
          const output = String(result.output || "");
          this.rows("INSERT INTO ai_workflow_runs(workflow_id,input_json,output_text,status,created_by) VALUES(?,?,?, 'success', ?)", workflowId, JSON.stringify(input), output, claims.sub);
          this.rows("UPDATE ai_workflows SET status='executed' WHERE id=?", workflowId);
          this.rows("INSERT INTO audit(action,detail) VALUES('workflow.executed',?)", JSON.stringify({ id: workflowId, name: workflow.name }));
          return json({ ok: true, workflow_id: workflowId, output });
        } catch (error) {
          const message = error instanceof Error ? error.message : "AI runtime error";
          this.rows("INSERT INTO ai_workflow_runs(workflow_id,input_json,status,error,created_by) VALUES(?,?, 'failed', ?, ?)", workflowId, JSON.stringify(input), message, claims.sub);
          return json({ detail: "Không thể gọi AI runtime: " + message }, 502);
        }
      }
      const workflowMatch = path.match(/^\/v1\/workflows\/(\d+)$/);
      if (workflowMatch && request.method === "DELETE") {
        if (role !== "admin") return json({ detail: "Forbidden" }, 403);
        this.state.storage.sql.exec("DELETE FROM ai_workflows WHERE id=?", Number(workflowMatch[1]));
        this.rows("INSERT INTO audit(action,detail) VALUES('workflow.deleted',?)", workflowMatch[1]);
        return json({ ok: true });
      }

      if (path === "/v1/chats" && request.method === "GET") {
        return json(this.rows("SELECT c.id,c.bot_id,c.chat_id,c.title,c.username,c.chat_type,c.invite_link,c.created_at,b.name AS bot_name,b.username AS bot_username FROM telegram_chats c JOIN bots b ON b.id=c.bot_id ORDER BY c.id DESC"));
      }
      if (path === "/v1/chats" && request.method === "POST") {
        if (!["admin", "operator"].includes(role)) return json({ detail: "Forbidden" }, 403);
        const body = await request.json() as any;
        const bot = this.rows("SELECT id,token_enc,username FROM bots WHERE id=? AND enabled=1", Number(body.bot_id))[0];
        const chatId = String(body.chat_id || "").trim();
        if (!bot || !chatId) return json({ detail: "Chọn bot đang hoạt động và nhập Chat ID hoặc @username của Group/Channel." }, 400);
        const botToken = await decrypt(bot.token_enc, this.env.BOT_ENCRYPTION_KEY);
        const chatResponse = await fetch("https://api.telegram.org/bot" + botToken + "/getChat?chat_id=" + encodeURIComponent(chatId));
        const chatResult = await chatResponse.json() as any;
        if (!chatResult.ok) return json({ detail: "Không tìm thấy chat. Với chat cá nhân, người dùng phải mở bot và bấm Start trước. " + (chatResult.description || "") }, 400);
        const chat = chatResult.result;
        if (!["private", "group", "supergroup", "channel"].includes(chat.type)) return json({ detail: "Loại chat không được hỗ trợ." }, 400);
        const meResponse = await fetch("https://api.telegram.org/bot" + botToken + "/getMe");
        const meResult = await meResponse.json() as any;
        const memberResponse = await fetch("https://api.telegram.org/bot" + botToken + "/getChatMember?chat_id=" + encodeURIComponent(String(chat.id)) + "&user_id=" + encodeURIComponent(String(meResult.result.id)));
        const memberResult = await memberResponse.json() as any;
        const status = memberResult.result?.status;
        const permitted = chat.type === "private" ? status === "member" : ["administrator", "creator"].includes(status);
        if (!memberResult.ok || !permitted) return json({ detail: chat.type === "private" ? "Người dùng phải bấm Start với bot trước khi kết nối Chat ID cá nhân." : "Bot phải được thêm vào Group/Channel và cấp quyền quản trị trước khi kết nối." }, 403);
        let inviteLink = chat.invite_link || null;
        if (!inviteLink && chat.type !== "channel") {
          const inviteResponse = await fetch("https://api.telegram.org/bot" + botToken + "/exportChatInviteLink?chat_id=" + encodeURIComponent(String(chat.id)), { method: "POST" });
          const inviteResult = await inviteResponse.json() as any;
          if (inviteResult.ok) inviteLink = inviteResult.result;
        }
        this.state.storage.sql.exec("INSERT INTO telegram_chats(bot_id,chat_id,title,username,chat_type,invite_link) VALUES(?,?,?,?,?,?) ON CONFLICT(bot_id,chat_id) DO UPDATE SET title=excluded.title,username=excluded.username,chat_type=excluded.chat_type,invite_link=COALESCE(excluded.invite_link,telegram_chats.invite_link)", bot.id, String(chat.id), chat.title || chat.username || "Telegram chat", chat.username || null, chat.type, inviteLink);
        const saved = this.rows("SELECT id,bot_id,chat_id,title,username,chat_type,invite_link,created_at FROM telegram_chats WHERE bot_id=? AND chat_id=?", bot.id, String(chat.id))[0];
        this.rows("INSERT INTO audit(action,detail) VALUES('chat.connected',?)", String(chat.id));
        return json({ ...saved, bot_name: this.rows("SELECT name FROM bots WHERE id=?", bot.id)[0].name }, 201);
      }
      const chatSendMatch = path.match(/^\/v1\/chats\/(\d+)\/send$/);
      if (chatSendMatch && request.method === "POST") {
        if (!["admin", "operator"].includes(role)) return json({ detail: "Forbidden" }, 403);
        const chatId = Number(chatSendMatch[1]);
        const body = await request.json() as any;
        const message = String(body.message || "").trim();
        const mediaId = body.media_id ? String(body.media_id) : "";
        if (!message && !mediaId) return json({ detail: "Nhập nội dung hoặc chọn media để gửi." }, 400);
        if (message.length > 4096) return json({ detail: "Nội dung vượt quá 4096 ký tự." }, 400);
        const chat = this.rows("SELECT c.id,c.chat_id,c.chat_type,b.token_enc FROM telegram_chats c JOIN bots b ON b.id=c.bot_id WHERE c.id=? AND b.enabled=1", chatId)[0];
        if (!chat) return json({ detail: "Group/Channel không tồn tại hoặc bot đã tắt." }, 404);
        const botToken = await decrypt(chat.token_enc, this.env.BOT_ENCRYPTION_KEY);
        let response: Response;
        if (mediaId) {
          const object = await this.env.MEDIA.get(mediaId);
          if (!object) return json({ detail: "Không tìm thấy media trong kho." }, 404);
          const mime = object.httpMetadata?.contentType || "application/octet-stream";
          const photo = mime.startsWith("image/");
          const form = new FormData();
          form.set("chat_id", chat.chat_id);
          if (message) form.set("caption", message.slice(0, 1024));
          form.set(photo ? "photo" : "document", new Blob([await object.arrayBuffer()], { type: mime }), object.customMetadata?.filename || "media");
          response = await fetch("https://api.telegram.org/bot" + botToken + "/" + (photo ? "sendPhoto" : "sendDocument"), { method: "POST", body: form });
        } else {
          response = await fetch("https://api.telegram.org/bot" + botToken + "/sendMessage", {
            method: "POST", headers: { "content-type": "application/json" },
            body: JSON.stringify({ chat_id: chat.chat_id, text: message })
          });
        }
        const result = await response.json() as any;
        if (!result.ok) return json({ detail: "Telegram từ chối gửi: " + (result.description || "unknown") }, 502);
        this.rows("INSERT INTO audit(action,detail) VALUES('chat.message_sent',?)", JSON.stringify({ chat_id: chat.chat_id, message_id: result.result?.message_id, media_id: mediaId || null }));
        return json({ ok: true, message_id: result.result?.message_id, chat_id: chat.chat_id });
      }

      const chatMatch = path.match(/^\/v1\/chats\/(\d+)$/);
      if (chatMatch && request.method === "DELETE") {
        if (role !== "admin") return json({ detail: "Forbidden" }, 403);
        this.state.storage.sql.exec("DELETE FROM telegram_chats WHERE id=?", Number(chatMatch[1]));
        this.rows("INSERT INTO audit(action,detail) VALUES('chat.disconnected',?)", chatMatch[1]);
        return json({ ok: true });
      }

      if (path === "/v1/users") {
        if (!["admin", "operator", "viewer"].includes(role)) return json({ detail: "Forbidden" }, 403);
        return json(this.rows("SELECT * FROM users ORDER BY id DESC LIMIT 500"));
      }
      if (path === "/v1/campaigns" && request.method === "GET") return json(this.rows("SELECT * FROM campaigns ORDER BY id DESC"));
      if (path === "/v1/campaigns" && request.method === "POST") {
        if (!["admin", "operator"].includes(role)) return json({ detail: "Forbidden" }, 403);
        const body = await request.json() as any;
        const bot = this.rows("SELECT id FROM bots WHERE id=? AND enabled=1", body.bot_id)[0];
        if (!bot || (!body.message && !body.media_id)) return json({ detail: "Bot hoặc nội dung không hợp lệ" }, 400);
        this.state.storage.sql.exec("INSERT INTO campaigns(bot_id,title,message,media_id,status,scheduled_at) VALUES(?,?,?,?,?,?)", body.bot_id, body.title, body.message || "", body.media_id || null, body.scheduled_at ? "scheduled" : "queued", body.scheduled_at || null);
        const id = this.rows("SELECT last_insert_rowid() AS id")[0].id;
        const recipients = this.rows("SELECT id,telegram_id FROM users WHERE bot_id=? AND status='active'", body.bot_id);
        for (const user of recipients) {
          this.state.storage.sql.exec("INSERT INTO deliveries(campaign_id,user_id) VALUES(?,?)", id, user.id);
          if (!body.scheduled_at) await this.env.HUB_QUEUE.send({ campaignId: id, botId: body.bot_id, userId: user.id, telegramId: user.telegram_id, message: body.message || "", mediaId: body.media_id || undefined });
        }
        return json({ id, status: body.scheduled_at ? "scheduled" : "queued", scheduled_at: body.scheduled_at || null });
      }
      const cancel = path.match(/^\/v1\/campaigns\/(\d+)\/cancel$/);
      if (cancel && request.method === "POST") {
        if (!["admin", "operator"].includes(role)) return json({ detail: "Forbidden" }, 403);
        this.state.storage.sql.exec("UPDATE campaigns SET status='cancelled' WHERE id=?", Number(cancel[1]));
        return json({ ok: true });
      }
      if (path === "/v1/video-sources" && request.method === "GET") {
        const defaults = [{"name":"HC.Clip Messages","id":"-1001075710773311"},{"name":"HC.Clip Chat","id":"-1006015662083"},{"name":"HC Clip","id":"-1005614146810"},{"name":"HC.Clip","id":"-1005710773311"},{"name":"Video","id":"-1006061968652"},{"name":"51吃瓜官方2群-51短剧交流群","id":"-1003355917427"},{"name":"51吃瓜官方活动群","id":"-1003299386824"},{"name":"51吃瓜每日大赛交流群","id":"-1002801360893"},{"name":"问题反馈群","id":"-1004484122760"},{"name":"51吃瓜官方频道","id":"-1003739145235"},{"name":"JAV Movie","id":"-1003194524250"},{"name":"@tanhuasex811l","id":"-1004369429990"}];
        for (const source of defaults) this.state.storage.sql.exec("INSERT OR IGNORE INTO video_sources(source_id,name,enabled) VALUES(?,?,1)", source.id, source.name);
        return json(this.rows("SELECT source_id AS id,name,enabled,rights_verified,rights_note,rights_updated_at,rights_updated_by FROM video_sources ORDER BY name"));
      }
      const sourceRightsMatch = path.match(/^\/v1\/video-sources\/([^/]+)\/rights$/);
      if (sourceRightsMatch && request.method === "PATCH") {
        if (role !== "admin") return json({ detail: "Chỉ admin mới được xác nhận quyền lưu trữ video." }, 403);
        const sourceId = decodeURIComponent(sourceRightsMatch[1]);
        const body = await request.json() as any;
        if (typeof body.rights_confirmed !== "boolean") return json({ detail: "rights_confirmed phải là boolean." }, 400);
        const source = this.rows("SELECT source_id FROM video_sources WHERE source_id=?", sourceId)[0];
        if (!source) return json({ detail: "Không tìm thấy nguồn video." }, 404);
        const note = String(body.rights_note || "").trim().slice(0, 500);
        this.state.storage.sql.exec("UPDATE video_sources SET rights_verified=?,rights_note=?,rights_updated_at=CURRENT_TIMESTAMP,rights_updated_by=? WHERE source_id=?", body.rights_confirmed ? 1 : 0, body.rights_confirmed ? (note || "Admin xác nhận quyền lưu trữ; cần lưu hồ sơ cấp phép bên ngoài.") : null, body.rights_confirmed ? String(claims.sub || "admin") : null, sourceId);
        if (!body.rights_confirmed) this.state.storage.sql.exec("UPDATE video_catalog_items SET rights_verified=0 WHERE source_id=?", sourceId);
        this.rows("INSERT INTO audit(action,detail) VALUES(?,?)", body.rights_confirmed ? "video.source_rights_approved" : "video.source_rights_revoked", JSON.stringify({ source_id: sourceId, admin: claims.sub, note: note || null }));
        return json(this.rows("SELECT source_id AS id,name,enabled,rights_verified,rights_note,rights_updated_at,rights_updated_by FROM video_sources WHERE source_id=?", sourceId)[0]);
      }
      if (path.startsWith("/v1/video-sources/") && request.method === "PATCH") {
        if (![ "admin", "operator" ].includes(role)) return json({ detail: "Forbidden" }, 403);
        const sourceId = decodeURIComponent(path.slice("/v1/video-sources/".length));
        const body = await request.json() as any;
        if (typeof body.enabled !== "boolean") return json({ detail: "enabled must be boolean" }, 400);
        this.state.storage.sql.exec("UPDATE video_sources SET enabled=? WHERE source_id=?", body.enabled ? 1 : 0, sourceId);
        this.rows("INSERT INTO audit(action,detail) VALUES('video.source_toggled',?)", JSON.stringify({ source_id: sourceId, enabled: body.enabled }));
        return json({ ok: true });
      }
      if (path === "/v1/developer-keys" && request.method === "GET") {
        if (role !== "admin") return json({ detail: "Admin role required" }, 403);
        return json(this.rows("SELECT id,name,created_at,last_used_at,revoked FROM developer_api_keys ORDER BY created_at DESC"));
      }
      if (path === "/v1/developer-keys" && request.method === "POST") {
        if (role !== "admin") return json({ detail: "Admin role required" }, 403);
        const body = await request.json() as any;
        const name = String(body.name || "").trim().slice(0,80);
        if (!name) return json({ detail: "Key name is required" }, 400);
        const raw = "th_live_" + b64(crypto.getRandomValues(new Uint8Array(32)));
        const keyHash = b64(new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(raw))));
        const id = crypto.randomUUID();
        this.state.storage.sql.exec("INSERT INTO developer_api_keys(id,name,key_hash) VALUES(?,?,?)", id, name, keyHash);
        this.rows("INSERT INTO audit(action,detail) VALUES('developer_api_key.created',?)", JSON.stringify({id,name}));
        return json({ id,name,api_key:raw,warning:"Copy this key now. It is only shown once." },201);
      }
      const apiKeyMatch = path.match(/^\/v1\/developer-keys\/([^/]+)$/);
      if (apiKeyMatch && request.method === "DELETE") {
        if (role !== "admin") return json({ detail: "Admin role required" }, 403);
        const id = decodeURIComponent(apiKeyMatch[1]);
        this.state.storage.sql.exec("UPDATE developer_api_keys SET revoked=1 WHERE id=?", id);
        this.rows("INSERT INTO audit(action,detail) VALUES('developer_api_key.revoked',?)", id);
        return json({ ok:true });
      }
      const playbackMatch = path.match(/^\/v1\/video-catalog\/([^/]+)\/(\d+)\/playback$/);
      if (playbackMatch && request.method === "PUT") {
        if (role !== "admin") return json({ detail: "Admin role required" }, 403);
        const sourceId = decodeURIComponent(playbackMatch[1]), messageId = playbackMatch[2];
        const body = await request.json() as any;
        const playbackUrl = String(body.playback_url || "").trim();
        let parsed:URL;
        try { parsed = new URL(playbackUrl); } catch { return json({ detail:"playback_url must be an absolute HTTPS URL" },400); }
        if (parsed.protocol !== "https:" || parsed.username || parsed.password || playbackUrl.length > 2048 || !/\.(mp4|m4v|mov|webm|ogv|m3u8)$/i.test(parsed.pathname)) return json({ detail:"Use a direct HTTPS media URL ending in .mp4, .m4v, .mov, .webm, .ogv or .m3u8; credentials are not allowed." },400);
        if (body.rights_confirmed !== true) return json({ detail:"Explicit rights_confirmed=true is required" },400);
        const source = this.rows("SELECT source_id FROM video_sources WHERE source_id=? AND enabled=1 AND rights_verified=1",sourceId)[0];
        if (!source) return json({ detail:"Nguồn phải đang bật và được admin xác nhận quyền trước khi đăng ký phát video." },403);
        const changed = this.rows("SELECT source_id FROM video_catalog_items WHERE source_id=? AND message_id=?",sourceId,messageId)[0];
        if (!changed) return json({ detail:"Catalog item not found. Sync the Telegram catalog first." },404);
        this.state.storage.sql.exec("UPDATE video_catalog_items SET playback_url=?,rights_verified=1 WHERE source_id=? AND message_id=?",playbackUrl,sourceId,messageId);
        this.rows("INSERT INTO audit(action,detail) VALUES('video.playback_cleared',?)",JSON.stringify({source_id:sourceId,message_id:messageId,host:parsed.hostname}));
        return json({ok:true,rights_verified:true,playback_url:playbackUrl});
      }
      if (path === "/v1/video-catalog" && request.method === "GET") {
        const sources = this.rows("SELECT source_id AS id,name,enabled FROM video_sources WHERE enabled=1 ORDER BY name");
        if (!sources.length) return json({ ok: true, sources: [], total: 0 });
        const base = this.env.MTPROTO_BRIDGE_URL;
        if (!base || !this.env.MTPROTO_BRIDGE_TOKEN) return json({ detail: "MTProto Bridge chưa cấu hình." }, 503);
        const requestUrl = new URL(request.url);
        const sourceId = requestUrl.searchParams.get("source_id");
        const catalogUrl = new URL("/v1/mtproto/catalog", base);
        for (const key of ["source_id","offset_id","limit"]) { const value = requestUrl.searchParams.get(key); if (value) catalogUrl.searchParams.set(key, value); }
        const upstream = await fetch(catalogUrl, { headers: { "x-bridge-token": this.env.MTPROTO_BRIDGE_TOKEN }, cache: "no-store", signal: AbortSignal.timeout(60000) });
        const result = await upstream.json() as any;
        if (!upstream.ok) return json({ detail: result.detail || "Không lấy được danh mục Telegram." }, upstream.status);
        const active = new Set(sources.map((x:any) => x.id));
        const fetched = (result.sources || []).filter((x:any) => active.has(x.source_id));
        for (const source of fetched) {
          for (const item of (source.items || [])) {
            this.state.storage.sql.exec(
              "INSERT INTO video_catalog_items(source_id,message_id,source_name,title,date,duration_seconds,size_bytes,telegram_url) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(source_id,message_id) DO UPDATE SET source_name=excluded.source_name,title=excluded.title,date=excluded.date,duration_seconds=excluded.duration_seconds,size_bytes=excluded.size_bytes,telegram_url=excluded.telegram_url",
              item.source_id, String(item.message_id), item.source_name, item.title, item.date, item.duration_seconds, item.size_bytes, item.telegram_url
            );
          }
          if (sourceId) {
            this.state.storage.sql.exec(
              "INSERT INTO video_source_cursors(source_id,next_offset_id,has_more,scanned_messages,accessible,error,updated_at) VALUES(?,?,?,?,?,?,CURRENT_TIMESTAMP) ON CONFLICT(source_id) DO UPDATE SET next_offset_id=excluded.next_offset_id,has_more=excluded.has_more,scanned_messages=video_source_cursors.scanned_messages+excluded.scanned_messages,accessible=excluded.accessible,error=excluded.error,updated_at=CURRENT_TIMESTAMP",
              source.source_id, source.next_offset_id, source.has_more ? 1 : 0, source.scanned_messages || 0, source.accessible === false ? 0 : 1, source.error || null
            );
          } else {
            const prior = this.rows("SELECT source_id FROM video_source_cursors WHERE source_id=?", source.source_id)[0];
            if (prior) {
              this.state.storage.sql.exec("UPDATE video_source_cursors SET accessible=?,error=?,updated_at=CURRENT_TIMESTAMP WHERE source_id=?", source.accessible === false ? 0 : 1, source.error || null, source.source_id);
            } else {
              this.state.storage.sql.exec(
                "INSERT INTO video_source_cursors(source_id,next_offset_id,has_more,scanned_messages,accessible,error,updated_at) VALUES(?,?,?,?,?,?,CURRENT_TIMESTAMP)",
                source.source_id, source.next_offset_id, source.has_more ? 1 : 0, source.scanned_messages || 0, source.accessible === false ? 0 : 1, source.error || null
              );
            }
          }
        }
        if (sourceId) {
          result.sources = fetched;
          result.total = fetched.reduce((n:number,x:any) => n + (x.items || []).length, 0);
          return json(result);
        }
        const catalog = sources.map((source:any) => {
          const cursor = this.rows("SELECT next_offset_id,has_more,scanned_messages,accessible,error FROM video_source_cursors WHERE source_id=?", source.id)[0];
          const items = this.rows("SELECT source_id,source_name,message_id,title,date,duration_seconds,size_bytes,telegram_url,playback_url,rights_verified FROM video_catalog_items WHERE source_id=? ORDER BY date DESC,message_id DESC", source.id);
          return { source_id: source.id, source_name: source.name, accessible: cursor ? !!cursor.accessible : true, items: items.map((item:any) => ({ ...item, id: item.source_id + ":" + item.message_id, playback: "telegram" })), has_more: cursor ? !!cursor.has_more : false, next_offset_id: cursor?.next_offset_id || null, scanned_messages: cursor?.scanned_messages || 0, error: cursor?.error || null };
        });
        return json({ ok: true, sources: catalog, total: catalog.reduce((n:number,x:any) => n + x.items.length, 0), page_size: result.page_size || 100 });
      }

      if (path === "/v1/video-archive/jobs" && request.method === "GET") {
        if (role !== "admin") return json({detail:"Admin role required"},403);
        return json(this.rows("SELECT id,source_id,message_id,filename,content_type,size_bytes,status,progress,error,created_by,created_at,updated_at FROM video_archive_jobs ORDER BY created_at DESC LIMIT 100"));
      }
      const archiveInitPath = path === "/v1/video-archive/init";
      const archiveIdMatch = path.match(/^\/v1\/video-archive\/([0-9a-f-]{36})(?:\/(part|complete|abort))?$/i);
      if ((archiveInitPath || archiveIdMatch) && request.method !== "GET" && request.method !== "POST" && request.method !== "PUT" && request.method !== "DELETE") return json({detail:"Method not allowed"},405);
      if (archiveInitPath && request.method === "POST") {
        if (role !== "admin") return json({detail:"Chỉ admin mới được tải video lên kho lưu trữ."},403);
        const body = await request.json() as any;
        const sourceId = String(body.source_id || "");
        const messageId = String(body.message_id || "");
        const filename = String(body.filename || "");
        const contentType = String(body.content_type || "");
        const sizeBytes = Number(body.size_bytes);
        const rightsConfirmed = body.rights_confirmed === true;
        const allowedTypes = new Set(["video/mp4","video/webm","video/quicktime","video/ogg"]);
        const ext = filename.toLowerCase().split(".").pop() || "";
        const allowedExt = new Set(["mp4","m4v","mov","webm","ogv"]);
        const partSize = 10 * 1024 * 1024;
        if (!rightsConfirmed) return json({detail:"Cần xác nhận có quyền lưu trữ video."},400);
        if (!sourceId || !/^\d+$/.test(messageId) || !filename || filename.length>240 || !Number.isSafeInteger(sizeBytes) || sizeBytes<=0 || sizeBytes>10000*10*1024*1024) return json({detail:"Thông tin video không hợp lệ. Giới hạn tối đa hiện tại là 100 GB."},400);
        if (!allowedTypes.has(contentType) || !allowedExt.has(ext)) return json({detail:"Chỉ nhận video MP4, M4V, MOV, WebM hoặc OGV."},400);
        const source = this.rows("SELECT source_id FROM video_sources WHERE source_id=? AND enabled=1 AND rights_verified=1",sourceId)[0];
        if (!source) return json({detail:"Nguồn đang tắt hoặc chưa được admin xác nhận quyền lưu trữ."},403);
        const video = this.rows("SELECT source_id,message_id FROM video_catalog_items WHERE source_id=? AND message_id=?",sourceId,messageId)[0];
        if (!video) return json({detail:"Không tìm thấy video trong danh mục. Hãy đồng bộ danh mục trước."},404);
        const id = crypto.randomUUID();
        const objectKey = "licensed-videos/"+sourceId.replace(/[^0-9-]/g,"")+"/"+id+"."+ext;
        try {
          const upload = await this.env.MEDIA.createMultipartUpload(objectKey,{httpMetadata:{contentType,contentDisposition:'inline; filename="'+filename.replace(/["\\\r\n]/g,"_")+'"'},customMetadata:{archiveJobId:id,sourceId,messageId,rightsConfirmed:"true"}});
          this.state.storage.sql.exec("INSERT INTO video_archive_jobs(id,source_id,message_id,filename,object_key,content_type,size_bytes,status,progress,created_by,multipart_upload_id,parts_json,part_size) VALUES(?,?,?,?,?, ?,?,'uploading',0,?,?,?,?)",id,sourceId,messageId,filename,objectKey,contentType,sizeBytes,String(claims.sub||"admin"),upload.uploadId,"[]",partSize);
          this.rows("INSERT INTO audit(action,detail) VALUES('video.archive_multipart_started',?)",JSON.stringify({job_id:id,source_id:sourceId,message_id:messageId,size_bytes:sizeBytes,admin:claims.sub}));
          return json({id,filename,size_bytes:sizeBytes,part_size:partSize,part_count:Math.ceil(sizeBytes/partSize),status:"uploading",parts:[]},201);
        } catch(error:any) { return json({detail:"Không thể khởi tạo multipart upload: "+String(error?.message||"R2 error")},502); }
      }
      if (archiveIdMatch) {
        if (role !== "admin") return json({detail:"Admin role required"},403);
        const id = archiveIdMatch[1];
        const action = archiveIdMatch[2] || "";
        const job = this.rows("SELECT * FROM video_archive_jobs WHERE id=?",id)[0];
        if (!job) return json({detail:"Không tìm thấy phiên tải lên."},404);
        const source = this.rows("SELECT source_id FROM video_sources WHERE source_id=? AND enabled=1 AND rights_verified=1",job.source_id)[0];
        if (!source && !(request.method === "DELETE" && action === "abort")) return json({detail:"Nguồn đã tắt hoặc quyền lưu trữ đã bị thu hồi. Phiên tải lên bị khóa."},403);
        const video = this.rows("SELECT source_id,message_id FROM video_catalog_items WHERE source_id=? AND message_id=?",job.source_id,job.message_id)[0];
        if (!video && !(request.method === "DELETE" && action === "abort")) return json({detail:"Video không còn trong danh mục."},404);
        if (request.method === "GET" && !action) {
          let parts:any[]=[];try{parts=JSON.parse(job.parts_json||"[]")}catch{}
          return json({id:job.id,source_id:job.source_id,message_id:job.message_id,filename:job.filename,content_type:job.content_type,size_bytes:job.size_bytes,part_size:job.part_size||10485760,part_count:Math.ceil(job.size_bytes/(job.part_size||10485760)),status:job.status,progress:job.progress,parts});
        }
        if (job.status === "completed") return json({detail:"Phiên tải lên đã hoàn tất."},409);
        if (!job.multipart_upload_id) return json({detail:"Phiên multipart không còn khả dụng."},409);
        const multipart = this.env.MEDIA.resumeMultipartUpload(job.object_key,job.multipart_upload_id);
        if (request.method === "PUT" && action === "part") {
          const partNumber = Number(url.searchParams.get("part_number"));
          const partSize = Number(job.part_size||10485760);
          const partCount = Math.ceil(job.size_bytes/partSize);
          const expectedSize = partNumber===partCount ? job.size_bytes-(partCount-1)*partSize : partSize;
          if (!Number.isInteger(partNumber)||partNumber<1||partNumber>partCount||!request.body) return json({detail:"Part number hoặc nội dung không hợp lệ."},400);
          const declaredLength = Number(request.headers.get("content-length")||0);
          if (declaredLength && declaredLength!==expectedSize) return json({detail:"Kích thước part không đúng."},400);
          try {
            const uploaded = await multipart.uploadPart(partNumber,request.body);
            let parts:any[]=[];try{parts=JSON.parse(job.parts_json||"[]")}catch{}
            parts=parts.filter((p:any)=>p.partNumber!==partNumber);
            parts.push(uploaded);
            parts.sort((a:any,b:any)=>a.partNumber-b.partNumber);
            const progress=Math.min(99,Math.floor(parts.reduce((n:number,p:any)=>n+(p.partNumber===partCount?job.size_bytes-(partCount-1)*partSize:partSize),0)/job.size_bytes*100));
            this.state.storage.sql.exec("UPDATE video_archive_jobs SET parts_json=?,progress=?,status='uploading',error=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=?",JSON.stringify(parts),progress,id);
            return json({part:uploaded,progress,uploaded_parts:parts.length,part_count:partCount});
          } catch(error:any) { return json({detail:"Part tải lên thất bại: "+String(error?.message||"R2 error")},502); }
        }
        if (request.method === "POST" && action === "complete") {
          let body:any={};try{body=await request.json()}catch{return json({detail:"Danh sách part không hợp lệ."},400)}
          let stored:any[]=[];try{stored=JSON.parse(job.parts_json||"[]")}catch{}
          const partSize=Number(job.part_size||10485760), partCount=Math.ceil(job.size_bytes/partSize);
          if(stored.length!==partCount || stored.some((p:any,i:number)=>p.partNumber!==i+1)) return json({detail:"Chưa tải đủ các phần. Hãy tiếp tục tải trước khi hoàn tất.",uploaded_parts:stored.length,part_count:partCount},409);
          try {
            const completed=await multipart.complete(stored);
            const playbackUrl=new URL("/public/video/"+id,request.url).toString();
            this.state.storage.sql.exec("UPDATE video_archive_jobs SET status='completed',progress=100,error=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=?",id);
            this.state.storage.sql.exec("UPDATE video_catalog_items SET playback_url=?,rights_verified=1 WHERE source_id=? AND message_id=?",playbackUrl,job.source_id,job.message_id);
            this.rows("INSERT INTO audit(action,detail) VALUES('video.archive_uploaded',?)",JSON.stringify({job_id:id,source_id:job.source_id,message_id:job.message_id,size_bytes:job.size_bytes,admin:claims.sub,etag:completed.httpEtag}));
            return json({id,status:"completed",progress:100,playback_url:playbackUrl},201);
          } catch(error:any) { return json({detail:"Không thể hoàn tất multipart upload: "+String(error?.message||"R2 error")},502); }
        }
        if (request.method === "DELETE" && action === "abort") {
          try { await multipart.abort(); } catch(error:any) { return json({detail:"Không thể hủy phiên R2: "+String(error?.message||"R2 error")},502); }
          this.state.storage.sql.exec("UPDATE video_archive_jobs SET status='failed',error='Upload cancelled by admin',updated_at=CURRENT_TIMESTAMP WHERE id=?",id);
          this.rows("INSERT INTO audit(action,detail) VALUES('video.archive_upload_aborted',?)",JSON.stringify({job_id:id,admin:claims.sub}));
          return json({ok:true,status:"aborted"});
        }
        return json({detail:"Archive upload route not found"},404);
      }
      if (path === "/v1/video-archive/upload" && request.method === "POST") {
        return json({detail:"Direct upload is deprecated. Use the resumable multipart endpoints."},410);
      }

      if (path === "/v1/audit") return json(this.rows("SELECT * FROM audit ORDER BY id DESC LIMIT 200"));

      if (path === "/v1/media" && request.method === "POST") {
        const form = await request.formData();
        const file = form.get("file");
        if (!(file instanceof File)) return json({ detail: "Missing file" }, 400);
        const id = crypto.randomUUID();
        await this.env.MEDIA.put(id, file.stream(), { httpMetadata: { contentType: file.type }, customMetadata: { filename: file.name } });
        return json({ id, filename: file.name, size: file.size, mime_type: file.type });
      }
      if (path === "/v1/media") {
        const listed = await this.env.MEDIA.list();
        return json(listed.objects.map(object => ({ id: object.key, filename: object.key, size: object.size })));
      }
      const mediaMatch = path.match(/^\/v1\/media\/([^/]+)\/download$/);
      if (mediaMatch) {
        const object = await this.env.MEDIA.get(mediaMatch[1]);
        if (!object) return json({ detail: "Not found" }, 404);
        return new Response(object.body, { headers: {
          "content-type": object.httpMetadata?.contentType || "application/octet-stream",
          "content-disposition": "attachment; filename=\"" + (object.customMetadata?.filename || "media") + "\""
        }});
      }

      if (path.startsWith("/telegram/") && request.method === "POST") {
        const botId = Number(path.split("/").pop());
        const update = await request.json() as any;
        const message = update.message;
        const bot = this.rows("SELECT id FROM bots WHERE id=? AND enabled=1", botId)[0];
        if (!bot) return json({ ok: true });
        if (message?.text?.startsWith("/start")) {
          this.state.storage.sql.exec(
            "INSERT INTO users(bot_id,telegram_id,username,first_name,status) VALUES(?,?,?,?, 'active') ON CONFLICT(bot_id,telegram_id) DO UPDATE SET status='active',username=excluded.username,first_name=excluded.first_name",
            botId, String(message.chat.id), message.from?.username || null, message.from?.first_name || null
          );
        }
        if (message?.text?.startsWith("/stop")) this.state.storage.sql.exec("UPDATE users SET status='inactive' WHERE bot_id=? AND telegram_id=?", botId, String(message.chat.id));
        return json({ ok: true });
      }

      if (path === "/internal/delivery" && request.method === "POST") {
        const body = await request.json() as any;
        const campaign = this.rows("SELECT c.id,c.message,c.media_id,b.token_enc FROM campaigns c JOIN bots b ON b.id=c.bot_id WHERE c.id=?", body.campaignId)[0];
        const user = this.rows("SELECT telegram_id FROM users WHERE id=?", body.userId)[0];
        if (!campaign || !user) return json({});
        const media = campaign.media_id ? await this.env.MEDIA.get(campaign.media_id) : null;
        return json({ campaignId: campaign.id, userId: body.userId, telegramId: user.telegram_id, message: campaign.message, mediaId: campaign.media_id || null, mimeType: media?.httpMetadata?.contentType || null, filename: media?.customMetadata?.filename || null, botToken: await decrypt(campaign.token_enc, this.env.BOT_ENCRYPTION_KEY) });
      }
      if (path === "/internal/delivery-result" && request.method === "POST") {
        const body = await request.json() as any;
        this.state.storage.sql.exec("UPDATE deliveries SET status=?,error=? WHERE campaign_id=? AND user_id=?", body.ok ? "sent" : "failed", body.error || null, body.campaignId, body.userId);
        this.state.storage.sql.exec("UPDATE campaigns SET sent_count=(SELECT COUNT(*) FROM deliveries WHERE campaign_id=? AND status='sent'),failed_count=(SELECT COUNT(*) FROM deliveries WHERE campaign_id=? AND status='failed') WHERE id=?", body.campaignId, body.campaignId, body.campaignId);
        return json({ ok: true });
      }
      if (path === "/internal/schedule" && request.method === "POST") {
        const due = this.rows("SELECT * FROM campaigns WHERE status='scheduled' AND datetime(scheduled_at)<=datetime('now')");
        for (const campaign of due) {
          const users = this.rows("SELECT id,telegram_id FROM users WHERE bot_id=? AND status='active'", campaign.bot_id);
          for (const user of users) {
            this.state.storage.sql.exec("INSERT OR IGNORE INTO deliveries(campaign_id,user_id) VALUES(?,?)", campaign.id, user.id);
            await this.env.HUB_QUEUE.send({ campaignId: campaign.id, botId: campaign.bot_id, userId: user.id, telegramId: user.telegram_id, message: campaign.message, mediaId: campaign.media_id || undefined });
          }
          this.state.storage.sql.exec("UPDATE campaigns SET status='queued' WHERE id=?", campaign.id);
        }
        return json({ queued: due.length });
      }
      return json({ detail: "Not found" }, 404);
    } catch (error) {
      return json({ detail: error instanceof Error ? error.message : "Internal error" }, 500);
    }
  }
}
