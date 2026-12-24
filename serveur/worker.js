/* Shadow War : serveur de jeu (Cloudflare Worker + Durable Object, offre gratuite).
   Un seul monde : comptes, amis, clans, chat, championnat et batailles en direct. */
import { DurableObject } from "cloudflare:workers";
const BOTS = 22, LINES = 11, ICONS = ["i-tank","i-heli","i-tank","i-cannon","i-mlrs","i-heli","i-drone","i-apc","i-apc","i-drone","i-heli","i-tank","i-tank","i-mlrs","i-apc","i-drone","i-apc","i-cannon","i-drone","i-heli","i-tank","i-tank"];
const AI = [["#9aa7b8","i-skull",86],["#c0c8d4","i-swords",84],["#e01e2b","i-flag",87],["#7fd8ff","i-shield",85],["#ffc233","i-skull",93],["#ff7a1a","i-bunker",82],["#b388ff","i-target",88],["#8e6cc8","i-building",90],["#ffe600","i-bolt",91],["#2fe07a","i-raid",81],["#ff5560","i-swords",83],["#4dd0e1","i-shield",92],["#ff1744","i-flag",88],["#8bc34a","i-target",86]];
const MULTS = [1,1,1,2,2,5,5,10], ABC = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const EP = 1, rnd = (a,b) => a + Math.random()*(b-a), ri = n => Math.floor(Math.random()*n), clamp = (v,a,b) => Math.max(a, Math.min(b, v));
const int = (v,a,b) => clamp(Math.floor(Number(v)) || 0, a, b);
const code = n => { const u = crypto.getRandomValues(new Uint8Array(n)); let s = ""; for (const x of u) s += ABC[x & 31]; return s; };
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2,"0")).join("");
const sha = async s => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
/* une clé copiée depuis un téléphone peut contenir des retours à la ligne */
const keys = env => { const e = {...env}; for (const k of ["GOOGLE_ID","GOOGLE_SECRET","APPLE_ID","APPLE_TEAM","APPLE_KID"]) if (e[k]) e[k] = e[k].replace(/\s+/g,""); return e; };
const secret = () => hex(crypto.getRandomValues(new Uint8Array(32)));
const clean = (v,n) => String(v ?? "").normalize("NFC").replace(/[^0-9A-Za-zÀ-ÖØ-öø-ÿ _.\-]/g,"").replace(/\s+/g," ").trim().slice(0,n);
const ini = n => { const w = n.split(/[\s_.\-]+/).filter(Boolean); return ((w.length > 1 ? w[0][0]+w[1][0] : n.slice(0,2)) || "MC").toUpperCase(); };
function seeded(str){ let h = 2166136261; for (let i=0;i<str.length;i++){ h ^= str.charCodeAt(i); h = Math.imul(h,16777619); } let a = h>>>0; return () => { a = a+0x6D2B79F5|0; let t = Math.imul(a^a>>>15,1|a); t = t+Math.imul(t^t>>>7,61|t)^t; return ((t^t>>>14)>>>0)/4294967296; }; }
const mix = (a,r=Math.random) => { for (let i=a.length-1;i>0;i--){ const j = Math.floor(r()*(i+1)); [a[i],a[j]] = [a[j],a[i]]; } return a; };
/* heure de Paris */
const DF = new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/Paris",hourCycle:"h23",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit"});
const parts = ts => { const o = {}; for (const p of DF.formatToParts(ts)) o[p.type] = +p.value; return o; };
const offs = ts => { const p = parts(ts); return Date.UTC(p.year,p.month-1,p.day,p.hour,p.minute,p.second) - Math.floor(ts/1000)*1000; };
const dayOf = ts => Math.floor((ts+offs(ts))/864e5);
const at = (day,h,m) => { const w = day*864e5+(h*60+m)*6e4; let t = w-offs(w); return w-offs(t); };
/* 26 journées aller-retour */
function fixtures(seed){ const r = seeded(seed); let a = mix([...Array(14).keys()],r); const out = []; for (let k=0;k<13;k++){ const p = []; for (let i=0;i<7;i++) p.push(k%2 ? [a[13-i],a[i]] : [a[i],a[13-i]]); out.push(p); a = [a[0],a[13],...a.slice(1,13)]; } return out.concat(out.map(p => p.map(x => [x[1],x[0]]))); }

/* les fichiers du jeu sont chez Cloudflare (assets) : le serveur ne reçoit que le reste */
/* photos de profil : lues une fois chez le serveur, le reste vient du cache */
async function photo(u, env, world, ctx){ const k = new Request(new URL(u.pathname,env.GAME)); let r = await caches.default.match(k); if (!r){ r = await world(); if (!r.ok) return new Response(null,{status:404,headers:{"cache-control":"no-store"}}); const c = new Response(r.clone().body,r); c.headers.set("cache-control","public, max-age=86400"); ctx.waitUntil(caches.default.put(k,c)); }
  return new Response(r.body,{headers:{"content-type":"image/jpeg","cache-control":"public, max-age=604800, immutable","access-control-allow-origin":"*","x-content-type-options":"nosniff"}}); }
export default { async fetch(req, env, ctx){
  const u = new URL(req.url), o = req.headers.get("Origin"), ok = env.DEV || [env.GAME,env.OLD].some(x => new URL(x).origin === o), world = () => env.WORLD.getByName("monde",{locationHint:"weur"}).fetch(req);
  if (u.pathname === "/config") return Response.json({g:!!env.GOOGLE_ID,a:!!env.APPLE_ID},{headers:{"access-control-allow-origin":ok && o || new URL(env.GAME).origin,vary:"Origin","cache-control":"max-age=300"}});
  if (u.pathname === "/ws"){ if (req.headers.get("Upgrade") !== "websocket") return new Response("websocket", {status:426}); return ok ? world() : new Response("origine refusée", {status:403}); }
  if (/^\/a\/\d+-\d+\.jpg$/.test(u.pathname) && req.method === "GET") return photo(u,env,world,ctx);
  if (u.pathname.startsWith("/auth/") || (env.DEV && u.pathname.startsWith("/dev/"))) return world();
  if (u.hostname.replace("www.","") === new URL(env.GAME).hostname) return Response.redirect(env.GAME,302);
  return u.pathname === "/" ? new Response("Shadow War : serveur en ligne", {headers:{"content-type":"text/plain; charset=utf-8"}}) : new Response("introuvable", {status:404}); } };

export class World extends DurableObject {
  constructor(ctx, env){ super(ctx, env); this.q = ctx.storage.sql; this.off = 0; this.bt = new Map(); this.lg = new Map(); this.on = new Map(); this.rate = new Map(); this.wt = new Map(); this.hc = new Map(); this.f = 600; this.timer = 0;
    ctx.blockConcurrencyWhile(async () => { let bk = ""; try { bk = await ctx.storage.getCurrentBookmark(); } catch(e){} this.schema(bk); });
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping","pong"));
    for (const ws of ctx.getWebSockets()){ const a = ws.deserializeAttachment(); if (a && a.p){ this.on.set(a.p, ws); if (a.w){ this.wt.set(a.p,{b:a.b,s:a.s}); this.wake(); } } } }
  schema(bk){ this.q.exec(`CREATE TABLE IF NOT EXISTS players(id INTEGER PRIMARY KEY AUTOINCREMENT,code TEXT UNIQUE,name TEXT,lc TEXT,nat TEXT,lv INTEGER,clan INTEGER,ts INTEGER);
    CREATE INDEX IF NOT EXISTS p_lc ON players(lc); CREATE INDEX IF NOT EXISTS p_cl ON players(clan);
    CREATE TABLE IF NOT EXISTS tokens(h TEXT PRIMARY KEY,p INTEGER) WITHOUT ROWID; CREATE TABLE IF NOT EXISTS ext(k TEXT PRIMARY KEY,p INTEGER) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS clans(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT,lc TEXT UNIQUE,color TEXT,nat TEXT,chief INTEGER,lg INTEGER,slot INTEGER,wins INTEGER DEFAULT 0,ts INTEGER);
    CREATE TABLE IF NOT EXISTS rel(a INTEGER,b INTEGER,s TEXT,PRIMARY KEY(a,b)) WITHOUT ROWID; CREATE INDEX IF NOT EXISTS r_b ON rel(b);
    CREATE TABLE IF NOT EXISTS gifts(b INTEGER,day INTEGER,a INTEGER,got INTEGER DEFAULT 0,PRIMARY KEY(b,day,a)) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS msgs(id INTEGER PRIMARY KEY AUTOINCREMENT,clan INTEGER,p INTEGER,n TEXT,m TEXT,ts INTEGER); CREATE INDEX IF NOT EXISTS m_c ON msgs(clan,id);
    CREATE TABLE IF NOT EXISTS leagues(id INTEGER PRIMARY KEY,j TEXT); CREATE TABLE IF NOT EXISTS battles(id TEXT PRIMARY KEY,day INTEGER,j TEXT) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS saves(p INTEGER PRIMARY KEY,rev INTEGER,d TEXT); CREATE TABLE IF NOT EXISTS login(s TEXT PRIMARY KEY,p INTEGER,prov TEXT,exp INTEGER,code TEXT,sub TEXT,tries INTEGER DEFAULT 0) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY,v INTEGER) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS pics(p INTEGER PRIMARY KEY,v INTEGER,d BLOB,ban INTEGER DEFAULT 0); CREATE TABLE IF NOT EXISTS reports(p INTEGER,a INTEGER,PRIMARY KEY(p,a)) WITHOUT ROWID;`);
    if (!this.all("SELECT name FROM pragma_table_info('players')").some(x => x.name === "av")) this.q.exec("ALTER TABLE players ADD COLUMN av INTEGER DEFAULT 0");
    /* saison remise à zéro : une seule fois par numéro ; bk = point de retour Cloudflare (30 jours) */
    if (this.meta("ep") < EP){ const had = this.one("SELECT COUNT(*) n FROM players").n; this.ctx.getWebSockets().forEach(w => { w.serializeAttachment({}); try { w.close(1012,"nouvelle saison"); } catch(e){} }); for (const t of ["players","tokens","ext","clans","rel","gifts","msgs","leagues","battles","saves","login","pics","reports","meta"]) this.q.exec("DELETE FROM "+t); this.meta("ep",EP); if (had) this.meta("bk",bk); }
    this.d0 = this.meta("d0"); this.done = this.meta("done"); if (!this.d0){ this.d0 = dayOf(this.now()); this.done = this.d0-1; this.meta("d0",this.d0); this.meta("done",this.done); } }
  now(){ return Date.now()+this.off; }
  one(s,...a){ return this.q.exec(s,...a).toArray()[0]; } all(s,...a){ return this.q.exec(s,...a).toArray(); }
  meta(k,v){ if (v === undefined){ const r = this.one("SELECT v FROM meta WHERE k=?",k); return r ? r.v : 0; } this.q.exec("INSERT INTO meta VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v",k,v); }
  /* heure de Paris : calculée une fois par jour */
  clock(){ const n = this.now(); let k = this.ck; if (!k || n < k.a || n >= k.b){ const d = dayOf(n); k = this.ck = {d,a:at(d,0,0),b:at(d+1,0,0),l:at(d,18,30)}; } return k; }
  today(){ return this.clock().d; } season(d){ return Math.floor((d-this.d0)/26)+1; } round(d){ return (d-this.d0)%26+1; }
  live(){ const k = this.clock(); return this.now() >= k.l; }
  send(p,m){ const w = typeof p === "number" ? this.on.get(p) : p; if (w) try { w.send(typeof m === "string" ? m : JSON.stringify(m)); } catch(e){} }

  /* ---------- connexion ---------- */
  async fetch(req){ const u = new URL(req.url); await this.roll();
    if (u.pathname === "/ws"){ const [c,s] = Object.values(new WebSocketPair()); this.ctx.acceptWebSocket(s); s.serializeAttachment({o:req.headers.get("Origin") === new URL(this.env.OLD).origin ? 0 : 1,ip:(await sha("sw"+(req.headers.get("CF-Connecting-IP")||""))).slice(0,16)}); return new Response(null,{status:101,webSocket:c}); }
    if (u.pathname.startsWith("/a/")) return this.pic(u.pathname);
    if (u.pathname.startsWith("/dev/")) return this.dev(u);
    return this.auth(u); }
  allow(k,n,ms){ const t = Date.now(); let r = this.rate.get(k); if (!r || t-r[1] > ms){ r = [0,t]; if (this.rate.size > 50000) this.rate.clear(); this.rate.set(k,r); } return ++r[0] <= n; }
  async webSocketMessage(ws,raw){ if (typeof raw !== "string" || raw.length > 262144) return ws.close(1009,"trop long"); let m; try { m = JSON.parse(raw); } catch(e){ return; } if (!m || typeof m !== "object") return;
    const a = ws.deserializeAttachment() || {}; await this.roll();
    if (!a.p){ if (m.t === "hi") return this.hi(ws,a,m); if (m.t === "name") return this.name(ws,a,m); if (m.t === "redeem") return this.redeem(ws,a,m); if (m.t === "login" && this.allow("g"+a.ip,20,36e5)) return this.on_login(0,m,ws); if (m.t === "lfin" && this.allow("g"+a.ip,20,36e5)) return this.on_lfin(0,m,ws); return; }
    if (!this.allow("m"+a.p,240,1e4)) return; const f = this["on_"+m.t]; if (f) return f.call(this,a.p,m,ws,a); }
  webSocketClose(ws,c){ this.bye(ws); try { ws.close(); } catch(e){} } webSocketError(ws){ this.bye(ws); }
  bye(ws){ const a = ws.deserializeAttachment(); if (!a || !a.p || this.on.get(a.p) !== ws) return; this.on.delete(a.p); this.q.exec("UPDATE players SET ts=? WHERE id=?",this.now(),a.p); this.wt.delete(a.p); this.presence(a.p,0); }
  presence(p,on){ this.tell(p,{t:"on",id:p,on}); }
  tell(p,o){ const m = JSON.stringify(o); const c = this.one("SELECT clan FROM players WHERE id=?",p), s = new Set(this.all("SELECT b FROM rel WHERE a=? AND s='f'",p).map(r => r.b)); if (c && c.clan) this.members(c.clan).forEach(x => s.add(x.id)); s.delete(p); for (const x of s) this.send(x,m); }
  /* pseudo déjà pris ? un compte abandonné avant d'avoir choisi un clan libère le sien */
  taken(n){ const r = this.one("SELECT id,clan FROM players WHERE lc=?",n.toLowerCase()); if (!r) return false; if (r.clan || this.on.has(r.id) || this.one("SELECT 1 FROM saves WHERE p=?",r.id) || this.one("SELECT 1 FROM ext WHERE p=?",r.id)) return true; this.wipe(r.id); return false; }
  name(ws,a,m){ if (!this.allow("k"+a.ip,120,6e5)) return this.send(ws,{t:"err",m:"Trop d'essais, attends quelques minutes."}); const n = clean(m.n,16); this.send(ws,{t:"name",ok:n.length >= 3 && !this.taken(n) ? 1 : 0}); }
  async mkToken(p){ const t = secret(); this.q.exec("INSERT INTO tokens VALUES(?,?)",await sha(t),p); return t; }
  async hi(ws,a,m){ let p = 0, tok = null; if (typeof m.token === "string" && m.token){ const r = this.one("SELECT p FROM tokens WHERE h=?",await sha(m.token)); if (!r) return this.send(ws,{t:"notoken"}); p = r.p; }
    else { const n = clean(m.n,16); if (n.length < 3) return; if (m.ep !== EP) return this.send(ws,{t:"err",m:"Nouvelle version : ferme le jeu puis rouvre-le."}); if (this.taken(n)) return this.send(ws,{t:"taken"}); if (!this.allow("n"+a.ip,100,36e5)) return this.send(ws,{t:"err",m:"Trop de nouveaux comptes depuis ce réseau, réessaie plus tard."});
      let c; do c = code(6); while (this.one("SELECT 1 FROM players WHERE code=?",c)); p = this.one("INSERT INTO players(code,name,lc,nat,lv,clan,ts) VALUES(?,?,?,?,?,0,?) RETURNING id",c,n,n.toLowerCase(),/^[a-z]{2}$/.test(m.nat) ? m.nat : "fr",int(m.lv,1,9999),this.now()).id; tok = await this.mkToken(p); const l = m.ls && this.one("SELECT s,sub FROM login WHERE s=? AND p=0 AND code='ok' AND sub IS NOT NULL",String(m.ls)); if (l){ this.q.exec("INSERT OR IGNORE INTO ext VALUES(?,?)",l.sub,p); this.q.exec("DELETE FROM login WHERE s=?",l.s); } }
    const old = this.on.get(p); if (old && old !== ws){ this.send(old,{t:"dup"}); old.serializeAttachment({}); try { old.close(4001,"ailleurs"); } catch(e){} }
    a.p = p; a.w = 0; this.wt.delete(p); ws.serializeAttachment(a); this.on.set(p,ws); if (!tok && m.lv) this.level(p,m.lv);
    const s = this.one("SELECT rev,d FROM saves WHERE p=?",p), me = this.me(p);
    this.send(ws,{t:"in",now:this.now(),token:tok||undefined,me,save:s && s.rev > int(m.rev,0,1e15) ? s : undefined,cfg:{g:!!this.env.GOOGLE_ID,a:!!this.env.APPLE_ID},clan:this.clan(me.clan),champ:this.champ(me.clan),fr:this.friends(p),gifts:this.gifts(p),chat:me.clan ? this.all("SELECT id,p,n,m,ts FROM msgs WHERE clan=? ORDER BY id DESC LIMIT 60",me.clan).reverse() : []});
    this.presence(p,1); }
  me(p){ const r = this.one("SELECT id,code,name,nat,lv,clan,av FROM players WHERE id=?",p); r.link = this.all("SELECT k FROM ext WHERE p=?",p).map(x => x.k[0]).join(""); return r; }
  level(p,lv){ lv = int(lv,1,9999); const r = this.one("SELECT lv,clan FROM players WHERE id=?",p); if (r.lv === lv) return; this.q.exec("UPDATE players SET lv=? WHERE id=?",lv,p); const b = this.mine(p,r.clan); if (b){ b.x.l = lv; b.b.dirty = true; } }
  on_lv(p,m){ this.level(p,m.lv); }
  on_save(p,m){ if (typeof m.d !== "string" || m.d.length > 2e5 || !this.allow("s"+p,12,6e4)) return; const rev = this.now(); this.q.exec("INSERT INTO saves VALUES(?,?,?) ON CONFLICT(p) DO UPDATE SET rev=excluded.rev,d=excluded.d",p,rev,m.d); this.send(p,{t:"rev",rev}); }

  /* ---------- comptes : Google, Apple, changement de téléphone ---------- */
  on_login(p,m,ws){ const g = m.p === "g", a = m.p === "a"; if (!(g && this.env.GOOGLE_ID) && !(a && this.env.APPLE_ID)) return; const s = secret()+((ws.deserializeAttachment() || {}).o === 0 ? "0" : "1"); this.q.exec("DELETE FROM login WHERE exp<? OR (p>0 AND p=? AND prov<>'x')",this.now(),p); this.q.exec("INSERT INTO login(s,p,prov,exp) VALUES(?,?,?,?)",s,p,m.p,this.now()+6e5);
    const u = new URL(g ? "https://accounts.google.com/o/oauth2/v2/auth" : "https://appleid.apple.com/auth/authorize"); Object.entries({client_id:g ? keys(this.env).GOOGLE_ID : keys(this.env).APPLE_ID,redirect_uri:this.env.SELF+"/auth/"+m.p,response_type:"code",state:s,nonce:s.slice(0,32),...(g ? {scope:"openid",prompt:"select_account"} : {response_mode:"query"})}).forEach(([k,v]) => u.searchParams.set(k,v)); this.send(ws,{t:"login",s,url:u.href}); }
  async appleKey(){ const e = keys(this.env), b = o => btoa(typeof o === "string" ? o : JSON.stringify(o)).replace(/=+$/,"").replace(/\+/g,"-").replace(/\//g,"_"), n = Math.floor(Date.now()/1000), h = b({alg:"ES256",kid:e.APPLE_KID})+"."+b({iss:e.APPLE_TEAM,iat:n,exp:n+300,aud:"https://appleid.apple.com",sub:e.APPLE_ID}); const der = Uint8Array.from(atob(e.APPLE_KEY.replace(/-----[^-]+-----|\s|\\n/g,"")),c => c.charCodeAt(0)); const k = await crypto.subtle.importKey("pkcs8",der,{name:"ECDSA",namedCurve:"P-256"},false,["sign"]); const sg = await crypto.subtle.sign({name:"ECDSA",hash:"SHA-256"},k,new TextEncoder().encode(h)); return h+"."+b(String.fromCharCode(...new Uint8Array(sg))); }
  async auth(u){ const back = (h,x = "") => new Response(null,{status:302,headers:{location:(/^.{64}0$/.test(u.searchParams.get("state")) ? this.env.OLD : this.env.GAME)+"#"+h,"x-raison":x}}), pv = u.pathname.slice(6), s = u.searchParams.get("state") || "", c = u.searchParams.get("code"), r = this.one("SELECT * FROM login WHERE s=? AND prov=? AND exp>? AND sub IS NULL",s,pv,this.now()); if (!r || !c || !"ga".includes(pv)) return back("login=non"); const g = pv === "g", e = keys(this.env);
    try { const q = await fetch(g ? e.GOOGLE_URL || "https://oauth2.googleapis.com/token" : e.APPLE_URL || "https://appleid.apple.com/auth/token",{method:"POST",body:new URLSearchParams({code:c,client_id:g ? e.GOOGLE_ID : e.APPLE_ID,client_secret:g ? e.GOOGLE_SECRET : await this.appleKey(),redirect_uri:e.SELF+"/auth/"+pv,grant_type:"authorization_code"})}); if (!q.ok) return back("login=non",String((await q.json().catch(() => ({}))).error || q.status).replace(/[^\w]/g,""));
      const t = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob((await q.json()).id_token.split(".")[1].replace(/-/g,"+").replace(/_/g,"/")),x => x.charCodeAt(0))));
      if (t.aud !== (g ? e.GOOGLE_ID : e.APPLE_ID) || !(g ? /^(https:\/\/)?accounts\.google\.com$/ : /^https:\/\/appleid\.apple\.com$/).test(t.iss) || t.exp*1000 < Date.now() || t.nonce !== s.slice(0,32) || !t.sub) return back("login=non");
      const k = String(crypto.getRandomValues(new Uint32Array(1))[0]%1e6).padStart(6,"0"); this.q.exec("UPDATE login SET sub=?,code=? WHERE s=?",pv+":"+await sha(pv+t.sub),k,s); return back("login="+s+"."+k); } catch(x){ return back("login=non"); } }
  async on_lfin(p,m,ws){ const say = o => this.send(ws,{t:"lfin",...o}), r = this.one("SELECT * FROM login WHERE s=? AND p=? AND exp>? AND sub IS NOT NULL",String(m.s),p,this.now()); if (!r) return say({ok:0}); if (r.tries >= 5 || r.code !== String(m.c)){ this.q.exec("UPDATE login SET tries=tries+1 WHERE s=?",r.s); return say({ok:0,bad:1}); }
    const x = this.one("SELECT p FROM ext WHERE k=?",r.sub); if (!x && !p){ this.q.exec("UPDATE login SET code='ok' WHERE s=?",r.s); return say({ok:1,fresh:1}); } this.q.exec("DELETE FROM login WHERE s=?",r.s);
    if (!x){ if (this.all("SELECT k FROM ext WHERE p=?",p).some(e => e.k[0] === r.prov)) return say({ok:0,m:"Ton compte est déjà relié à un autre."}); this.q.exec("INSERT INTO ext VALUES(?,?)",r.sub,p); return say({ok:1,me:this.me(p)}); }
    if (x.p === p) return say({ok:1,me:this.me(p)}); const t = secret(), h = await sha(t); this.q.exec("INSERT INTO tokens VALUES(?,?)",h,x.p); this.send(ws,{t:"tok",token:t}); if (p && !this.one("SELECT 1 FROM ext WHERE p=?",p)) this.wipe(p); }
  on_xfer(p){ const s = code(8); this.q.exec("DELETE FROM login WHERE p=? AND prov='x'",p); this.q.exec("INSERT INTO login(s,p,prov,exp) VALUES(?,?,'x',?)",s,p,this.now()+6e5); this.send(p,{t:"xfer",c:s}); }
  async redeem(ws,a,m){ if (!this.allow("r"+a.ip,10,36e5)) return this.send(ws,{t:"redeem",ok:0}); const s = String(m.c||"").toUpperCase().replace(/[^0-9A-Z]/g,""), r = this.one("SELECT p FROM login WHERE s=? AND prov='x' AND exp>?",s,this.now()); if (!r) return this.send(ws,{t:"redeem",ok:0}); this.q.exec("DELETE FROM login WHERE s=?",s); this.send(ws,{t:"tok",token:await this.mkToken(r.p)}); }
  on_del(p,m,ws){ this.wipe(p); this.send(ws,{t:"gone"}); ws.close(4002,"supprimé"); }
  wipe(p){ const c = this.one("SELECT clan FROM players WHERE id=?",p); if (c && c.clan) this.quit(p,c.clan); const fr = this.all("SELECT b id FROM rel WHERE a=? UNION SELECT a FROM rel WHERE b=?",p,p); for (const [t,k] of [["players","id"],["tokens","p"],["ext","p"],["saves","p"],["login","p"],["msgs","p"]]) this.q.exec(`DELETE FROM ${t} WHERE ${k}=?`,p); this.q.exec("DELETE FROM rel WHERE a=? OR b=?",p,p); this.q.exec("DELETE FROM gifts WHERE b=?",p); this.q.exec("DELETE FROM pics WHERE p=?",p); this.q.exec("DELETE FROM reports WHERE p=? OR a=?",p,p); const w = this.on.get(p); if (w){ this.on.delete(p); this.wt.delete(p); w.serializeAttachment({}); } fr.forEach(f => this.fr(f.id)); }

  /* ---------- amis ---------- */
  card(r){ return {id:r.id,n:r.name,nat:r.nat,lv:r.lv,c:r.cn||"",ci:r.clan||0,on:this.on.has(r.id) ? 1 : 0,ts:r.ts,av:r.av}; }
  friends(p){ const S = "SELECT p.*,c.name cn FROM rel r JOIN players p ON p.id=r.", L = " LEFT JOIN clans c ON c.id=p.clan WHERE r."; const d = this.today(), sent = new Set(this.all("SELECT r.b FROM rel r JOIN gifts g ON g.b=r.b AND g.day=? AND g.a=? WHERE r.a=?",d,p,p).map(x => x.b));
    return {f:this.all(S+"b"+L+"a=? AND r.s='f'",p).map(r => ({...this.card(r),g:sent.has(r.id) ? 1 : 0})),i:this.all(S+"a"+L+"b=? AND r.s='r'",p).map(r => this.card(r)),o:this.all(S+"b"+L+"a=? AND r.s='r'",p).map(r => this.card(r))}; }
  fr(p){ if (this.on.has(p)) this.send(p,{t:"fr",...this.friends(p)}); }
  on_find(p,m){ if (!this.allow("f"+p,20,2e4)) return; const q = clean(m.q,16).toLowerCase(), S = "SELECT p.*,c.name cn FROM players p LEFT JOIN clans c ON c.id=p.clan WHERE "; let r = q.length === 6 ? this.all(S+"p.code=?",q.toUpperCase()) : []; if (q.length >= 2) r = r.concat(this.all(S+"p.lc>=? AND p.lc<? LIMIT 25",q,q+"\uffff")); if (!q) r = this.all(S+"p.id IN ("+([...this.on.keys()].slice(-40).join(",")||"0")+")"); const seen = new Set([p]); this.send(p,{t:"find",q:String(m.q||""),r:r.filter(x => !seen.has(x.id) && seen.add(x.id)).slice(0,25).map(x => this.card(x))}); }
  on_fadd(p,m){ const o = m.code ? this.one("SELECT id FROM players WHERE code=?",String(m.code).toUpperCase()) : this.one("SELECT id FROM players WHERE id=?",int(m.id,0,1e12)); if (!o || o.id === p) return this.send(p,{t:"err",m:"Aucun autre joueur avec ce code."}); if (!this.allow("a"+p,30,6e4)) return; const b = o.id, x = this.one("SELECT s FROM rel WHERE a=? AND b=?",b,p), y = this.one("SELECT s FROM rel WHERE a=? AND b=?",p,b); if (y && y.s === "f") return this.fr(p);
    if (x){ if (this.one("SELECT COUNT(*) n FROM rel WHERE a=? AND s='f'",p).n >= 200) return; for (const [u,v] of [[p,b],[b,p]]) this.q.exec("INSERT INTO rel VALUES(?,?,'f') ON CONFLICT(a,b) DO UPDATE SET s='f'",u,v); this.send(b,{t:"fnew",n:this.me(p).name}); } else if (!y){ this.q.exec("INSERT INTO rel VALUES(?,?,'r')",p,b); this.send(b,{t:"freq",n:this.me(p).name}); } this.fr(p); this.fr(b); }
  on_fdel(p,m){ const b = int(m.id,0,1e12); this.q.exec("DELETE FROM rel WHERE (a=? AND b=?) OR (a=? AND b=?)",p,b,b,p); this.fr(p); this.fr(b); }
  gifts(p){ const r = this.all("SELECT g.a,g.day,p.name n FROM gifts g JOIN players p ON p.id=g.a WHERE g.b=? AND g.got=0 LIMIT 20",p); if (r.length) this.q.exec("UPDATE gifts SET got=1 WHERE b=? AND got=0",p); return r.map(x => x.n); }
  on_gift(p,m){ const b = int(m.id,0,1e12), d = this.today(); const ok = this.one("SELECT 1 FROM rel WHERE a=? AND b=? AND s='f'",p,b) || this.one("SELECT 1 FROM players x JOIN players y ON x.clan=y.clan WHERE x.id=? AND y.id=? AND x.clan>0 AND x.id<>y.id",p,b); if (!ok || this.one("SELECT 1 FROM gifts WHERE b=? AND day=? AND a=?",b,d,p)) return this.send(p,{t:"gift",ok:0}); if (this.one("SELECT COUNT(*) n FROM gifts WHERE b=? AND day=?",b,d).n >= 5) return this.send(p,{t:"gift",ok:0,m:"Ce joueur a déjà reçu 5 cadeaux aujourd'hui."});
    this.q.exec("INSERT INTO gifts(b,day,a) VALUES(?,?,?)",b,d,p); if (this.on.has(b)) this.send(b,{t:"got",g:this.gifts(b)}); this.send(p,{t:"gift",ok:1,id:b}); this.fr(p); }

  on_inv(p,m){ const b = int(m.id,0,1e12), c = this.me(p); if (!c.clan || !this.one("SELECT 1 FROM rel WHERE a=? AND b=? AND s='f'",p,b) || !this.allow("i"+p,10,6e4)) return; if (this.on.has(b)) this.send(b,{t:"inv",n:c.name,c:{id:c.clan,n:this.one("SELECT name FROM clans WHERE id=?",c.clan).name}}); this.send(p,{t:"inv",ok:this.on.has(b) ? 1 : 0}); }

  /* ---------- clans ---------- */
  members(c){ return this.all("SELECT id,name,nat,lv,ts,av FROM players WHERE clan=? ORDER BY lv DESC,id",c); }
  clan(c){ if (!c) return null; const r = this.one("SELECT id,name,color,nat,chief,wins FROM clans WHERE id=?",c); r.ini = ini(r.name); r.m = this.members(c).map(x => ({id:x.id,n:x.name,nat:x.nat,lv:x.lv,on:this.on.has(x.id) ? 1 : 0,ts:x.ts,av:x.av})); return r; }
  cast(c,m,no){ const s = JSON.stringify(m); for (const x of this.members(c)) if (x.id !== no) this.send(x.id,s); }
  /* photo de profil : montrée aux autres seulement si le joueur l'a choisi ; retirée après 3 signalements */
  pic(p){ const u = /^\/a\/(\d+)-(\d+)\.jpg$/.exec(p), r = u && this.one("SELECT d FROM pics WHERE p=? AND v=?",+u[1],+u[2]); return r && r.d ? new Response(r.d,{headers:{"content-type":"image/jpeg"}}) : new Response(null,{status:404}); }
  setPic(p,v,d,ban){ this.q.exec("INSERT INTO pics VALUES(?,?,?,?) ON CONFLICT(p) DO UPDATE SET v=excluded.v,d=excluded.d,ban=excluded.ban",p,v,d,ban); this.q.exec("DELETE FROM reports WHERE p=?",p); this.q.exec("UPDATE players SET av=? WHERE id=?",v,p); this.tell(p,{t:"av",id:p,v}); }
  on_pic(p,m){ if (typeof m.d !== "string" || m.d.length > 8e4) return; if (!this.allow("p"+p,12,36e5) && m.d) return this.send(p,{t:"err",m:"Trop de changements de photo, réessaie plus tard."});
    const b = (this.one("SELECT ban FROM pics WHERE p=?",p) || {}).ban || 0; if (!m.d){ this.setPic(p,0,null,b); return this.send(p,{t:"pic",v:0}); } if (b > this.now()) return this.send(p,{t:"pic",v:0,ban:1});
    let d; try { d = Uint8Array.from(atob(m.d),c => c.charCodeAt(0)); } catch(e){ return; } const n = d.length; if (n < 200 || d[0] !== 255 || d[1] !== 216 || d[2] !== 255 || d[n-2] !== 255 || d[n-1] !== 217) return; const v = 1+ri(2e9); this.setPic(p,v,d.buffer,0); this.send(p,{t:"pic",v}); }
  on_prep(p,m){ if (!this.allow("q"+p,20,36e5)) return; const id = int(m.id,1,1e12), r = this.one("SELECT av FROM players WHERE id=?",id); if (!r || !r.av || id === p) return; this.q.exec("INSERT OR IGNORE INTO reports VALUES(?,?)",id,p); if (this.one("SELECT COUNT(*) n FROM reports WHERE p=?",id).n >= 3){ this.setPic(id,0,null,this.now()+6048e5); this.send(id,{t:"pic",v:0,ban:1}); } }
  /* fiche d'un clan et fiche d'un joueur, ouvertes depuis le classement */
  on_cinfo(p,m){ if (!this.allow("i"+p,40,2e4)) return; const id = int(m.id,1,1e12), c = this.one("SELECT id FROM clans WHERE id=?",id) ? this.clan(id) : null; if (c){ const b = this.today1(id), u = b.u[this.side(b,id)]; c.m.forEach(x => { const f = u.find(y => y.p === x.id); x.d = f ? f.d : 0; }); } this.send(p,{t:"cinfo",id,c}); }
  on_pinfo(p,m){ if (!this.allow("i"+p,40,2e4)) return; const id = int(m.id,1,1e12), r = this.one("SELECT p.*,c.name cn,c.color cc,c.chief FROM players p LEFT JOIN clans c ON c.id=p.clan WHERE p.id=?",id); if (!r) return this.send(p,{t:"pinfo",id}); let s = {}; const v = this.one("SELECT d FROM saves WHERE p=?",id); if (v) try { s = JSON.parse(v.d).s || {}; } catch(e){}
    const x = this.mine(id,r.clan), k = r.clan && this.one("SELECT lg,slot FROM clans WHERE id=?",r.clan), w = k ? this.league(k.lg).st[k.slot] : [0,0]; this.send(p,{t:"pinfo",id,r:{...this.card(r),cc:r.cc,ch:r.clan && r.chief === id ? 1 : 0,d:x ? x.x.d : 0,dt:int(s.totalDmg,0,1e15),h:int(s.hits,0,1e12),g:int(s.giftsSent,0,1e12),j:w[0],v:w[1]}}); }
  on_clans(p,m){ if (!this.allow("c"+p,30,2e4)) return; const q = clean(m.q,20).toLowerCase(), L = this.cl; if (!q && L && Date.now()-L.t < 1e4) return this.send(p,{t:"clans",q:"",r:L.r}); const W = q ? "WHERE c.lc>=? AND c.lc<?" : "", r = this.all(`SELECT c.id,c.name,c.color,c.nat,c.wins,COUNT(p.id) m,COALESCE(SUM(p.lv),0) lv FROM clans c JOIN players p ON p.clan=c.id ${W} GROUP BY c.id ORDER BY m DESC LIMIT 60`,...(q ? [q,q+"\uffff"] : [])); if (!q) this.cl = {t:Date.now(),r}; this.send(p,{t:"clans",q:String(m.q||""),r}); }
  on_cnew(p,m){ let n = clean(m.name,20); if (n.length < 3 || /^clan ia/i.test(n) || !this.allow("k"+p,5,36e5)) return this.send(p,{t:"cerr",m:"Nom de clan refusé."}); if (m.auto && this.me(p).clan) return; if (this.one("SELECT 1 FROM clans WHERE lc=?",n.toLowerCase())){ if (!m.auto) return this.send(p,{t:"cerr",m:"Ce nom de clan est déjà pris."}); const b = n.slice(0,16); let k = 2; while (this.one("SELECT 1 FROM clans WHERE lc=?",(b+" "+k).toLowerCase())) k++; n = b+" "+k; }
    const old = this.me(p).clan; if (old) this.quit(p,old); const s = this.slot(), c = (this.cl = null, this).one("INSERT INTO clans(name,lc,color,nat,chief,lg,slot,ts) VALUES(?,?,?,?,?,?,?,?) RETURNING id",n,n.toLowerCase(),/^#[0-9a-f]{6}$/i.test(m.color) ? m.color : "#19b6ff",this.me(p).nat,p,s[0],s[1],this.now()).id, L = this.league(s[0]); L.sl[s[1]] = c; L.st[s[1]] = [0,0,0,0,0,0]; L.res[s[1]] = []; this.saveLeague(L); this.enter(p,c); this.news(L,c); }
  on_cjoin(p,m){ const c = int(m.id,0,1e12), r = this.one("SELECT id FROM clans WHERE id=?",c); if (!r) return this.send(p,{t:"cerr",m:"Ce clan n'existe plus."}); const cur = this.me(p).clan; if (cur === c) return; if (this.members(c).length >= BOTS) return this.send(p,{t:"cerr",m:"Ce clan est complet."}); if (cur) this.quit(p,cur); this.enter(p,c); }
  enter(p,c){ (this.cl = null, this).q.exec("UPDATE players SET clan=? WHERE id=?",c,p); const b = this.today1(c); if (b) this.seat(b,p,c); const n = this.me(p).name; this.sys(c,n+" rejoint le clan."); this.state(p); this.cast(c,{t:"clan",clan:this.clan(c)},p); if (b) this.push(b); }
  state(p){ const c = this.me(p).clan; this.send(p,{t:"st",clan:this.clan(c),champ:this.champ(c),chat:c ? this.all("SELECT id,p,n,m,ts FROM msgs WHERE clan=? ORDER BY id DESC LIMIT 60",c).reverse() : []}); }
  quit(p,c){ const b = this.today1(c); if (b){ const x = this.mine(p,c); if (x){ x.x.p = 0; x.x.l = 1; x.x.n = ""; b.dirty = true; } } const n = this.one("SELECT name FROM players WHERE id=?",p).name; (this.cl = null, this).q.exec("UPDATE players SET clan=0 WHERE id=?",p); const M = this.members(c); if (!M.length){ if (b) this.save(b); const r = this.one("SELECT lg,slot FROM clans WHERE id=?",c), L = this.league(r.lg); L.sl[r.slot] = 0; this.saveLeague(L); (this.cl = null, this).q.exec("DELETE FROM clans WHERE id=?",c); this.q.exec("DELETE FROM msgs WHERE clan=?",c); this.news(L,c); return; }
    const r = this.one("SELECT chief FROM clans WHERE id=?",c); if (r.chief === p) this.q.exec("UPDATE clans SET chief=? WHERE id=?",M[0].id,c); this.sys(c,n+" quitte le clan."); this.cast(c,{t:"clan",clan:this.clan(c)}); if (b) this.push(b); }
  on_cleave(p){ const c = this.me(p).clan; if (c){ this.quit(p,c); this.state(p); } }
  on_ckick(p,m){ const c = this.me(p).clan, b = int(m.id,0,1e12), r = c && this.one("SELECT chief FROM clans WHERE id=?",c); if (!r || r.chief !== p || b === p || this.me(b)?.clan !== c) return; this.quit(b,c); this.send(b,{t:"kick"}); this.state(b); }
  news(L,no){ for (const c of L.sl) if (c && c !== no) for (const x of this.members(c)) if (this.on.has(x.id)) this.send(x.id,{t:"ch",champ:this.champ(c)}); }
  sys(c,m){ this.msg(c,0,"",m); }
  msg(c,p,n,m){ const r = this.one("INSERT INTO msgs(clan,p,n,m,ts) VALUES(?,?,?,?,?) RETURNING id,p,n,m,ts",c,p,n,m,this.now()); if (r.id%20 === 0) this.q.exec("DELETE FROM msgs WHERE clan=? AND id<(SELECT MIN(id) FROM (SELECT id FROM msgs WHERE clan=? ORDER BY id DESC LIMIT 80))",c,c); this.cast(c,{t:"msg",...r}); }
  on_chat(p,m){ const x = this.me(p), s = String(m.m||"").replace(/[\u0000-\u001f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g," ").trim().slice(0,140); if (!s || !x.clan) return; if (!this.allow("t"+p,6,1e4)) return this.send(p,{t:"err",m:"Doucement, un message à la fois."}); this.msg(x.clan,p,x.name,s); }

  /* ---------- championnat ---------- */
  league(id){ let L = this.lg.get(id); if (!L){ const r = this.one("SELECT j FROM leagues WHERE id=?",id); L = r ? JSON.parse(r.j) : null; if (L) this.lg.set(id,L); } return L; }
  saveLeague(L){ this.lg.set(L.id,L); this.q.exec("INSERT INTO leagues VALUES(?,?) ON CONFLICT(id) DO UPDATE SET j=excluded.j",L.id,JSON.stringify(L)); }
  blank(id){ return {id,sl:Array(14).fill(0),st:Array.from({length:14},() => [0,0,0,0,0,0]),res:Array.from({length:14},() => []),last:null,prev:null}; }
  slot(){ for (const r of this.all("SELECT id FROM leagues ORDER BY id")){ const L = this.league(r.id), t = this.today(), fx = this.fx(L.id,t)[this.round(t)-1]; /* de préférence face à un vrai clan */
      let f = []; for (let i=0;i<14;i++) if (!L.sl[i]){ const p = fx.find(x => x.includes(i)), o = p[0] === i ? p[1] : p[0]; f.push([L.sl[o] ? 0 : 1,i]); } if (f.length){ f.sort((a,b) => a[0]-b[0]||a[1]-b[1]); return [L.id,f[0][1]]; } }
    const id = (this.one("SELECT MAX(id) m FROM leagues").m||0)+1; this.saveLeague(this.blank(id)); return [id,0]; }
  fx(id,d){ const s = this.season(d), k = id+"|"+s; if (this.fxk !== k){ this.fxk = k; this.fxv = fixtures("L"+k); } return this.fxv; }
  team(L,i){ const c = L.sl[i] && this.one("SELECT name,color FROM clans WHERE id=?",L.sl[i]), a = AI[i]; return c ? {n:c.name,i:ini(c.name),c:c.color,k:"i-skull",r:89,h:L.sl[i]} : {n:"Clan IA "+String(i+1).padStart(2,"0"),i:String(i+1).padStart(2,"0"),c:a[0],k:a[1],r:a[2],h:0}; }
  table(L){ return [...Array(14).keys()].sort((a,b) => L.st[b][4]-L.st[a][4]||L.st[b][1]-L.st[a][1]||L.st[b][5]-L.st[a][5]||a-b); }
  champ(c){ if (!c) return null; const r = this.one("SELECT lg,slot FROM clans WHERE id=?",c), L = this.league(r.lg), d = this.today(); return {s:this.season(d),r:this.round(d),me:r.slot,tm:L.sl.map((x,i) => this.team(L,i)),fx:this.fx(L.id,d),st:L.st,last:L.last,res:L.res[r.slot],fin:L.fin ? L.fin[r.slot] : null,prev:L.prev}; }
  async roll(){ const t = this.today(); if (this.done < t-1){ for (let d = Math.max(this.done+1,t-60); d < t; d++) this.close(d); this.done = t-1; this.meta("done",t-1); this.q.exec("DELETE FROM battles WHERE day<?",t-1); this.q.exec("DELETE FROM gifts WHERE day<? AND got=1",t-1); this.bt.clear(); this.hc.clear(); for (const p of this.on.keys()) this.state(p); for (const [p,ws] of this.on){ const a = ws.deserializeAttachment(); if (a && a.w) this.on_w(p,{on:1},ws,a); } }
    if (this.alarmAt !== t){ this.alarmAt = t; await this.ctx.storage.setAlarm(at(t+1,0,0)+1500-this.off); } }
  async alarm(){ this.alarmAt = 0; await this.roll(); }
  close(d){ for (const {id} of this.all("SELECT id FROM leagues")){ const L = this.league(id), R = this.round(d), out = []; if (R === 1){ /* nouvelle saison */ L.st = L.st.map(() => [0,0,0,0,0,0]); L.res = L.res.map(() => []); }
      L.fin = Array(14).fill(null);
      for (const [a,b] of this.fx(id,d)[R-1]){ let sa, sb, sec = null, z = null, tot = [0,0]; if (L.sl[a] || L.sl[b]){ const B = this.battle(L,a,b,d); this.sim(B,at(d+1,0,0)); z = []; sec = [0,0]; for (let i=0;i<LINES;i++){ const x = this.sec(B,0,i), y = this.sec(B,1,i); z.push(x > y ? 1 : y > x ? -1 : 0); if (x > y) sec[0]++; else if (y > x) sec[1]++; tot[0] += x; tot[1] += y; } const n = sec[0]+sec[1]; sa = n ? Math.round(sec[0]/n*6000) : 3000; sb = 6000-sa; }
        else { const ra = AI[a][2]+2, rb = AI[b][2]; if (Math.random() < .18) sa = sb = Math.round(rnd(1700,2600)); else { const w = Math.round(rnd(2600,3400)), l = Math.max(700,Math.round(w*rnd(.32,.82)-Math.abs(ra-rb)*28)); [sa,sb] = Math.random() < 1/(1+Math.exp((rb-ra)/5)) ? [w,l] : [l,w]; } }
        const A = L.st[a], B2 = L.st[b]; A[0]++; B2[0]++; A[5] += sa-sb; B2[5] += sb-sa; if (sa > sb){ A[1]++; A[4] += 3; B2[3]++; } else if (sb > sa){ B2[1]++; B2[4] += 3; A[3]++; } else { A[2]++; B2[2]++; A[4]++; B2[4]++; }
        out.push([a,b,sa,sb]); for (const [s,o,f,g,h] of [[a,b,sa,sb,1],[b,a,sb,sa,0]]){ L.res[s].push([R,o,h,f,g]); if (L.sl[s]){ if (f > g) this.q.exec("UPDATE clans SET wins=wins+1 WHERE id=?",L.sl[s]); L.fin[s] = {k:this.season(d)+"-"+R,s:this.season(d),r:R,o,h,f,g,sec:h ? sec : [sec[1],sec[0]],z:h ? z : z.map(v => -v),tot:h ? tot : [tot[1],tot[0]]}; } } }
      const T = this.table(L); L.fin.forEach((f,i) => { if (f){ f.pl = T.indexOf(i)+1; f.pts = L.st[i][4]; } }); L.last = out; if (R === 26) L.prev = {s:this.season(d),win:this.team(L,T[0]).n}; this.saveLeague(L); }
    if (this.round(d) === 26) for (const {id} of this.all("SELECT id FROM leagues")){ const L = this.league(id); L.st = L.st.map(() => [0,0,0,0,0,0]); L.res = L.res.map(() => []); this.saveLeague(L); } }

  /* ---------- batailles ---------- */
  battle(L,a,b,d){ const id = L.id+":"+d+":"+a+"-"+b; let B = this.bt.get(id); if (B) return B; const r = this.one("SELECT j FROM battles WHERE id=?",id); if (r){ B = JSON.parse(r.j); this.bt.set(id,B); return B; }
    B = {id,lg:L.id,d,s:[a,b],ls:0,h:[Array(LINES).fill(0),Array(LINES).fill(0)],u:[0,1].map(() => { const ic = mix(ICONS.slice()); return Array.from({length:BOTS},(_,i) => ({p:0,n:"",l:1,c:ic[i],d:0,s:1+ri(3),m:MULTS[ri(8)],b:0})); })};
    B.u.forEach(U => mix([...Array(BOTS).keys()]).forEach((k,i) => U[i].k = k+1)); /* numéro de recrue */ this.bt.set(id,B); for (const s of [0,1]) if (L.sl[B.s[s]]) for (const m of mix(this.members(L.sl[B.s[s]]))) this.seat(B,m.id,L.sl[B.s[s]]); this.save(B); return B; }
  today1(c){ const r = this.one("SELECT lg,slot FROM clans WHERE id=?",c); if (!r) return null; const L = this.league(r.lg), d = this.today(), p = this.fx(L.id,d)[this.round(d)-1].find(x => x.includes(r.slot)); return this.battle(L,p[0],p[1],d); }
  side(B,c){ const L = this.league(B.lg); return L.sl[B.s[0]] === c ? 0 : L.sl[B.s[1]] === c ? 1 : -1; }
  /* un nouveau joueur part de 0 : les points de la recrue remplacée restent au clan, sur sa ligne */
  seat(B,p,c){ if (B.d === this.today()) this.sim(B,this.now()); const s = this.side(B,c); if (s < 0 || B.u[s].some(x => x.p === p)) return; const f = B.u[s].map((x,i) => x.p ? -1 : i).filter(i => i >= 0); if (!f.length) return; const m = this.me(p), k = f[ri(f.length)], x = B.u[s][k]; B.h[s][k>>1] += x.d; x.d = 0; x.p = p; x.n = m.name; x.l = m.lv; x.s = 3; x.m = 1; B.dirty = true; }
  /* ma place dans la bataille du jour, gardée en mémoire */
  here(p){ let h = this.hc.get(p); if (h && h.b.d === this.today() && h.x.p === p && this.bt.get(h.b.id) === h.b) return h; h = this.mine(p,this.me(p).clan); if (h) this.hc.set(p,h); return h; }
  mine(p,c){ if (!c) return null; const b = this.today1(c); if (!b) return null; const s = this.side(b,c); if (s < 0) return null; const i = b.u[s].findIndex(x => x.p === p); return i < 0 ? null : {b,s,i,x:b.u[s][i]}; }
  sec(B,s,i){ return B.u[s][2*i].d+B.u[s][2*i+1].d+B.h[s][i]; }
  save(B){ const {dirty,ev,ch,full,wl,...o} = B; this.q.exec("INSERT INTO battles VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET j=excluded.j",B.id,B.d,JSON.stringify(o)); B.dirty = false; }
  flushAll(){ for (const B of this.bt.values()) if (B.dirty) this.save(B); }
  ep(B,s){ const L = this.league(B.lg); return L.sl[B.s[s]] ? .168 : .168*Math.min(1.05,AI[B.s[s]][2]/89); }
  /* les recrues se battent : seconde par seconde en direct, en accéléré quand personne ne regarde */
  sim(B,to){ const st = at(B.d,18,30), end = Math.min(to,at(B.d+1,0,0)); let from = Math.max(B.ls||0,st), n = Math.floor((end-from)/1000); if (n <= 0) return; B.ls = from+n*1000; B.dirty = true; const ev = B.ev || (B.ev = []);
    const soft = (s,i) => !B.u[s][i&~1].p && !B.u[s][i|1].p && (B.u[1-s][i&~1].p || B.u[1-s][i|1].p);
    if (n > 40){ for (const s of [0,1]) B.u[s].forEach((x,i) => { if (x.p) return; const mean = n*this.ep(B,s)*.14*.62, k = Math.max(0,Math.round(mean+Math.sqrt(mean)*(Math.random()+Math.random()+Math.random()-1.5)*2)); let d = k*150*x.l*x.m; if (soft(s,i)) d = Math.max(k*10,Math.round(d/20)); x.d += Math.round(d/10)*10; x.s = ri(4); }); for (const s of [0,1]) B.u[s].forEach(x => { if (x.p) x.s = Math.max(0,x.s-Math.floor(n/240)); }); B.full = true; return; }
    for (let q=0;q<n;q++) for (const s of [0,1]) for (let i=0;i<BOTS;i++){ const x = B.u[s][i]; if (x.p || Math.random() > this.ep(B,s)*(x.b > this.now() ? 2 : 1)) continue; const r = Math.random(); if (r < .14){ const ti = (i&~1)+ri(2), t = B.u[1-s][ti]; let d = 10*x.l*x.m*(8+ri(15)); if (soft(s,i)) d = Math.max(10,Math.round(d/20)*10); const k = Math.random()*3 < t.s; if (k) t.s--; else x.d += d; this.mark(B,1-s,ti); this.mark(B,s,i); if (q > n-4) ev.push([s,i,ti,d,k ? 1 : 0]); } else if (r < .21 && x.s < 3){ x.s++; this.mark(B,s,i); } } }
  mark(B,s,i){ (B.ch || (B.ch = new Set())).add(s*BOTS+i); B.dirty = true; }
  view(B){ return B.u.map(U => U.map(x => [x.p,x.n,x.l,x.c,x.d,x.s,x.k])); }
  push(B){ B.full = false; B.ch = null; B.ev = []; const tx = this.body(B); for (const [p,a] of this.wt) if (a.b === B.id && this.on.has(p)) this.snap(p,B,a.s,tx); }
  body(B){ return JSON.stringify({t:"bt",id:B.id,live:this.live() ? 1 : 0,u:this.view(B),h:B.h,now:this.now(),f:this.f}).slice(0,-1); }
  snap(p,B,s,tx){ this.send(p,(tx || this.body(B))+',"s":'+s+',"ack":'+((B.ack||{})[p]||0)+"}"); }
  on_w(p,m,ws,a){ if (!m.on){ const B = this.bt.get(a.b); a.w = 0; this.wt.delete(p); ws.serializeAttachment(a); if (B && B.dirty) this.save(B); return; } const c = this.me(p).clan, b = c && this.today1(c); if (!b) return; const s = this.side(b,c); this.seat(b,p,c); if (this.live()) this.sim(b,this.now()); a.w = 1; a.b = b.id; a.s = s; this.wt.set(p,{b:b.id,s}); ws.serializeAttachment(a); this.snap(p,b,s); this.wake(); }
  wake(){ if (!this.timer) this.timer = setInterval(() => this.tick(),1000); }
  async tick(){ await this.roll(); const W = new Map(); let n = 0; for (const [p,a] of this.wt){ if (!this.on.has(p)){ this.wt.delete(p); continue; } n++; (W.get(a.b) || W.set(a.b,[]).get(a.b)).push(p); } /* plus il y a de monde, plus les tirs sont envoyés groupés */ this.f = int(n*1.2,600,5000); if (!W.size){ clearInterval(this.timer); this.timer = 0; this.flushAll(); return; }
    this.n = (this.n||0)+1; const live = this.live(); for (const [id,P] of W){ let B = this.bt.get(id); if (!B){ const r = this.one("SELECT j FROM battles WHERE id=?",id); if (!r) continue; B = JSON.parse(r.j); this.bt.set(id,B); } if (B.d !== this.today()) continue; if (live) this.sim(B,this.now()); if (B.wl !== live){ B.wl = live; B.full = true; } if (B.full){ this.push(B); } else if (B.ch || (B.ev && B.ev.length)){ const c = [...(B.ch||[])].map(k => { const s = k >= BOTS ? 1 : 0, x = B.u[s][k%BOTS]; return [s,k%BOTS,x.d,x.s,x.l]; }), e = (B.ev||[]).slice(-14); B.ch = null; B.ev = []; const tx = JSON.stringify({t:"tk",c,e,h:B.h,f:this.f}).slice(0,-1)+',"ack":'; for (const p of P) this.send(p,tx+((B.ack||{})[p]||0)+"}"); } }
    if (this.n%60 === 0) this.flushAll(); }
  /* tir d'un vrai joueur : d points, sur la place ti ; k = bouclier cassé */
  on_hit(p,m){ if (!this.live()) return; const x = this.here(p); if (!x) return; const {b,s} = x, q = int(m.q,0,1e15), A = b.ack || (b.ack = {}); if (q <= (A[p]||0)) return; A[p] = q; this.mark(b,s,x.i); if (!this.allow("h"+p,60,1e4)) return; const ln = int(m.l,0,LINES-1), ti = int(m.ti,0,BOTS-1), t = b.u[1-s][ti];
    if (m.k){ if (t.s > 0) t.s--; this.mark(b,1-s,ti); b.ev = b.ev || []; b.ev.push([s,x.i,ti,0,1]); return; }
    const d = Math.floor(int(m.d,0,2e4*x.x.l*Math.ceil(this.f/600))/10)*10; if (d <= 0) return; if (ln === x.i>>1) x.x.d += d; else b.h[s][ln] += d; this.mark(b,s,x.i); (b.ev || (b.ev = [])).push([s,x.i,m.ti === undefined || m.ti < 0 ? -1 : ti,d,0]); }
  on_sh(p,m){ const x = this.here(p); if (x){ x.x.s = int(m.n,0,3); this.mark(x.b,x.s,x.i); } }
  on_help(p,m){ if (!this.live() || !this.allow("e"+p,20,6e4)) return; const x = this.here(p); if (!x) return; const i = int(m.i,0,BOTS-1), u = x.b.u[x.s][i], mu = [1,2,5,10,25,50,100].includes(m.m) ? m.m : 1; if (m.k === "money") u.s = Math.min(3,u.s+1); else if (m.k === "energy") u.b = this.now()+3e5; else u.d += 150*x.x.l*mu; this.mark(x.b,x.s,i); if (u.p) this.send(u.p,{t:"helped",n:x.x.n,k:m.k,v:150*x.x.l*mu}); }
  /* essais locaux seulement (jamais activé en ligne) */
  async dev(u){ if (!this.env.DEV) return new Response("",{status:404}); if (u.searchParams.has("at")){ const [d,h,mi] = u.searchParams.get("at").split(":").map(Number); this.off = at(dayOf(Date.now())+d,h,mi)-Date.now(); this.alarmAt = 0; await this.roll(); } return Response.json({now:this.now(),day:this.today(),r:this.round(this.today()),s:this.season(this.today()),live:this.live(),n:this.one("SELECT COUNT(*) n FROM players").n,c:this.all("SELECT * FROM clans")}); }
}
