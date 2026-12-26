/* Shadow War : serveur de jeu (Cloudflare Worker + Durable Object, offre gratuite).
   Un seul monde : comptes, amis, clans, chat, championnat et batailles en direct. */
import { DurableObject } from "cloudflare:workers";
import { ECO } from "./eco.js";
import { coupe } from "./coupe.js";
const BOTS = 22, LINES = 11, ICONS = ["i-tank","i-heli","i-tank","i-cannon","i-mlrs","i-heli","i-drone","i-apc","i-apc","i-drone","i-heli","i-tank","i-tank","i-mlrs","i-apc","i-drone","i-apc","i-cannon","i-drone","i-heli","i-tank","i-tank"];
const AI = [["#9aa7b8","i-skull",86],["#c0c8d4","i-swords",84],["#e01e2b","i-flag",87],["#7fd8ff","i-shield",85],["#ffc233","i-skull",93],["#ff7a1a","i-bunker",82],["#b388ff","i-target",88],["#8e6cc8","i-building",90],["#ffe600","i-bolt",91],["#2fe07a","i-raid",81],["#ff5560","i-swords",83],["#4dd0e1","i-shield",92],["#ff1744","i-flag",88],["#8bc34a","i-target",86]];
const ABC = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const SKIN = {rouge:60,camo:60,neon:80,or:120,phenix:150}; /* dos de cartes, en or */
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
const week = d => Math.floor((d+3)/7); /* semaine : du lundi au dimanche, heure de Paris */
const offs = ts => { const p = parts(ts); return Date.UTC(p.year,p.month-1,p.day,p.hour,p.minute,p.second) - Math.floor(ts/1000)*1000; };
const dayOf = ts => Math.floor((ts+offs(ts))/864e5);
const at = (day,h,m) => { const w = day*864e5+(h*60+m)*6e4; let t = w-offs(w); return w-offs(t); };
/* 26 journées aller-retour, dans une saison de 28 jours (2 jours de repos à la fin) */
function fixtures(seed){ const r = seeded(seed); let a = mix([...Array(14).keys()],r); const out = []; for (let k=0;k<13;k++){ const p = []; for (let i=0;i<7;i++) p.push(k%2 ? [a[13-i],a[i]] : [a[i],a[13-i]]); out.push(p); a = [a[0],a[13],...a.slice(1,13)]; } return out.concat(out.map(p => p.map(x => [x[1],x[0]]))); }

/* les fichiers du jeu sont chez Cloudflare (assets) : le serveur ne reçoit que le reste */
/* photos de profil : lues une fois chez le serveur, le reste vient du cache */
async function photo(u, env, world, ctx){ const k = new Request(new URL(u.pathname,env.GAME)); let r = await caches.default.match(k); if (!r){ r = await world(); if (!r.ok) return new Response(null,{status:404,headers:{"cache-control":"no-store"}}); const c = new Response(r.clone().body,r); c.headers.set("cache-control","public, max-age=86400"); ctx.waitUntil(caches.default.put(k,c)); }
  return new Response(r.body,{headers:{"content-type":"image/jpeg","cache-control":"public, max-age=604800, immutable","access-control-allow-origin":"*","x-content-type-options":"nosniff"}}); }
export default { async fetch(req, env, ctx){
  const u = new URL(req.url), o = req.headers.get("Origin"), ok = env.DEV || [env.GAME,env.OLD,env.SELF].some(x => new URL(x).origin === o), world = () => env.WORLD.getByName("monde",{locationHint:"weur"}).fetch(req);
  if (u.pathname === "/config") return Response.json({g:!!env.GOOGLE_ID,a:!!env.APPLE_ID},{headers:{"access-control-allow-origin":ok && o || new URL(env.GAME).origin,vary:"Origin","cache-control":"max-age=300"}});
  if (u.pathname === "/ws"){ if (req.headers.get("Upgrade") !== "websocket") return new Response("websocket", {status:426}); return ok ? world() : new Response("origine refusée", {status:403}); }
  if (/^\/a\/\d+-\d+\.jpg$/.test(u.pathname) && req.method === "GET") return photo(u,env,world,ctx);
  if (u.pathname.startsWith("/auth/") || (env.DEV && u.pathname.startsWith("/dev/"))) return world();
  if (u.hostname.replace("www.","") === new URL(env.GAME).hostname) return Response.redirect(env.GAME,302);
  return u.pathname === "/" ? new Response("Shadow War : serveur en ligne", {headers:{"content-type":"text/plain; charset=utf-8"}}) : new Response("introuvable", {status:404}); } };

export class World extends DurableObject {
  constructor(ctx, env){ super(ctx, env); this.q = ctx.storage.sql; this.off = 0; this.bt = new Map(); this.lg = new Map(); this.on = new Map(); this.rate = new Map(); this.wt = new Map(); this.hc = new Map(); this.f = 600; this.timer = 0; this.ec = new Map(); this.ft = 0; this.cms = new Map();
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
    CREATE TABLE IF NOT EXISTS clanm(c INTEGER PRIMARY KEY,j TEXT);
    CREATE TABLE IF NOT EXISTS eco(p INTEGER PRIMARY KEY,j TEXT);
    CREATE TABLE IF NOT EXISTS pics(p INTEGER PRIMARY KEY,v INTEGER,d BLOB,ban INTEGER DEFAULT 0); CREATE TABLE IF NOT EXISTS reports(p INTEGER,a INTEGER,PRIMARY KEY(p,a)) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS wdiv(id INTEGER PRIMARY KEY,j TEXT); CREATE TABLE IF NOT EXISTS wmsgs(id INTEGER PRIMARY KEY AUTOINCREMENT,dv INTEGER,p INTEGER,n TEXT,cn TEXT,co TEXT,m TEXT,ts INTEGER); CREATE INDEX IF NOT EXISTS wm_d ON wmsgs(dv,id);
    CREATE TABLE IF NOT EXISTS wrep(m INTEGER,a INTEGER,PRIMARY KEY(m,a)) WITHOUT ROWID; CREATE TABLE IF NOT EXISTS wmute(p INTEGER PRIMARY KEY,u INTEGER); CREATE TABLE IF NOT EXISTS wblk(a INTEGER,b INTEGER,PRIMARY KEY(a,b)) WITHOUT ROWID;`);
    if (!this.all("SELECT name FROM pragma_table_info('clans')").some(x => x.name === "wcr")){ this.q.exec("ALTER TABLE clans ADD COLUMN wcr INTEGER DEFAULT 0"); this.q.exec("ALTER TABLE clans ADD COLUMN wfr INTEGER DEFAULT 0"); }
    if (!this.all("SELECT name FROM pragma_table_info('players')").some(x => x.name === "av")) this.q.exec("ALTER TABLE players ADD COLUMN av INTEGER DEFAULT 0");
    /* saison remise à zéro : une seule fois par numéro ; bk = point de retour Cloudflare (30 jours) */
    if (this.meta("ep") < EP){ const had = this.one("SELECT COUNT(*) n FROM players").n; this.ctx.getWebSockets().forEach(w => { w.serializeAttachment({}); try { w.close(1012,"nouvelle saison"); } catch(e){} }); for (const t of ["players","tokens","ext","clans","rel","gifts","msgs","leagues","battles","saves","login","pics","reports","eco","clanm","wdiv","wmsgs","wrep","wmute","wblk","meta"]) this.q.exec("DELETE FROM "+t); this.meta("ep",EP); if (had) this.meta("bk",bk); }
    this.d0 = this.meta("d0"); this.done = this.meta("done"); if (!this.d0){ this.d0 = dayOf(this.now()); this.done = this.d0-1; this.meta("d0",this.d0); this.meta("done",this.done); } this.wcInit(); }
  now(){ return Date.now()+this.off; }
  one(s,...a){ return this.q.exec(s,...a).toArray()[0]; } all(s,...a){ return this.q.exec(s,...a).toArray(); }
  meta(k,v){ if (v === undefined){ const r = this.one("SELECT v FROM meta WHERE k=?",k); return r ? r.v : 0; } this.q.exec("INSERT INTO meta VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v",k,v); }
  /* heure de Paris : calculée une fois par jour */
  clock(){ const n = this.now(); let k = this.ck; if (!k || n < k.a || n >= k.b){ const d = dayOf(n); k = this.ck = {d,a:at(d,0,0),b:at(d+1,0,0),l:at(d,18,30)}; } return k; }
  today(){ return this.clock().d; } season(d){ return Math.floor((d-this.d0)/ECO.SEASON)+1; } round(d){ return (d-this.d0)%ECO.SEASON+1; } /* 27 et 28 : pas de match */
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
  bye(ws){ const a = ws.deserializeAttachment(); if (!a || !a.p || this.on.get(a.p) !== ws) return; this.keep(a.p); this.on.delete(a.p); this.q.exec("UPDATE players SET ts=? WHERE id=?",this.now(),a.p); this.wt.delete(a.p); this.presence(a.p,0); }
  presence(p,on){ this.tell(p,{t:"on",id:p,on}); }
  tell(p,o){ const m = JSON.stringify(o); const c = this.one("SELECT clan FROM players WHERE id=?",p), s = new Set(this.all("SELECT b FROM rel WHERE a=? AND s='f'",p).map(r => r.b)); if (c && c.clan) this.members(c.clan).forEach(x => s.add(x.id)); s.delete(p); for (const x of s) this.send(x,m); }
  /* pseudo déjà pris ? un compte abandonné avant d'avoir choisi un clan libère le sien */
  taken(n){ const r = this.one("SELECT id,clan FROM players WHERE lc=?",n.toLowerCase()); if (!r) return false; if (r.clan || this.on.has(r.id) || this.one("SELECT 1 FROM saves WHERE p=?",r.id) || this.one("SELECT 1 FROM ext WHERE p=?",r.id)) return true; this.wipe(r.id); return false; }
  name(ws,a,m){ if (!this.allow("k"+a.ip,120,6e5)) return this.send(ws,{t:"err",m:"Trop d'essais, attends quelques minutes."}); const n = clean(m.n,16); this.send(ws,{t:"name",ok:n.length >= 3 && !this.taken(n) ? 1 : 0}); }
  async mkToken(p){ const t = secret(); this.q.exec("INSERT INTO tokens VALUES(?,?)",await sha(t),p); return t; }
  async hi(ws,a,m){ let p = 0, tok = null; if (typeof m.token === "string" && m.token){ const r = this.one("SELECT p FROM tokens WHERE h=?",await sha(m.token)); if (!r) return this.send(ws,{t:"notoken"}); p = r.p; }
    else { const n = clean(m.n,16); if (n.length < 3) return; if (m.ep !== EP) return this.send(ws,{t:"err",m:"Nouvelle version : ferme le jeu puis rouvre-le."}); if (this.taken(n)) return this.send(ws,{t:"taken"}); if (!this.allow("n"+a.ip,100,36e5)) return this.send(ws,{t:"err",m:"Trop de nouveaux comptes depuis ce réseau, réessaie plus tard."});
      let c; do c = code(6); while (this.one("SELECT 1 FROM players WHERE code=?",c)); p = this.one("INSERT INTO players(code,name,lc,nat,lv,clan,ts) VALUES(?,?,?,?,?,0,?) RETURNING id",c,n,n.toLowerCase(),/^[a-z]{2}$/.test(m.nat) ? m.nat : "fr",1,this.now()).id; tok = await this.mkToken(p); const l = m.ls && this.one("SELECT s,sub FROM login WHERE s=? AND p=0 AND code='ok' AND sub IS NOT NULL",String(m.ls)); if (l){ this.q.exec("INSERT OR IGNORE INTO ext VALUES(?,?)",l.sub,p); this.q.exec("DELETE FROM login WHERE s=?",l.s); } }
    const old = this.on.get(p); if (old && old !== ws){ this.send(old,{t:"dup"}); old.serializeAttachment({}); try { old.close(4001,"ailleurs"); } catch(e){} }
    a.p = p; a.w = 0; this.wt.delete(p); ws.serializeAttachment(a); this.on.set(p,ws);
    const s = this.one("SELECT rev,d FROM saves WHERE p=?",p), w = this.w(p), me = this.me(p), nt = w.nt; ECO.touch(w,this.x(p,w,{})); if (nt.length){ w.nt = []; this.touch(w); }
    if (m.v !== 2) this.send(ws,{t:"err",m:"Nouvelle version : ferme le jeu puis rouvre-le."});
    this.send(ws,{t:"in",now:this.now(),token:tok||undefined,me,save:s && s.rev > int(m.rev,0,1e15) ? s : undefined,cfg:{g:!!this.env.GOOGLE_ID,a:!!this.env.APPLE_ID},clan:this.clan(me.clan),champ:this.champ(me.clan),fr:this.friends(p),w:this.wv(p,w),wr:w.r,nt,chat:me.clan ? this.all("SELECT id,p,n,m,ts FROM msgs WHERE clan=? ORDER BY id DESC LIMIT 60",me.clan).reverse() : []}); this.wcTo(p);
    this.presence(p,1); }
  me(p){ const r = this.one("SELECT id,code,name,nat,lv,clan,av FROM players WHERE id=?",p); r.link = this.all("SELECT k FROM ext WHERE p=?",p).map(x => x.k[0]).join(""); return r; }
  level(p,lv){ const r = this.one("SELECT lv,clan FROM players WHERE id=?",p); if (r.lv === lv) return; this.q.exec("UPDATE players SET lv=? WHERE id=?",lv,p); const b = this.mine(p,r.clan); if (b){ b.x.l = lv; this.mark(b.b,b.s,b.i); } const z = this.wcHere(p); if (z){ z.x.l = lv; this.mark(z.b,z.s,z.i); } }

  /* ---------- portefeuille : énergie, or, argent, niveau, bâtiments, Pass ----------
     Tirages, gains et dépenses sont calculés ici, jamais sur le téléphone. Un tirage et son gain sont
     enregistrés ensemble, avec les points de la bataille ; le numéro n évite de facturer deux fois. */
  w(p){ let e = this.ec.get(p); if (e) return e.w; const r = this.one("SELECT j FROM eco WHERE p=?",p); let w; if (r) w = JSON.parse(r.j); else { w = this.first(p); } ECO.up(w); e = {w,d:!r}; this.ec.set(p,e); if (!r) this.later(); return w; }
  /* premier passage : le compte garde ce qu'il avait avant que le serveur tienne les comptes */
  first(p){ const w = ECO.fresh(this.now()), v = this.one("SELECT d FROM saves WHERE p=?",p); let s = null; if (v) try { s = JSON.parse(v.d).s; } catch(e){} if (s){ const b = s.buildings||{}; w.lv = int(this.one("SELECT lv FROM players WHERE id=?",p).lv,1,9999); w.mo = int(s.money,0,1e9); w.go = int(s.gold,0,1e7); w.en = int(s.energy,0,1e6); w.b = ["b1","b2","b3"].map(k => int(b[k],0,3)); w.cy = int(s.rebuildCycle,0,1e4); w.pv = int(s.passVersion,0,2); w.ps = this.season(this.today()); w.st = {dr:int(s.draws,0,1e12),hi:int(s.hits,0,1e12),gi:int(s.giftsSent,0,1e12),dm:int(s.totalDmg,0,1e15)}; for (const k in SKIN) if (s.skins && s.skins[k]) w.sk[k] = 1; if (s.daily) w.dl = {i:int(s.daily.i,0,6),d:s.daily.last === new Date(this.today()*864e5).toISOString().slice(0,10) ? this.today() : 0}; }
    w.gf = this.one("SELECT COUNT(*) n FROM gifts WHERE b=? AND got=0",p).n; if (w.gf) this.q.exec("UPDATE gifts SET got=1 WHERE b=?",p); return w; }
  touch(w){ for (const e of this.ec.values()) if (e.w === w){ e.d = 1; break; } this.later(); }
  dirty(p){ const e = this.ec.get(p); if (e) e.d = 1; this.later(); }
  later(){ if (!this.ft) this.ft = setTimeout(() => { this.ft = 0; this.flushAll(); },8000); }
  keep(p){ const e = this.ec.get(p); if (e && e.d) this.flushAll(); }
  wv(p,w,cu = this.wcOn(p)){ const h = cu ? this.wcHere(p) : this.here(p); return ECO.view(w,{now:this.now(),day:this.today(),sd:this.round(this.today())},h ? h.x.s : undefined); }
  wsend(p,o){ if (this.on.has(p)) this.send(p,{t:"w",w:this.wv(p,this.w(p)),...o}); }
  /* ce que la partie sait d'un joueur, pour le moteur d'économie */
  x(p,w,m,d = this.today()){ const cu = m.cu ? this.wcHere(p) : null, h = cu || this.here(p), /* le match du jour est ouvert dès sa création : les points joués en préparation comptent */ live = !!h && !h.b.end, T = this, c = () => this.me(p).clan, ln = int(m.l,0,LINES-1); let ti = int(m.ti,0,BOTS-1); if (ti>>1 !== ln) ti = 2*ln+(h ? h.x.i&1 : 0);
    const X = {now:this.now(),day:d,ss:this.season(d),sd:this.round(d),rnd:Math.random,live,aid:!!h && ln !== h.i>>1,skin:id => Object.hasOwn(SKIN,id) && SKIN[id],
      shield(){ const t = h.b.u[1-h.s][ti]; if (t.s < 1) return false; t.s--; T.mark(h.b,1-h.s,ti); (h.b.ev || (h.b.ev = [])).push([h.s,h.i,ti,0,1]); return true; },
      /* le vrai joueur visé apprend qui l'a attaqué ; une recrue n'est jamais un rival */
      struck(br){ const t = h.b.u[1-h.s][ti]; if (!t.p || t.p === p) return 0; const W = T.w(t.p), X = T.x(t.p,W,{}), e = T.me(p), k = e.clan && T.one("SELECT name FROM clans WHERE id=?",e.clan); ECO.touch(W,X); ECO.struck(W,X,{i:p,n:e.name,c:k ? k.name : "",lv:w.lv},br); T.dirty(t.p); if (br) T.wsend(t.p,{rv:e.name}); return t.p; },
      mis(k,n){ T.mis(p,c(),k,n); },
      chest(wk){ const k = c(), M = k && T.ms(k); return M && (wk ? M.wq : M.q)[p] && (wk ? M.wt : M.t) ? wk ? [M.wt,M.w] : [M.t,M.d] : null; },
      dom(n){ if (ln === h.i>>1) h.x.d += n; else { h.b.h[h.s][ln] += n; const k = h.b.hp[h.s][ln], e = k[p] || (k[p] = [h.x.n,0]); e[1] += n; h.b.hc = 1; } T.mark(h.b,h.s,h.i); (h.b.ev || (h.b.ev = [])).push([h.s,h.i,ti,n,0]); },
      poss(n){ if (live){ h.x.d += n; T.mark(h.b,h.s,h.i); } else w.pp += n; },
      refill(){ if (!h){ if (w.sh >= 3) return false; w.sh = 3; return true; } if (h.x.s >= 3) return false; h.x.s = 3; T.mark(h.b,h.s,h.i); return true; },
      mates(all){ const k = c(); if (!k) return []; const L = T.members(k).filter(y => y.id !== p).map(y => ({i:y.id,n:y.name,on:T.on.has(y.id) ? 1 : 0,z:h && h.b.u[h.s][h.i^1].p === y.id ? 1 : 0})).sort((a,b) => b.z-a.z||b.on-a.on||Math.random()-.5); return all ? L : L.slice(0,3); },
      name:to => T.me(to).name,
      gift(to,k,v){ const W = T.w(to), g = {n:T.me(p).name,k,v}; ECO.touch(W,T.x(to,W,{})); if (k === "en") W.en += v; else { const o = cu ? T.wcHere(to) : T.mine(to,T.me(to).clan); if (o && !o.b.end && (!cu || o.b === h.b)){ o.x.d += v; T.mark(o.b,o.s,o.i); } else W.pp += v; } ECO.note(W,T.now(),"got",{n:g.n,...(k === "en" ? {en:v} : {dm:v})}); T.dirty(to); if (T.on.has(to)) T.wsend(to,{g:[g]}); else { W.nt.push(g); if (W.nt.length > 20) W.nt.shift(); } }};
    /* bataille de la Coupe : à part du championnat, donc ni rival, ni vengeance, ni missions de match */
    if (cu){ X.struck = null; const f = X.mis; X.mis = (k,n) => { if (k !== "aid" && k !== "shields") f(k,n); }; } return X; }
  on_op(p,m){ const n = int(m.n,1,1e15), w = this.w(p); if (n <= w.n) return n === w.n ? this.send(p,{t:"op",n,r:w.r,w:this.wv(p,w)}) : 0;
    if (!m.cu){ const h = this.here(p); if (h && this.live()) this.begin(h.b); } const lv = w.lv, r = m.cu && m.k === "draw" && this.wcShutB(p) ? {e:"fini"} : this.allow("d"+p,50,1e4) ? ECO.op(w,m,this.x(p,w,m)) : {e:"vite"}; w.n = n; w.r = m.k === "log" ? null : r; if (w.lv !== lv) this.level(p,w.lv);
    this.dirty(p); if (m.k !== "draw" && m.k !== "log") this.flushAll(); this.send(p,{t:"op",n,r,w:this.wv(p,w,!!m.cu)}); }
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
  wipe(p){ const c = this.one("SELECT clan FROM players WHERE id=?",p); if (c && c.clan) this.quit(p,c.clan); const fr = this.all("SELECT b id FROM rel WHERE a=? UNION SELECT a FROM rel WHERE b=?",p,p); for (const [t,k] of [["players","id"],["tokens","p"],["ext","p"],["saves","p"],["eco","p"],["login","p"],["msgs","p"],["wmsgs","p"],["wmute","p"],["wblk","a"],["wblk","b"]]) this.q.exec(`DELETE FROM ${t} WHERE ${k}=?`,p); this.q.exec("DELETE FROM rel WHERE a=? OR b=?",p,p); this.q.exec("DELETE FROM gifts WHERE b=?",p); this.q.exec("DELETE FROM pics WHERE p=?",p); this.q.exec("DELETE FROM reports WHERE p=? OR a=?",p,p); this.ec.delete(p); const w = this.on.get(p); if (w){ this.on.delete(p); this.wt.delete(p); w.serializeAttachment({}); } fr.forEach(f => this.fr(f.id)); }

  /* ---------- amis ---------- */
  card(r){ return {id:r.id,n:r.name,nat:r.nat,lv:r.lv,c:r.cn||"",ci:r.clan||0,on:this.on.has(r.id) ? 1 : 0,ts:r.ts,av:r.av}; }
  friends(p){ const S = "SELECT p.*,c.name cn FROM rel r JOIN players p ON p.id=r.", L = " LEFT JOIN clans c ON c.id=p.clan WHERE r."; const d = this.today(), sent = new Set(this.all("SELECT r.b FROM rel r JOIN gifts g ON g.b=r.b AND g.day=? AND g.a=? WHERE r.a=?",d,p,p).map(x => x.b));
    return {f:this.all(S+"b"+L+"a=? AND r.s='f'",p).map(r => ({...this.card(r),g:sent.has(r.id) ? 1 : 0})),i:this.all(S+"a"+L+"b=? AND r.s='r'",p).map(r => this.card(r)),o:this.all(S+"b"+L+"a=? AND r.s='r'",p).map(r => this.card(r))}; }
  fr(p){ if (this.on.has(p)) this.send(p,{t:"fr",...this.friends(p)}); }
  on_find(p,m){ if (!this.allow("f"+p,20,2e4)) return; const q = clean(m.q,16).toLowerCase(), S = "SELECT p.*,c.name cn FROM players p LEFT JOIN clans c ON c.id=p.clan WHERE "; let r = q.length === 6 ? this.all(S+"p.code=?",q.toUpperCase()) : []; if (q.length >= 2) r = r.concat(this.all(S+"p.lc>=? AND p.lc<? LIMIT 25",q,q+"\uffff")); if (!q) r = this.all(S+"p.id IN ("+([...this.on.keys()].slice(-40).join(",")||"0")+")"); const seen = new Set([p]); this.send(p,{t:"find",q:String(m.q||""),r:r.filter(x => !seen.has(x.id) && seen.add(x.id)).slice(0,25).map(x => this.card(x))}); }
  on_fadd(p,m){ const o = m.code ? this.one("SELECT id FROM players WHERE code=?",String(m.code).toUpperCase()) : this.one("SELECT id FROM players WHERE id=?",int(m.id,0,1e12)); if (!o || o.id === p) return this.send(p,{t:"err",m:"Aucun autre joueur avec ce code."}); if (!this.allow("a"+p,30,6e4)) return; const b = o.id, x = this.one("SELECT s FROM rel WHERE a=? AND b=?",b,p), y = this.one("SELECT s FROM rel WHERE a=? AND b=?",p,b); if (y && y.s === "f") return this.fr(p);
    if (x){ if (this.one("SELECT COUNT(*) n FROM rel WHERE a=? AND s='f'",p).n >= 200) return; for (const [u,v] of [[p,b],[b,p]]) this.q.exec("INSERT INTO rel VALUES(?,?,'f') ON CONFLICT(a,b) DO UPDATE SET s='f'",u,v); this.send(b,{t:"fnew",n:this.me(p).name}); } else if (!y){ this.q.exec("INSERT INTO rel VALUES(?,?,'r')",p,b); this.send(b,{t:"freq",n:this.me(p).name}); } this.fr(p); this.fr(b); }
  on_fdel(p,m){ const b = int(m.id,0,1e12); this.q.exec("DELETE FROM rel WHERE (a=? AND b=?) OR (a=? AND b=?)",p,b,b,p); this.fr(p); this.fr(b); }
  on_gift(p,m){ const b = int(m.id,0,1e12), d = this.today(); const ok = this.one("SELECT 1 FROM rel WHERE a=? AND b=? AND s='f'",p,b) || this.one("SELECT 1 FROM players x JOIN players y ON x.clan=y.clan WHERE x.id=? AND y.id=? AND x.clan>0 AND x.id<>y.id",p,b); if (!ok || this.one("SELECT 1 FROM gifts WHERE b=? AND day=? AND a=?",b,d,p)) return this.send(p,{t:"gift",ok:0}); if (this.one("SELECT COUNT(*) n FROM gifts WHERE b=? AND day=?",b,d).n >= 5) return this.send(p,{t:"gift",ok:0,m:"Ce joueur a déjà reçu 5 cadeaux aujourd'hui."});
    const w = this.w(p), W = this.w(b), n = this.me(p).name, t = this.now(); if (w.go < ECO.FRIEND) return this.send(p,{t:"gift",ok:0,m:"Il faut "+ECO.FRIEND+" or pour envoyer un cadeau."}); w.go -= ECO.FRIEND; w.st.gi++; ECO.note(w,t,"friend",{go:-ECO.FRIEND,n:this.me(b).name}); this.dirty(p);
    this.q.exec("INSERT INTO gifts(b,day,a,got) VALUES(?,?,?,1)",b,d,p); W.gf++; ECO.note(W,t,"box",{n}); this.dirty(b); { const c = this.me(p).clan; if (c && c === this.me(b).clan) this.mis(p,c,"gifts",1); } if (this.on.has(b)) this.wsend(b,{g:[{n,k:"box"}]}); else W.nt.push({n,k:"box"}); this.flushAll(); this.wsend(p); this.send(p,{t:"gift",ok:1,id:b}); this.fr(p); }

  on_inv(p,m){ const b = int(m.id,0,1e12), c = this.me(p); if (!c.clan || !this.one("SELECT 1 FROM rel WHERE a=? AND b=? AND s='f'",p,b) || !this.allow("i"+p,10,6e4)) return; if (this.on.has(b)) this.send(b,{t:"inv",n:c.name,c:{id:c.clan,n:this.one("SELECT name FROM clans WHERE id=?",c.clan).name}}); this.send(p,{t:"inv",ok:this.on.has(b) ? 1 : 0}); }

  /* ---------- missions de clan : 3 du jour, 1 de la semaine, communes à tout le clan ----------
     M : d, n, k, g, v, t, q = jour, joueurs actifs, actions, objectifs, avancée, coffre atteint, contributions ; w… = la semaine.
     Les recrues BOT ne jouent pas : elles ne comptent ni dans les objectifs ni dans les contributions. */
  raw(c){ let M = this.cms.get(c); if (!M){ const r = this.one("SELECT j FROM clanm WHERE c=?",c); if (r){ M = JSON.parse(r.j); this.cms.set(c,M); } } return M; }
  ms(c){ let M = this.raw(c); const d = this.today(), w = week(d); if (M && M.d === d && M.w === w) return M; if (!M){ M = {c}; this.cms.set(c,M); }
    const R = this.round(d), act = this.active(c), r = seeded(c+":"+d);
    if (M.d !== d){ if (M.d) this.pay(M,0); const pool = ["triples","build"]; if (act > 1) pool.push("gifts"); if (R <= 26){ pool.push("aid","shields"); const o = this.foe(c); if (o && this.active(o) > 1) pool.push("venge"); } M.d = d; M.k = ["draws",...mix(pool,r).slice(0,2)]; M.v = [0,0,0]; M.t = 0; M.q = {}; }
    if (M.w !== w){ if (M.w) this.pay(M,1); const L = Object.keys(ECO.CMW); M.w = w; M.wk = L[Math.floor(seeded(c+"s"+w)()*L.length)]; M.wv = 0; M.wt = 0; M.wq = {}; }
    this.fit(M,act); return M; }
  /* joueurs actifs : en ligne, ou venus dans les 3 derniers jours */
  active(c){ const t = this.now()-2592e5; return this.members(c).filter(x => this.on.has(x.id) || x.ts > t).length; }
  foe(c){ const b = this.today1(c), s = b ? this.side(b,c) : -1; return s < 0 ? 0 : this.league(b.lg).sl[b.s[1-s]]; }
  fit(M,act = this.active(M.c)){ const n = Math.max(1,act,Object.keys(M.q).length), m = Math.max(1,act,Object.keys(M.wq).length); M.n = n; M.g = M.k.map(k => Math.max(1,Math.ceil(ECO.CMD[k]*n))); M.wn = m; M.wg = M.wk === "lines" ? Math.min(33,2*m) : ECO.CMW[M.wk]*m; this.step(M); }
  bar(M){ return M.v.reduce((a,v,i) => a+Math.min(1,v/M.g[i]),0)/3; }
  step(M){ const f = b => b > .9999 ? 3 : b > .6666 ? 2 : b > .3333 ? 1 : 0, a = Math.max(M.t,f(this.bar(M))), b = Math.max(M.wt,f(M.wv/M.wg)), o = [a > M.t ? a : 0,b > M.wt ? b : 0]; M.t = a; M.wt = b; M.dirty = 1; this.later(); o.forEach((t,w) => { if (t) this.cast(M.c,{t:"cmt",w,n:t}); }); }
  mis(p,c,k,n,d){ if (!c) return; const M = d === undefined ? this.ms(c) : this.raw(c); if (!M || d !== undefined && M.d !== d) return; const i = M.k.indexOf(k); if (i < 0 && M.wk !== k) return; const nm = this.one("SELECT name FROM players WHERE id=?",p); if (!nm) return; let nw = 0;
    if (i >= 0){ const e = M.q[p] || (nw = 1, M.q[p] = [nm.name,0,0,0]); e[i+1] += n; M.v[i] += n; } if (M.wk === k){ const e = M.wq[p] || (nw = 1, M.wq[p] = [nm.name,0]); e[1] += n; M.wv += n; } if (nw) this.fit(M); else this.step(M); }
  /* coffres pas encore ouverts à la fin du jour ou de la semaine : donnés à tous ceux qui ont contribué */
  pay(M,wk){ const t = wk ? M.wt : M.t, id = wk ? M.w : M.d; if (t) for (const k in (wk ? M.wq : M.q)){ const p = +k; if (!this.one("SELECT 1 FROM players WHERE id=?",p)) continue; const W = this.w(p), r = ECO.chest(W,this.x(p,W,{}),wk,t,id); if (r.q) this.tellp(p,{k:"chest",wk,t,mo:r.mo,en:r.en,go:r.go}); } }
  tellp(p,g){ this.dirty(p); if (this.on.has(p)) this.wsend(p,{g:[g]}); else { const W = this.w(p); W.nt.push(g); if (W.nt.length > 20) W.nt.shift(); } }
  on_cm(p){ if (!this.allow("z"+p,30,2e4)) return; const c = this.me(p).clan; if (!c) return this.send(p,{t:"cm",m:null}); const M = this.ms(c), d = this.today(), n = this.now(), L = new Map(this.members(c).map(x => [x.id,x])), o = {}; for (const [q,a] of [[M.q,0],[M.wq,3]]) for (const k in q){ const e = o[k] || (o[k] = [+k,q[k][0],0,0,0,0]); q[k].slice(1).forEach((v,i) => e[2+a+i] = v); }
    this.send(p,{t:"cm",m:{n:M.n,k:M.k,g:M.g,v:M.v,b:this.bar(M),t:M.t,wk:M.wk,wg:M.wg,wv:M.wv,wt:M.wt,c:Object.values(o).map(e => { const x = L.get(e[0]); return x ? [...e,x.lv,x.av] : [...e,0,0]; }),d:M.d,w:M.w,rd:at(d+1,0,0)-n,rw:at((week(d)+1)*7-3,0,0)-n}}); }

  /* ---------- rival personnel ---------- */
  on_rv(p){ if (!this.allow("y"+p,20,2e4)) return; const w = this.w(p), v = w.rv, ss = this.season(this.today()), now = this.now(), h = this.here(p); ECO.touch(w,this.x(p,w,{})); let a = null; if (v.a){ const r = this.one("SELECT p.lv,p.av,p.name,c.name cn FROM players p LEFT JOIN clans c ON c.id=p.clan WHERE p.id=?",v.a.i), i = h ? h.b.u[1-h.s].findIndex(x => x.p === v.a.i) : -1; a = {...v.a,n:r ? r.name : v.a.n,c:r ? r.cn||"" : v.a.c,lv:r ? r.lv : v.a.lv,av:r ? r.av : 0,ix:i,sh:i < 0 ? 0 : h.b.u[1-h.s][i].s,fc:i >= 0 && i>>1 === h.i>>1 ? 1 : 0}; }
    if (!this.rc || this.rc.s !== ss || now-this.rc.t > 3e5){ this.flushAll(); this.rc = {s:ss,t:now,r:this.all("SELECT y.name n,y.id i,y.lv l,json_extract(e.j,'$.rv.c') c,json_extract(e.j,'$.rv.p') q FROM eco e JOIN players y ON y.id=e.p WHERE json_extract(e.j,'$.rv.s')=? AND c>0 ORDER BY c DESC,q DESC,y.lv DESC LIMIT 50",ss).map(x => [x.n,x.i,x.l,x.c,x.q])}; }
    const r = this.rc.r.filter(x => x[1] !== p); let k = r.findIndex(x => x[3] < v.c); if (k < 0) k = r.length; r.splice(k,0,[this.me(p).name,p,w.lv,v.c,v.p]); let N = null; for (const i in v.ne) if (!N || v.ne[i][1] > N[2]) N = [+i,...v.ne[i]]; if (N){ const o = this.one("SELECT name,lv,av FROM players WHERE id=?",N[0]); N = {i:N[0],n:o ? o.name : N[1],q:N[2],lv:o ? o.lv : 0,av:o ? o.av : 0}; }
    this.send(p,{t:"rv",a,h:v.h,ne:N,r,w:this.wv(p,w)}); }

  /* ---------- clans ---------- */
  members(c){ return this.all("SELECT id,name,nat,lv,ts,av FROM players WHERE clan=? ORDER BY lv DESC,id",c); }
  clan(c){ if (!c) return null; const r = this.one("SELECT id,name,color,nat,chief,wins,wcr cr,wfr fr FROM clans WHERE id=?",c); r.ini = ini(r.name); r.m = this.members(c).map(x => ({id:x.id,n:x.name,nat:x.nat,lv:x.lv,on:this.on.has(x.id) ? 1 : 0,ts:x.ts,av:x.av})); return r; }
  cast(c,m,no){ const s = JSON.stringify(m); for (const x of this.members(c)) if (x.id !== no) this.send(x.id,s); }
  /* photo de profil : montrée aux autres seulement si le joueur l'a choisi ; retirée après 3 signalements */
  pic(p){ const u = /^\/a\/(\d+)-(\d+)\.jpg$/.exec(p), r = u && this.one("SELECT d FROM pics WHERE p=? AND v=?",+u[1],+u[2]); return r && r.d ? new Response(r.d,{headers:{"content-type":"image/jpeg"}}) : new Response(null,{status:404}); }
  setPic(p,v,d,ban){ this.q.exec("INSERT INTO pics VALUES(?,?,?,?) ON CONFLICT(p) DO UPDATE SET v=excluded.v,d=excluded.d,ban=excluded.ban",p,v,d,ban); this.q.exec("DELETE FROM reports WHERE p=?",p); this.q.exec("UPDATE players SET av=? WHERE id=?",v,p); this.tell(p,{t:"av",id:p,v}); }
  on_pic(p,m){ if (typeof m.d !== "string" || m.d.length > 8e4) return; if (!this.allow("p"+p,12,36e5) && m.d) return this.send(p,{t:"err",m:"Trop de changements de photo, réessaie plus tard."});
    const b = (this.one("SELECT ban FROM pics WHERE p=?",p) || {}).ban || 0; if (!m.d){ this.setPic(p,0,null,b); return this.send(p,{t:"pic",v:0}); } if (b > this.now()) return this.send(p,{t:"pic",v:0,ban:1});
    let d; try { d = Uint8Array.from(atob(m.d),c => c.charCodeAt(0)); } catch(e){ return; } const n = d.length; if (n < 200 || d[0] !== 255 || d[1] !== 216 || d[2] !== 255 || d[n-2] !== 255 || d[n-1] !== 217) return; const v = 1+ri(2e9); this.setPic(p,v,d.buffer,0); this.send(p,{t:"pic",v}); }
  on_prep(p,m){ if (!this.allow("q"+p,20,36e5)) return; const id = int(m.id,1,1e12), r = this.one("SELECT av FROM players WHERE id=?",id); if (!r || !r.av || id === p) return; this.q.exec("INSERT OR IGNORE INTO reports VALUES(?,?)",id,p); if (this.one("SELECT COUNT(*) n FROM reports WHERE p=?",id).n >= 3){ this.setPic(id,0,null,this.now()+6048e5); this.send(id,{t:"pic",v:0,ban:1}); } }
  /* classement des médailles de la saison, relu toutes les 5 minutes au plus */
  on_md(p){ if (!this.allow("m"+p,20,6e4)) return; const now = this.now(), ss = this.season(this.today()); if (!this.mc || this.mc.s !== ss || now-this.mc.t > 3e5){ this.flushAll(); this.mc = {s:ss,t:now,r:this.all("SELECT y.name n,y.id i,y.lv l,json_extract(e.j,'$.md') d FROM eco e JOIN players y ON y.id=e.p WHERE json_extract(e.j,'$.ps')=? AND d>0 ORDER BY d DESC,y.lv DESC LIMIT 50",ss).map(x => [x.n,x.i,x.l,x.d])}; }
    const r = this.mc.r.filter(x => x[1] !== p), w = this.w(p), me = this.me(p); let k = r.findIndex(x => x[3] < w.md); if (k < 0) k = r.length; r.splice(k,0,[me.name,p,w.lv,w.md]); this.send(p,{t:"md",r}); }
  /* fiche d'un clan et fiche d'un joueur, ouvertes depuis le classement */
  on_cinfo(p,m){ if (!this.allow("i"+p,40,2e4)) return; const id = int(m.id,1,1e12), c = this.one("SELECT id FROM clans WHERE id=?",id) ? this.clan(id) : null; const b = c && this.today1(id); if (b){ const u = b.u[this.side(b,id)]; c.m.forEach(x => { const f = u.find(y => y.p === x.id); x.d = f ? this.sum(b,this.side(b,id),f) : 0; }); } this.send(p,{t:"cinfo",id,c}); }
  on_pinfo(p,m){ if (!this.allow("i"+p,40,2e4)) return; const id = int(m.id,1,1e12), r = this.one("SELECT p.*,c.name cn,c.color cc,c.chief,c.wcr,c.wfr FROM players p LEFT JOIN clans c ON c.id=p.clan WHERE p.id=?",id); if (!r) return this.send(p,{t:"pinfo",id}); const z = this.w(id).st;
    const x = this.mine(id,r.clan), k = r.clan && this.one("SELECT lg,slot FROM clans WHERE id=?",r.clan), w = k ? this.league(k.lg).st[k.slot] : [0,0]; this.send(p,{t:"pinfo",id,r:{...this.card(r),cc:r.cc,ch:r.clan && r.chief === id ? 1 : 0,d:x ? this.sum(x.b,x.s,x.x) : 0,dt:z.dm,h:z.hi,g:z.gi,j:w[0],v:w[1],vg:this.w(id).rv.bd,cr:r.wcr||0,fr:r.wfr||0,ti:this.w(id).ti||[]}}); }
  on_clans(p,m){ if (!this.allow("c"+p,30,2e4)) return; const q = clean(m.q,20).toLowerCase(), L = this.cl; if (!q && L && Date.now()-L.t < 1e4) return this.send(p,{t:"clans",q:"",r:L.r}); const W = q ? "WHERE c.lc>=? AND c.lc<?" : "", r = this.all(`SELECT c.id,c.name,c.color,c.nat,c.wins,c.wcr cr,c.wfr fr,COUNT(p.id) m,COALESCE(SUM(p.lv),0) lv FROM clans c JOIN players p ON p.clan=c.id ${W} GROUP BY c.id ORDER BY m DESC LIMIT 60`,...(q ? [q,q+"\uffff"] : [])); if (!q) this.cl = {t:Date.now(),r}; this.send(p,{t:"clans",q:String(m.q||""),r}); }
  on_cnew(p,m){ let n = clean(m.name,20); if (n.length < 3 || /^clan ia/i.test(n) || !this.allow("k"+p,5,36e5)) return this.send(p,{t:"cerr",m:"Nom de clan refusé."}); if (m.auto && this.me(p).clan) return; if (this.one("SELECT 1 FROM clans WHERE lc=?",n.toLowerCase())){ if (!m.auto) return this.send(p,{t:"cerr",m:"Ce nom de clan est déjà pris."}); const b = n.slice(0,16); let k = 2; while (this.one("SELECT 1 FROM clans WHERE lc=?",(b+" "+k).toLowerCase())) k++; n = b+" "+k; }
    const w = this.w(p); if (!m.auto){ if (w.go < ECO.CLAN) return this.send(p,{t:"cerr",m:"Il te faut "+ECO.CLAN+" or pour créer un clan."}); w.go -= ECO.CLAN; ECO.note(w,this.now(),"clan",{go:-ECO.CLAN,n}); this.dirty(p); }
    const old = this.me(p).clan; if (old) this.quit(p,old); const s = this.slot(), c = (this.cl = null, this).one("INSERT INTO clans(name,lc,color,nat,chief,lg,slot,ts) VALUES(?,?,?,?,?,?,?,?) RETURNING id",n,n.toLowerCase(),/^#[0-9a-f]{6}$/i.test(m.color) ? m.color : "#19b6ff",this.me(p).nat,p,s[0],s[1],this.now()).id, L = this.league(s[0]); L.sl[s[1]] = c; L.st[s[1]] = [0,0,0,0,0,0]; L.res[s[1]] = []; this.saveLeague(L); this.enter(p,c); this.news(L,c); this.flushAll(); }
  on_cjoin(p,m){ const c = int(m.id,0,1e12), r = this.one("SELECT id FROM clans WHERE id=?",c); if (!r) return this.send(p,{t:"cerr",m:"Ce clan n'existe plus."}); const cur = this.me(p).clan; if (cur === c) return; if (this.members(c).length >= BOTS) return this.send(p,{t:"cerr",m:"Ce clan est complet."}); if (cur) this.quit(p,cur); this.enter(p,c); }
  enter(p,c){ (this.cl = null, this).q.exec("UPDATE players SET clan=? WHERE id=?",c,p); const b = this.today1(c); if (b) this.seat(b,p,c); { const z = this.cupB(c); if (z) this.seat(z,p,c); } const n = this.me(p).name; this.fit(this.ms(c)); this.sys(c,n+" rejoint le clan."); this.state(p); this.cast(c,{t:"clan",clan:this.clan(c)},p); if (b) this.push(b); }
  state(p){ const c = this.me(p).clan; this.send(p,{t:"st",w:this.wv(p,this.w(p)),clan:this.clan(c),champ:this.champ(c),chat:c ? this.all("SELECT id,p,n,m,ts FROM msgs WHERE clan=? ORDER BY id DESC LIMIT 60",c).reverse() : []}); this.wcTo(p); }
  quit(p,c){ this.wcFree(p,c); const b = this.today1(c); if (b){ const x = this.mine(p,c); if (x){ const u = x.x; b.h[x.s][x.i>>1] += u.d; Object.assign(u,{p:0,n:"",d:0,s:3,l:u.bl}); this.hc.delete(p); b.dirty = true; } } const n = this.one("SELECT name FROM players WHERE id=?",p).name; (this.cl = null, this).q.exec("UPDATE players SET clan=0 WHERE id=?",p); const M = this.members(c); if (!M.length){ const Z = this.raw(c); if (Z && Z.d){ this.pay(Z,0); this.pay(Z,1); } this.cms.delete(c); this.q.exec("DELETE FROM clanm WHERE c=?",c); if (b) this.save(b); const r = this.one("SELECT lg,slot FROM clans WHERE id=?",c), L = this.league(r.lg); L.sl[r.slot] = 0; this.saveLeague(L); (this.cl = null, this).q.exec("DELETE FROM clans WHERE id=?",c); this.q.exec("DELETE FROM msgs WHERE clan=?",c); this.wcGone(c); this.news(L,c); return; }
    const r = this.one("SELECT chief FROM clans WHERE id=?",c); if (r.chief === p) this.q.exec("UPDATE clans SET chief=? WHERE id=?",M[0].id,c); this.fit(this.ms(c)); this.sys(c,n+" quitte le clan."); this.cast(c,{t:"clan",clan:this.clan(c)}); if (b) this.push(b); }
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
  slot(){ for (const r of this.all("SELECT id FROM leagues ORDER BY id")){ const L = this.league(r.id), t = this.today(), fx = this.fx(L.id,t)[this.round(t)-1] || []; /* de préférence face à un vrai clan */
      let f = []; for (let i=0;i<14;i++) if (!L.sl[i]){ const p = fx.find(x => x.includes(i)), o = p && (p[0] === i ? p[1] : p[0]); f.push([p && L.sl[o] ? 0 : 1,i]); } if (f.length){ f.sort((a,b) => a[0]-b[0]||a[1]-b[1]); return [L.id,f[0][1]]; } }
    const id = (this.one("SELECT MAX(id) m FROM leagues").m||0)+1; this.saveLeague(this.blank(id)); return [id,0]; }
  fx(id,d){ const s = this.season(d), k = id+"|"+s; if (this.fxk !== k){ this.fxk = k; this.fxv = fixtures("L"+k); } return this.fxv; }
  team(L,i){ const c = L.sl[i] && this.one("SELECT name,color,wcr,wfr FROM clans WHERE id=?",L.sl[i]), a = AI[i]; return c ? {n:c.name,i:ini(c.name),c:c.color,k:"i-skull",r:89,h:L.sl[i],cr:c.wcr,fr:c.wfr} : {n:"Clan IA "+String(i+1).padStart(2,"0"),i:String(i+1).padStart(2,"0"),c:a[0],k:a[1],r:a[2],h:0}; }
  table(L){ return [...Array(14).keys()].sort((a,b) => L.st[b][4]-L.st[a][4]||L.st[b][1]-L.st[a][1]||L.st[b][5]-L.st[a][5]||a-b); }
  champ(c){ if (!c) return null; const r = this.one("SELECT lg,slot FROM clans WHERE id=?",c), L = this.league(r.lg), d = this.today(); return {s:this.season(d),r:this.round(d),me:r.slot,tm:L.sl.map((x,i) => this.team(L,i)),fx:this.fx(L.id,d),st:L.st,last:L.last,res:L.res[r.slot],fin:L.fin ? L.fin[r.slot] : null,prev:L.prev}; }
  async roll(){ const t = this.today(); if (this.done < t-1){ for (let d = Math.max(this.done+1,t-60); d < t; d++) this.close(d); for (const {c} of this.all("SELECT c FROM clanm")) this.ms(c); this.flushAll(); this.done = t-1; this.meta("done",t-1); this.q.exec("DELETE FROM battles WHERE day<?",t-1); this.q.exec("DELETE FROM gifts WHERE day<? AND got=1",t-1); this.bt.clear(); this.hc.clear(); for (const p of this.on.keys()) this.state(p); for (const [p,ws] of this.on){ const a = ws.deserializeAttachment(); if (a && a.w) this.on_w(p,{on:1,cu:a.cu},ws,a); } }
    this.wcRoll(); const nx = Math.min(at(t+1,0,0)+1500,this.wcNext()+20); if (this.alarmAt !== nx){ this.alarmAt = nx; await this.ctx.storage.setAlarm(nx-this.off); } }
  async alarm(){ this.alarmAt = 0; await this.roll(); }
  close(d){ const R = this.round(d); if (R > 26){ if (R === ECO.SEASON) for (const {id} of this.all("SELECT id FROM leagues")){ const L = this.league(id); L.st = L.st.map(() => [0,0,0,0,0,0]); L.res = L.res.map(() => []); L.last = null; this.saveLeague(L); } return; }
    for (const {id} of this.all("SELECT id FROM leagues")){ const L = this.league(id), out = []; if (R === 1){ /* nouvelle saison */ L.st = L.st.map(() => [0,0,0,0,0,0]); L.res = L.res.map(() => []); }
      L.fin = Array(14).fill(null);
      for (const [a,b] of this.fx(id,d)[R-1]){ let z, sec, tot, B = null; if (L.sl[a] || L.sl[b]){ B = this.battle(L,a,b,d); this.begin(B); [z,sec,tot] = this.count(i => [this.sec(B,0,i),this.sec(B,1,i)]); }
        else { /* recrues contre recrues : seule la somme des niveaux de chaque ligne compte */ const u = this.crew(a), v = this.crew(b); [z,sec,tot] = this.count(i => [u[2*i]+u[2*i+1],v[2*i]+v[2*i+1]]); }
        /* le plus de lignes gagne ; à égalité, la plus grande domination totale */
        const n = sec[0]+sec[1], w = Math.sign(sec[0]-sec[1]||tot[0]-tot[1]); let sa = n ? Math.round(sec[0]/n*6000) : 3000; if (sec[0] === sec[1]) sa = 3000+w*40; const sb = 6000-sa;
        const A = L.st[a], B2 = L.st[b]; A[0]++; B2[0]++; A[5] += sa-sb; B2[5] += sb-sa; if (sa > sb){ A[1]++; A[4] += 3; B2[3]++; } else if (sb > sa){ B2[1]++; B2[4] += 3; A[3]++; } else { A[2]++; B2[2]++; A[4]++; B2[4]++; }
        out.push([a,b,sa,sb]); for (const [s,o,f,g,h] of [[a,b,sa,sb,1],[b,a,sb,sa,0]]){ L.res[s].push([R,o,h,f,g]); if (L.sl[s]){ if (f > g) this.q.exec("UPDATE clans SET wins=wins+1 WHERE id=?",L.sl[s]); L.fin[s] = {k:this.season(d)+"-"+R,s:this.season(d),r:R,o,h,f,g,sec:h ? sec : [sec[1],sec[0]],z:h ? z : z.map(v => -v),tot:h ? tot : [tot[1],tot[0]]}; } } if (B) this.prize(B,d,Math.sign(sa-sb),this.season(d)+"-"+R); }
      const T = this.table(L); L.fin.forEach((f,i) => { if (f){ f.pl = T.indexOf(i)+1; f.pts = L.st[i][4]; } }); L.last = out; if (R === 26){ L.prev = {s:this.season(d),win:this.team(L,T[0]).n}; L.sl.forEach((c,i) => { if (c) for (const x of this.members(c)){ const w = this.w(x.id); ECO.final(w,this.x(x.id,w,{},d),T.indexOf(i)+1); this.dirty(x.id); } }); } this.saveLeague(L); } }
  count(f){ const z = [], s = [0,0], t = [0,0]; for (let i=0;i<LINES;i++){ const [x,y] = f(i); z.push(Math.sign(x-y)); if (x > y) s[0]++; else if (y > x) s[1]++; t[0] += x; t[1] += y; } return [z,s,t]; }
  crew(i){ const m = AI[i][2]-60; return Array.from({length:BOTS},() => Math.max(1,Math.round(m*rnd(.55,1.45)))); }
  /* fin de match : récompenses de chaque vrai joueur, et bonus du meilleur de chaque équipe */
  prize(B,d,w,id){ for (const s of [0,1]){ const U = B.u[s].filter(x => x.p), D = U.map(x => this.sum(B,s,x)), top = Math.max(0,...D), o = w === 0 ? "draw" : (w > 0) === (s === 0) ? "win" : "loss"; U.forEach((x,i) => { const W = this.w(x.p); const X = this.x(x.p,W,{},d); X.mis = (k,n) => this.mis(x.p,this.me(x.p).clan,k,n,d); const ln = B.u[s].indexOf(x)>>1, won = this.sec(B,s,ln) > this.sec(B,1-s,ln); ECO.finish(W,X,o,top > 0 && D.indexOf(top) === i,id); this.dirty(x.p);
        /* ma ligne gagnée face à mon rival : vengeance */
        if (W.rv.a && W.rv.a.d === d && won && [0,1].some(j => B.u[1-s][2*ln+j].p === W.rv.a.i)){ const v = ECO.venge(W,X,"l"); this.tellp(x.p,{k:"vg",n:v.n,mo:v.mo,p:v.p}); } });
      /* lignes gagnées : mission de la semaine, avec tous les vrais joueurs qui ont tenu ou aidé la ligne */
      const c = this.league(B.lg).sl[B.s[s]], Z = c && this.raw(c); if (Z && Z.wk === "lines" && Z.w === week(d)){ for (let l=0;l<LINES;l++) if (this.sec(B,s,l) > this.sec(B,1-s,l)){ const P = new Map(); for (const y of [B.u[s][2*l],B.u[s][2*l+1]]) if (y.p) P.set(y.p,y.n); for (const k in B.hp[s][l]) P.set(+k,B.hp[s][l][k][0]); if (!P.size) continue; Z.wv++; for (const [k,n] of P){ const e = Z.wq[k] || (Z.wq[k] = [n,0]); e[1]++; } } this.fit(Z); } } }

  /* ---------- batailles ---------- */
  battle(L,a,b,d){ const id = L.id+":"+d+":"+a+"-"+b; let B = this.bt.get(id); if (B) return B; const r = this.one("SELECT j FROM battles WHERE id=?",id); if (r){ B = this.conv(JSON.parse(r.j)); this.bt.set(id,B); return B; }
    /* le niveau des recrues suit celui des vrais joueurs de la rencontre */
    const real = [a,b].flatMap(i => L.sl[i] ? this.members(L.sl[i]).map(x => x.lv) : []), av = real.length ? real.reduce((x,y) => x+y)/real.length : 1;
    B = {id,v:2,lg:L.id,d,s:[a,b],h:[Array(LINES).fill(0),Array(LINES).fill(0)],hp:this.none(),u:[0,1].map(() => { const ic = mix(ICONS.slice()); return Array.from({length:BOTS},(_,i) => { const l = this.blv(av); return {p:0,n:"",l,bl:l,c:ic[i],d:0,s:3}; }); })};
    B.u.forEach(U => mix([...Array(BOTS).keys()]).forEach((k,i) => U[i].k = k+1)); /* numéro de recrue */ this.bt.set(id,B); for (const s of [0,1]) if (L.sl[B.s[s]]) for (const m of mix(this.members(L.sl[B.s[s]]))) this.seat(B,m.id,L.sl[B.s[s]]); this.save(B); return B; }
  liveB(B){ return B.cup ? this.wcLive(B) : this.live(); }
  none(){ return [0,1].map(() => Array.from({length:LINES},() => ({}))); }
  blv(av){ return Math.max(1,Math.round(av*rnd(.7,1.3)+rnd(-1.5,2.5))); }
  /* bataille commencée avec les anciennes règles : les recrues repassent à 0 */
  conv(B){ if (B.v === 2) return B; const r = B.u.flat().filter(x => x.p), av = r.length ? r.reduce((a,x) => a+x.l,0)/r.length : 1; B.v = 2; B.hp = this.none(); B.h = [Array(LINES).fill(0),Array(LINES).fill(0)]; B.u.flat().forEach(x => { x.bl = this.blv(av); x.d = 0; x.s = 3; if (!x.p) x.l = x.bl; delete x.m; delete x.b; }); B.dirty = true; return B; }
  today1(c){ const r = this.one("SELECT lg,slot FROM clans WHERE id=?",c); if (!r) return null; const L = this.league(r.lg), d = this.today(), f = this.fx(L.id,d)[this.round(d)-1], p = f && f.find(x => x.includes(r.slot)); return p ? this.battle(L,p[0],p[1],d) : null; }
  side(B,c){ const L = B.cup ? this.dv.get(B.dv) : this.league(B.lg); if (!L) return -1; return L.sl[B.s[0]] === c ? 0 : L.sl[B.s[1]] === c ? 1 : -1; }
  seat(B,p,c){ if (!B) return; const s = this.side(B,c); if (s < 0 || B.u[s].some(x => x.p === p)) return; const f = B.u[s].map((x,i) => x.p ? -1 : i).filter(i => i >= 0); if (!f.length) return; const m = this.me(p), k = f[ri(f.length)], x = B.u[s][k]; x.d = 0; x.p = p; x.n = m.name; x.l = m.lv; x.s = 3; this.hc.delete(p); B.dirty = true; if (B.go && !B.cup) this.kick(B,s,x); }
  /* ma place dans la bataille du jour, gardée en mémoire */
  here(p){ let h = this.hc.get(p); if (h && h.b.d === this.today() && h.x.p === p && this.bt.get(h.b.id) === h.b) return h; h = this.mine(p,this.me(p).clan); if (h) this.hc.set(p,h); return h; }
  mine(p,c){ if (!c) return null; const b = this.today1(c); if (!b) return null; const s = this.side(b,c); if (s < 0) return null; const i = b.u[s].findIndex(x => x.p === p); return i < 0 ? null : {b,s,i,x:b.u[s][i]}; }
  sec(B,s,i){ const a = B.u[s][2*i], b = B.u[s][2*i+1]; return a.l+b.l+a.d+b.d+B.h[s][i]; } /* départ : somme des 2 niveaux */
  /* tous les points joués par un joueur, aide comprise */
  sum(B,s,x){ let d = x.d; for (const k of B.hp[s]) if (k[x.p]) d += k[x.p][1]; return d; }
  /* début du match en direct : +25 énergies à chaque vrai joueur, possession du Pass posée sur sa ligne */
  begin(B){ if (B.go) return; B.go = 1; B.dirty = true; if (B.cup){ for (const s of [0,1]) B.u[s].forEach((x,i) => { if (x.p && x.s < 3){ x.s = 3; this.mark(B,s,i); } }); return; } for (const s of [0,1]) for (const x of B.u[s]) if (x.p) this.kick(B,s,x); this.flushAll(); }
  kick(B,s,x){ const w = this.w(x.p); if (w.mt === B.d) return; x.d += ECO.start(w,this.x(x.p,w,{},B.d)); x.s = 3; this.mark(B,s,B.u[s].indexOf(x)); this.dirty(x.p); this.wsend(x.p,{go:1}); }
  save(B){ const {dirty,ev,ch,full,wl,hc,...o} = B; this.q.exec("INSERT INTO battles VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET j=excluded.j",B.id,B.d,JSON.stringify(o)); B.dirty = false; }
  flushAll(){ if (this.ft){ clearTimeout(this.ft); this.ft = 0; } for (const B of this.bt.values()) if (B.dirty) this.save(B); for (const [c,M] of this.cms) if (M.dirty){ const {dirty,...o} = M; M.dirty = 0; this.q.exec("INSERT INTO clanm VALUES(?,?) ON CONFLICT(c) DO UPDATE SET j=excluded.j",c,JSON.stringify(o)); } for (const [p,e] of this.ec){ if (e.d){ e.d = 0; if (this.one("SELECT 1 FROM players WHERE id=?",p)) this.q.exec("INSERT INTO eco VALUES(?,?) ON CONFLICT(p) DO UPDATE SET j=excluded.j",p,JSON.stringify(e.w)); } if (!this.on.has(p)) this.ec.delete(p); } }
  mark(B,s,i){ (B.ch || (B.ch = new Set())).add(s*BOTS+i); B.dirty = true; }
  view(B){ return B.u.map(U => U.map(x => [x.p,x.n,x.l,x.c,x.d,x.s,x.k])); }
  push(B){ B.full = false; B.ch = null; B.ev = []; const tx = this.body(B); for (const [p,a] of this.wt) if (a.b === B.id && this.on.has(p)) this.snap(p,B,a.s,tx); }
  body(B){ return JSON.stringify({t:"bt",id:B.id,live:this.liveB(B) ? 1 : 0,cu:B.cup,end:B.end,u:this.view(B),h:B.h,hp:this.hv(B),now:this.now(),f:this.f}).slice(0,-1); }
  /* qui aide quelle ligne : [camp, ligne, joueur, nom, points] */
  hv(B){ const o = []; B.hp.forEach((H,s) => H.forEach((k,i) => { for (const p in k) o.push([s,i,+p,k[p][0],k[p][1]]); })); return o; }
  snap(p,B,s,tx){ this.send(p,(tx || this.body(B))+',"s":'+s+"}"); }
  on_w(p,m,ws,a){ if (!m.on){ const B = this.bt.get(a.b); a.w = 0; this.wt.delete(p); ws.serializeAttachment(a); if (B && B.dirty) this.save(B); return; } const c = this.me(p).clan, b = c && (m.cu ? this.cupB(c) : this.today1(c)); if (!b) return; const s = this.side(b,c); this.seat(b,p,c); if (this.liveB(b)) this.begin(b); a.w = 1; a.cu = m.cu ? 1 : 0; a.b = b.id; a.s = s; this.wt.set(p,{b:b.id,s}); ws.serializeAttachment(a); this.snap(p,b,s); this.wake(); }
  wake(){ if (!this.timer) this.timer = setInterval(() => this.tick(),1000); }
  async tick(){ await this.roll(); const W = new Map(); let n = 0; for (const [p,a] of this.wt){ if (!this.on.has(p)){ this.wt.delete(p); continue; } n++; (W.get(a.b) || W.set(a.b,[]).get(a.b)).push(p); } /* plus il y a de monde, plus les tirs sont envoyés groupés */ this.f = int(n*1.2,600,5000); if (!W.size){ clearInterval(this.timer); this.timer = 0; this.flushAll(); return; }
    this.n = (this.n||0)+1; for (const [id,P] of W){ let B = this.bt.get(id); if (!B){ const r = this.one("SELECT j FROM battles WHERE id=?",id); if (!r) continue; B = this.conv(JSON.parse(r.j)); this.bt.set(id,B); } if (B.d !== this.today() && !B.cup) continue; const live = this.liveB(B); if (live) this.begin(B); if (B.wl !== live){ B.wl = live; B.full = true; } if (B.full){ this.push(B); } else if (B.ch || (B.ev && B.ev.length)){ const c = [...(B.ch||[])].map(k => { const s = k >= BOTS ? 1 : 0, x = B.u[s][k%BOTS]; return [s,k%BOTS,x.d,x.s,x.l]; }), e = (B.ev||[]).slice(-14); B.ch = null; B.ev = []; const tx = JSON.stringify({t:"tk",c,e,h:B.h,hp:B.hc ? this.hv(B) : undefined,f:this.f}); B.hc = 0; for (const p of P) this.send(p,tx); } }
    if (this.n%60 === 0) this.flushAll(); }
  /* essais locaux seulement (jamais activé en ligne) */
  async dev(u){ if (!this.env.DEV) return new Response("",{status:404}); if (u.searchParams.has("at")){ const [d,h,mi] = u.searchParams.get("at").split(":").map(Number); this.off = at(dayOf(Date.now())+d,h,mi)-Date.now(); this.alarmAt = 0; await this.roll(); } const pp = +u.searchParams.get("p"); if (pp){ const w = this.w(pp); if (u.searchParams.has("set")){ Object.assign(w,JSON.parse(u.searchParams.get("set"))); this.dirty(pp); this.flushAll(); this.level(pp,w.lv); this.wsend(pp); } return Response.json(this.w(pp)); } if (u.searchParams.has("wc")){ for (const D of this.dv.values()) if (u.searchParams.has("set")){ Object.assign(D,JSON.parse(u.searchParams.get("set"))); this.wcSave(D); this.wcPush(D); } return Response.json({wx:this.wx,meta:this.meta("cup"),r:this.round(this.wx.d),off:this.wcOff(this.wx.d),D:[...this.dv.values()].map(D => ({...D,f:D.sl.map((_,i) => this.wcF(D,i)),rk:this.wcRank(D)}))}); } if (u.searchParams.has("force")){ const [id,s,a,b] = JSON.parse(u.searchParams.get("force")), B = this.bt.get(id); for (let i=0;i<11;i++) for (const k of [0,1]){ const z = this.sec(B,k,i); B.h[k][i] -= z; B.h[k][i] += 100; } for (let i=0;i<a;i++) B.h[s][i] += 50; for (let i=0;i<b;i++) B.h[1-s][10-i] += 50; B.dirty = true; return Response.json({ok:1}); } if (u.searchParams.has("sql")) return Response.json(this.all(u.searchParams.get("sql"))); if (u.searchParams.has("bt")) return Response.json([...this.bt.values()].filter(b => b.d === this.today())); return Response.json({now:this.now(),day:this.today(),r:this.round(this.today()),s:this.season(this.today()),live:this.live(),n:this.one("SELECT COUNT(*) n FROM players").n,c:this.all("SELECT * FROM clans")}); }
}
Object.assign(World.prototype,coupe({ECO,AI,ICONS,BOTS,LINES,ri,rnd,int,clean,ini,at,mix}));
