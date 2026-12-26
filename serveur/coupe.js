/* Shadow War : COUPE GUERRE DU MONDE.
   À part du championnat de 18h30 : ses divisions, sa carte, ses batailles (20h30 à 21h03) et ses points ne touchent à rien d'autre.
   Une division D = 14 clans sur une carte de 140 zones :
   sl = clan de chaque place (0 : recrues), own = maître de chaque zone (place+1, 0 : neutre), cap/cn/rn = capitale, son nom, saison du dernier changement,
   du = matchs du jour d, nés des attaques : [attaquant, propriétaire de la zone] ou [attaquant, -1] contre la garnison d'une zone neutre ; un seul match par clan et par soir,
   st = 0 attaques ouvertes, 1 bataille, 2 résultat, pre = clans sans match placés à 20h00, vt/tg/lk = votes, zone attaquée, zone retenue à 20h30, al = alliances et trêves, pr = protégé jusqu'au jour, hi = conquêtes. */
import { CARTE } from "./carte.js";
import { insulte, masque } from "./filtre.js";
import { langue, code2, nomL, annonce, consigne } from "./traduc.js";
export const RW = [{go:100,en:10000,mo:10},{go:60,en:6000,mo:6},{go:40,en:4000,mo:4},{go:30,en:3000,mo:3},{go:20,en:2000,mo:2},{go:10,en:1000,mo:1}], CAP = 12;
/* une récompense pour chaque place de 1 à 5, un lot de consolation pour les 9 autres clans */
export const lot = p => RW[Math.min(p,6)-1];
const NZ = CARTE.a.length, H = 36e5, MODELE = "@cf/zai-org/glm-4.7-flash", QUOTA = 9000, vide = () => ({du:[],vt:Array.from({length:14},() => ({})),tg:Array(14).fill(-1),lk:Array(14).fill(-1),th:Array(14).fill(-1),st:0,pre:0}), PAL = ["#19b6ff","#ff3b46","#2fe07a","#ffc233","#b45cff","#ff7a1a","#19e0d2","#ff5fb4","#9bd12e","#5a7dff","#e8e3d0","#c98b52","#8fb7d9","#c22a68"];
const rgb = c => [1,3,5].map(i => parseInt(c.slice(i,i+2),16)), dist = (a,b) => { const x = rgb(a), y = rgb(b), r = (x[0]+y[0])/2; return Math.sqrt((2+r/256)*(x[0]-y[0])**2+4*(x[1]-y[1])**2+(2+(255-r)/256)*(x[2]-y[2])**2); };
const lum = c => { const x = rgb(c); return .3*x[0]+.59*x[1]+.11*x[2]; };
/* deux forces assez proches pour partager une carte */
export const proche = (a,b) => Math.abs(a-b) <= 8 || Math.max(a,b) <= 1.6*Math.min(a,b);

export function coupe({ECO,AI,ICONS,BOTS,LINES,ri,rnd,int,clean,ini,at,mix}){ return {
  wcInit(){ this.dv = new Map(); this.wm = new Map(); this.wx = null; this.cv = new Map(); this.lp = new Map(); this.tr = new Map();
    if (!this.all("SELECT name FROM pragma_table_info('wmsgs')").some(x => x.name === "x")){ this.q.exec("ALTER TABLE wmsgs ADD COLUMN l TEXT"); this.q.exec("ALTER TABLE wmsgs ADD COLUMN x TEXT"); this.q.exec("UPDATE wmsgs SET dv=0 WHERE p>0"); }
    this.q.exec("CREATE TABLE IF NOT EXISTS wtr(m INTEGER,l TEXT,x TEXT,PRIMARY KEY(m,l)) WITHOUT ROWID");
    for (const r of this.all("SELECT j FROM wdiv")){ const D = JSON.parse(r.j); /* ancien tirage au sort : effacé, les matchs naissent des attaques */ if (D.n !== 3) this.wcMonde(D); else this.wcSet(D); }
    for (const ws of this.ctx.getWebSockets()){ const a = ws.deserializeAttachment(); if (a && a.p){ if (a.l) this.lp.set(a.p,a.l); if (a.c) this.cv.set(a.p,ws); } } },
  /* nouveau monde : chaque clan repart d'une nouvelle capitale avec le même nombre de zones ; nom de capitale, points, protections et alliances gardés */
  wcMonde(D){ const nb = Array.from({length:14},(_,i) => Math.max(1,this.wcN(D,i))), st = mix(CARTE.c.slice()), F = st.map(x => x.slice()); if (!D.st) Object.assign(D,vide()); D.n = 3; D.b0 = st; D.cap = st.map(x => x[0]); D.own = Array(NZ).fill(0); D.hi = []; D.res = null; D.cap.forEach((z,i) => { D.own[z] = i+1; });
    for (let go = 1; go;){ go = 0; for (let i = 0; i < 14; i++) if (this.wcN(D,i) < nb[i]){ let z = F[i].find(y => !D.own[y]); if (z === undefined){ F[i] = []; D.own.forEach((o,y) => { if (o === i+1) F[i].push(...CARTE.a[y]); }); z = F[i].find(y => !D.own[y] && !st.some((x,j) => j !== i && x.includes(y) && this.wcN(D,j) < Math.min(3,nb[j]))); } if (z !== undefined){ D.own[z] = i+1; go = 1; } } }
    this.q.exec("DELETE FROM wmsgs WHERE dv=?",D.id); this.wcSave(D); },
  wcSet(D){ this.dv.set(D.id,D); D.sl.forEach((c,i) => { if (c) this.wm.set(c,[D.id,i]); }); },
  wcSave(D){ this.wcSet(D); const {col,...o} = D; this.q.exec("INSERT INTO wdiv VALUES(?,?) ON CONFLICT(id) DO UPDATE SET j=excluded.j",D.id,JSON.stringify(o)); },

  /* ---------- horloge : 20h00 clans sans match placés, 20h30 bataille, 21h03 fin et conquêtes, 21h04 nouvelles attaques ---------- */
  wcAt(d,s){ return s === 0 ? at(d,20,30) : at(d,21,s === 1 ? 3 : 4); },
  wcNext(){ const x = this.wx; return !x ? Infinity : x.s === 0 && !x.f ? at(x.d,20,0) : x.t; },
  wcRoll(){ const n = this.now(); if (this.env.DEV && this.wx) this.wx.f = 0; if (n < this.wcNext() && this.wx) return; if (!this.wx){ const k = this.meta("cup"); if (k) this.wx = {d:Math.floor(k/3),s:k%3}; else { const t = this.today(), d = n < at(t,20,30) ? t : t+1; this.wx = {d,s:0}; this.ctx.storage.transactionSync(() => { this.wcBuild(this.season(d),d); this.meta("cup",d*3); }); } this.wx.t = this.wcAt(this.wx.d,this.wx.s); }
    if (this.wx.s === 0 && !this.wx.f && n >= at(this.wx.d,20,0)){ this.wx.f = 1; if (n < this.wx.t) for (const D of [...this.dv.values()]) if (!D.st && !D.pre) try { this.ctx.storage.transactionSync(() => this.wcFill(D)); this.wcPush(D); } catch(e){ console.error("coupe 20h",D.id,e && e.stack); this.wcSet(JSON.parse(this.one("SELECT j FROM wdiv WHERE id=?",D.id).j)); } }
    let k = 0; while (n >= this.wx.t && k++ < 400){ const {d,s} = this.wx; this.flushAll(); try { this.ctx.storage.transactionSync(() => { this[["wcLock","wcClose","wcDraw"][s]](d); this.meta("cup",s === 2 ? (d+1)*3 : d*3+s+1); }); } catch(e){ /* rien n'est enregistré à moitié : on relit la base et on réessaie dans une minute ; le championnat continue */ console.error("coupe",d,s,e && e.stack); this.ec.clear(); this.bt.clear(); this.hc.clear(); this.wcInit(); this.wx = {d,s,t:n+6e4}; return; } this.wx = s === 2 ? {d:d+1,s:0} : {d,s:s+1}; this.wx.t = this.wcAt(this.wx.d,this.wx.s); }
    if (k) for (const D of this.dv.values()) this.wcPush(D); },
  wcOff(d){ const e = this.d0+this.season(d)*ECO.SEASON-1, w = (e+3)%7, u = w === 6 ? e : e-w-1; return d === u || d === u-1; },
  wcLive(B){ return B.d === this.today() && this.wx && this.wx.d === B.d && this.wx.s === 1; },

  /* ---------- force et divisions ----------
     force = joueurs actifs + niveau moyen, le niveau d'un joueur comptant jusqu'à 30 */
  wcAct(c){ const t = this.now()-2592e5; return this.members(c).filter(x => this.on.has(x.id) || x.ts > t); },
  wcForce(c){ const a = this.wcAct(c), m = a.length ? a : this.members(c); return m.length ? Math.round((a.length+m.reduce((s,x) => s+Math.min(30,x.lv),0)/m.length)*10)/10 : 1; },
  wcF(D,i){ return i < 0 ? D.ai.reduce((a,b) => a+b,0)/14 : D.sl[i] ? this.wcForce(D.sl[i]) : D.ai[i]; },
  wcOf(c){ if (!c || !this.wx) return null; let r = this.wm.get(c); if (!r){ if (!this.one("SELECT 1 FROM clans WHERE id=?",c)) return null; this.wcJoin(c); r = this.wm.get(c); } return r ? {D:this.dv.get(r[0]),i:r[1]} : null; },
  wcBlank(id,s,d){ const st = mix(CARTE.c.slice()), D = {id,n:3,s,d,...vide(),sl:Array(14).fill(0),ai:Array(14).fill(1),own:Array(NZ).fill(0),cap:st.map(x => x[0]),b0:st,cn:Array(14).fill(""),rn:Array(14).fill(0),pts:Array(14).fill(0),pr:Array(14).fill(0),al:[],hi:[],res:null}; st.forEach((x,i) => x.forEach(z => { D.own[z] = i+1; })); return D; },
  wcAI(D){ const f = D.sl.filter(Boolean).map(c => this.wcForce(c)), a = f.length ? f.reduce((x,y) => x+y)/f.length : 5; D.ai = D.ai.map(() => Math.max(1,Math.round(a*rnd(.8,1.2)*10)/10)); },
  /* nouvelle saison : divisions par force ; les 3 premiers montent, les 3 derniers descendent */
  wcBuild(s,d){ const old = new Map(), md = D => { const f = D.sl.filter(Boolean).map(c => this.wcForce(c)); return f.reduce((a,x) => a+x,0)/Math.max(1,f.length); }; [...this.dv.values()].map(D => [md(D),D]).sort((a,b) => b[0]-a[0] || a[1].id-b[1].id).forEach(([,D],t) => { const T = this.wcRank(D); D.sl.forEach((c,i) => { if (c) old.set(c,{t:t+1,p:T.indexOf(i)+1,n:D.cn[i]}); }); });
    const L = this.all("SELECT DISTINCT c.id FROM clans c JOIN players p ON p.clan=c.id").map(({id}) => { const f = this.wcForce(id), o = old.get(id); return {id,f,o,r:f*(!o ? 1 : o.p <= 3 ? 1.2 : o.p >= 12 ? .8 : 1)}; });
    L.sort((a,b) => b.r-a.r || (a.o ? a.o.t : 1e6)-(b.o ? b.o.t : 1e6) || (a.o ? a.o.p : 99)-(b.o ? b.o.p : 99) || a.id-b.id);
    const G = []; for (const x of L){ const g = G[G.length-1]; if (g && g.length < 14 && g.every(y => proche(y.f,x.f))) g.push(x); else G.push([x]); }
    this.q.exec("DELETE FROM wdiv"); this.dv.clear(); this.wm.clear();
    /* les annonces suivent la division ; le tchat des joueurs, commun à tous les clans, reste */
    if (old.size) this.q.exec("DELETE FROM wmsgs WHERE dv>0");
    G.forEach((g,k) => { const D = this.wcBlank(k+1,s,d); mix([...Array(14).keys()]).slice(0,g.length).forEach((i,j) => { const x = g[j]; D.sl[i] = x.id; if (x.o){ D.cn[i] = x.o.n; if (x.o.t > k+1) D.pr[i] = d+7; } }); this.wcAI(D); this.wcSave(D); this.wcSay(D,"sai",[s]); }); },
  /* nouveau clan en cours de saison : il prend la place d'un clan de recrues, 3 zones, protégé 7 jours */
  wcJoin(c){ const f = this.wcForce(c), d = this.wx.d; let D = null, v = 1e9; for (const E of this.dv.values()){ const g = E.sl.filter(Boolean).map(x => this.wcForce(x)); if (g.length < 14 && g.every(x => proche(x,f))){ const a = g.length ? Math.abs(g.reduce((x,y) => x+y)/g.length-f) : 50; if (a < v){ v = a; D = E; } } }
    const neuf = !D; if (neuf){ D = this.wcBlank(Math.max(0,...this.dv.keys())+1,this.season(d),d); D.sl[0] = c; this.wcAI(D); }
    /* de préférence la place d'un clan de recrues sans match ce soir */
    const own0 = i => D.b0[i].filter(z => D.own[z] === i+1).length; let i = D.sl.indexOf(c); if (i < 0) i = [...Array(14).keys()].filter(k => !D.sl[k]).sort((a,b) => (this.wcDu(D,a) ? 1 : 0)-(this.wcDu(D,b) ? 1 : 0) || own0(b)-own0(a) || (D.sl[this.wcOpp(D,a)] ? 1 : 0)-(D.sl[this.wcOpp(D,b)] ? 1 : 0))[0];
    D.sl[i] = c; D.own.forEach((o,z) => { if (o === i+1) D.own[z] = 0; }); D.own[D.cap[i]] = i+1; for (const z of [...D.b0[i].slice(1),...CARTE.a[D.cap[i]]]) if (this.wcN(D,i) < 3 && !D.own[z]) D.own[z] = i+1;
    D.cn[i] = ""; D.rn[i] = 0; D.pts[i] = 0; D.pr[i] = d+7; D.al = D.al.filter(x => x.a !== i && x.b !== i); D.hi = D.hi.filter(x => x[2] !== i && x[3] !== i); D.vt[i] = {}; D.tg[i] = D.lk[i] = -1; D.st = this.wx.s;
    if (!D.st){ /* avant la bataille : le match de l'ancien clan de recrues est annulé, l'autre clan redevient libre ou garde sa cible neutre */ const e = this.wcDu(D,i); if (e){ const j = e[0] === i ? e[1] : e[0]; D.du.splice(D.du.indexOf(e),1); if (j >= 0){ if (D.tg[j] >= 0 && !D.own[D.tg[j]]) D.du.push([j,-1]); else D.tg[j] = -1; } } if (this.now() >= at(d,20,0)) this.wcFill(D); }
    else if (neuf){ this.wcFill(D); D.lk = D.tg.slice(); }
    this.wcSave(D); this.wcSay(D,"arr",[this.wcNm(D,i)],i); this.wcPush(D); },
  wcGone(c){ const r = this.wm.get(c); if (!r) return; this.wm.delete(c); const D = this.dv.get(r[0]); D.sl[r[1]] = 0; D.cn[r[1]] = ""; D.vt[r[1]] = {}; D.al = D.al.filter(x => x.a !== r[1] && x.b !== r[1]); if (!D.sl.some(Boolean)){ this.dv.delete(D.id); this.q.exec("DELETE FROM wdiv WHERE id=?",D.id); this.q.exec("DELETE FROM wmsgs WHERE dv=?",D.id); return; } this.wcSave(D); this.wcPush(D); },

  /* ---------- carte ---------- */
  wcN(D,i){ let n = 0; for (const o of D.own) if (o === i+1) n++; return n; },
  wcRank(D){ const n = D.sl.map((_,i) => this.wcN(D,i)); return [...Array(14).keys()].sort((a,b) => n[b]-n[a] || D.pts[b]-D.pts[a] || a-b); },
  wcDu(D,i){ return D.du.find(x => x.includes(i)); },
  wcOpp(D,i){ const p = this.wcDu(D,i); return p ? p[0] === i ? p[1] : p[0] : -1; },
  wcAlly(D,a,b){ const n = this.now(); return D.al.find(x => (x.a === a && x.b === b || x.a === b && x.b === a) && x.st && !(x.e && x.e <= n)); },
  wcTidy(D){ const n = this.now(); D.al = D.al.filter(x => !(x.e && x.e <= n)); },
  /* zones attaquables : toujours voisines du territoire, neutres ou à un clan ; jamais une capitale, un allié ou un clan protégé.
     Un clan joue un seul match par soir : un clan déjà en bataille contre un autre n'est plus attaquable, et un clan attaqué ne peut viser que son attaquant ou une zone neutre */
  wcOk(D,i){ if (this.wcN(D,i) >= CAP) return []; const S = new Set(), e = this.wcDu(D,i), o = this.wcOpp(D,i), can = {}; D.own.forEach((w,z) => { if (w === i+1) for (const y of CARTE.a[z]){ const v = D.own[y]-1; if (v === i) continue; if (v >= 0 && can[v] === undefined) can[v] = D.pr[v] <= D.d && !this.wcAlly(D,i,v) && (e && o >= 0 ? o === v : this.wcOpp(D,v) < 0); if (v < 0 || can[v] && !D.cap.includes(y)) S.add(y); } }); return [...S].sort((a,b) => a-b); },
  wcNeed(n){ return n >= CAP ? 99 : n >= 10 ? 4 : n >= 7 ? 2 : 1; },
  /* zones en tête du vote */
  wcTop(D,i,ok = this.wcOk(D,i)){ const n = {}; for (const p in D.vt[i]){ const z = D.vt[i][p][0]; if (ok.includes(z)) n[z] = (n[z]||0)+1; } const L = Object.keys(n).map(Number), m = Math.max(0,...L.map(z => n[z])); return {T:L.filter(z => n[z] === m),m}; },
  /* voix qu'il faut pour lancer l'attaque : plus de la moitié des joueurs actifs du clan */
  wcMaj(c){ return Math.floor(Math.max(1,this.wcAct(c).length)/2)+1; },
  wcAuto(D,i,ok = this.wcOk(D,i)){ const a = D.pr[i] > D.d ? [] : ok.filter(z => D.own[z]), b = a.length ? a : ok.filter(z => !D.own[z]); return b.length ? b[ri(b.length)] : -1; },
  /* zone à moi attaquée ce soir */
  wcThr(D,i){ const o = this.wcOpp(D,i); if (o < 0 || D.st > 1) return -1; const z = D.st ? D.lk[o] : D.tg[o]; return z >= 0 && D.own[z] === i+1 ? z : -1; },
  wcWarn(D){ for (let i=0;i<14;i++) if (D.sl[i]){ const z = this.wcThr(D,i); if (z >= 0 && D.th[i] !== z){ D.th[i] = z; this.cast(D.sl[i],{t:"wca",z,n:this.wcNm(D,this.wcOpp(D,i))}); } } },

  /* ---------- attaquer une zone crée le match contre le clan qui la possède ---------- */
  wcHit(D,i,z){ const j = D.own[z]-1, e = this.wcDu(D,i); D.tg[i] = z; if (e){ if (j < 0 || this.wcOpp(D,i) >= 0) return; D.du.splice(D.du.indexOf(e),1); } const f = j < 0 ? null : this.wcDu(D,j); if (f){ /* il attaquait une zone neutre : l'attaquant prend la place de la garnison */ f[1] = i; this.wcPlug(D,f); } else D.du.push([i,j]); /* attaquer un clan met fin à sa propre protection */ if (j >= 0 && D.pr[i] > D.d) D.pr[i] = D.d; },
  wcLance(D,i,z){ const j = D.own[z]-1, A = this.wcNm(D,i); this.wcHit(D,i,z); this.wcWarn(D); this.wcSave(D); this.cast(D.sl[i],{t:"wcs",z,n:j < 0 ? "" : this.wcNm(D,j)}); this.wcSay(D,j < 0 ? "neu" : "att",[A,z+1,j < 0 ? "" : this.wcNm(D,j)],i); this.wcPush(D); },
  /* 20h00 : un clan sans match attaque la zone en tête de son vote, sinon une zone au hasard */
  wcFill(D){ D.pre = 1; const L = mix([...Array(14).keys()]), T = []; for (const i of [...L.filter(i => D.sl[i]),...L.filter(i => !D.sl[i])]) if (!this.wcDu(D,i)){ const v = D.sl[i] ? this.wcTop(D,i).T : [], z = v.length ? v[ri(v.length)] : this.wcAuto(D,i); if (z < 0) D.du.push([i,-1]); else { const n = D.own[z] ? this.wcNm(D,D.own[z]-1) : ""; this.wcHit(D,i,z); if (D.sl[i]) T.push([D.sl[i],{t:"wcs",z,n}]); } }
    this.wcWarn(D); this.wcSave(D); for (const [c,m] of T) this.cast(c,m); const V = D.du.filter(p => p[1] >= 0); if (V.length) this.wcSay(D,"due",[V.map(p => this.wcNm(D,p[0])+" - "+this.wcNm(D,p[1])).join(", ")]); },
  wcNew(D,d){ this.wcTidy(D); D.d = d; Object.assign(D,vide()); },
  wcLock(d){ for (const D of this.dv.values()){ if (!D.pre) this.wcFill(D); /* clan attaqué qui a voté sans lancer : sa cible est la zone en tête */ D.sl.forEach((c,i) => { if (c && D.tg[i] < 0){ const v = this.wcTop(D,i).T; if (v.length) this.wcHit(D,i,v[ri(v.length)]); } }); D.lk = D.tg.slice(); D.st = 1; this.wcWarn(D); this.wcSave(D); D.sl.forEach((c,i) => { if (c) this.cast(c,{t:"wcg",o:this.wcNm(D,this.wcOpp(D,i)),z:D.lk[i]}); }); } },
  wcDraw(d){ if (this.season(d+1) !== this.season(d)) return this.wcBuild(this.season(d+1),d+1); for (const D of this.dv.values()){ this.wcNew(D,d+1); this.wcSave(D); if (this.wcOff(d+1)) this.wcSay(D,"off",[]); } },

  /* ---------- bataille : les mêmes 11 lignes 2 contre 2, à part de celle de 18h30 ---------- */
  cupB(c){ const r = this.wcOf(c); if (!r) return null; const p = this.wcDu(r.D,r.i); return p ? this.wcBat(r.D,p) : null; },
  wcAv(D,p){ const L = p.flatMap(i => D.sl[i] ? this.members(D.sl[i]).map(x => x.lv) : []); return L.length ? L.reduce((x,y) => x+y)/L.length : 1; },
  wcU(av){ const ic = mix(ICONS.slice()), K = mix([...Array(BOTS).keys()]); return Array.from({length:BOTS},(_,i) => { const l = this.blv(av); return {p:0,n:"",l,bl:l,c:ic[i],d:0,s:3,k:K[i]+1}; }); },
  wcSit(D,B,s){ const c = D.sl[B.s[s]]; if (c) for (const m of mix(this.members(c))) this.seat(B,m.id,c); },
  wcBat(D,[a,b]){ const id = "W"+D.s+"."+D.id+":"+D.d+":"+a; let B = this.bt.get(id); if (!B){ const r = this.one("SELECT j FROM battles WHERE id=?",id); if (r){ B = JSON.parse(r.j); this.bt.set(id,B); } } if (B){ if (B.s[1] !== b && !B.end) this.wcSide(D,B,1,b); return B; }
    const av = this.wcAv(D,[a,b]); B = {id,v:2,cup:1,dv:D.id,lg:0,d:D.d,s:[a,b],h:[Array(LINES).fill(0),Array(LINES).fill(0)],hp:this.none(),u:[this.wcU(av),this.wcU(av)]}; this.bt.set(id,B); this.wcKeep(D,B,0,a); this.wcKeep(D,B,1,b); this.wcSit(D,B,0); this.wcSit(D,B,1); this.save(B); return B; },
  /* un clan prend la place de la garnison dans une bataille déjà préparée */
  wcPlug(D,f){ const id = "W"+D.s+"."+D.id+":"+D.d+":"+f[0]; if (!this.bt.has(id) && !this.one("SELECT 1 FROM battles WHERE id=?",id)) return; this.wcBat(D,f); },
  wcSide(D,B,k,i){ B.s[k] = i; B.h[k] = Array(LINES).fill(0); B.hp[k] = this.none()[k]; B.u[k] = this.wcU(this.wcAv(D,B.s)); this.wcKeep(D,B,k,i); this.wcSit(D,B,k); this.save(B); this.push(B); },
  /* l'adversaire du soir a changé : les points déjà joués par le clan le suivent dans sa nouvelle bataille */
  wcKeep(D,B,k,i){ const c = D.sl[i], pre = "W"+D.s+"."+D.id+":"+D.d+":"; if (!c) return; for (const r of this.all("SELECT id FROM battles WHERE day=?",D.d)){ if (r.id === B.id || !r.id.startsWith(pre)) continue; let O = this.bt.get(r.id); if (!O){ O = JSON.parse(this.one("SELECT j FROM battles WHERE id=?",r.id).j); this.bt.set(r.id,O); } const q = O.s.indexOf(i); if (q < 0 || O.end || !O.u[q].some(x => x.p && (this.one("SELECT clan FROM players WHERE id=?",x.p)||{}).clan === c)) continue;
      B.u[k] = O.u[q]; B.h[k] = O.h[q]; B.hp[k] = O.hp[q]; O.s[q] = -2; O.u[q] = this.wcU(1); O.h[q] = Array(LINES).fill(0); O.hp[q] = this.none()[q]; this.save(O); for (const [p,a] of this.wt) if (a.b === O.id && a.s === q){ a.b = B.id; a.s = k; const w = this.on.get(p), t = w && w.deserializeAttachment(); if (t){ t.b = B.id; t.s = k; w.serializeAttachment(t); } B.full = true; } return; } },
  wcHere(p){ const c = this.me(p).clan, b = c && this.cupB(c); if (!b) return null; const s = this.side(b,c); if (s < 0) return null; let i = b.u[s].findIndex(x => x.p === p); if (i < 0){ this.seat(b,p,c); i = b.u[s].findIndex(x => x.p === p); } return i < 0 ? null : {b,s,i,x:b.u[s][i]}; },
  /* pas de bataille ouverte pour ce clan : le tirage est refusé, l'énergie reste */
  wcShutB(p){ const h = this.wcHere(p); return !h || !!h.b.end; },
  /* le joueur regarde-t-il la bataille de la Coupe ? */
  wcOn(p){ const a = this.wt.get(p); return !!a && String(a.b)[0] === "W"; },
  wcFree(p,c){ const r = this.wm.get(c); if (!r) return; for (const B of this.bt.values()) if (B.cup && B.dv === r[0]) for (const s of [0,1]) for (const x of B.u[s]) if (x.p === p){ B.h[s][B.u[s].indexOf(x)>>1] += x.d; Object.assign(x,{p:0,n:"",d:0,s:3,l:x.bl}); B.dirty = true; this.push(B); } const D = this.dv.get(r[0]); if (D && D.vt[r[1]] && D.vt[r[1]][p]){ delete D.vt[r[1]][p]; this.wcSave(D); this.wcPush(D); } },

  /* ---------- 21h03 : résultat et conquête, enregistrés ensemble ---------- */
  wcClose(d){ const R = this.round(d), off = this.wcOff(d), f2 = off ? 2 : 1; for (const D of this.dv.values()){ const first = this.wcRank(D)[0], F = D.sl.map((_,i) => this.wcF(D,i)), G = this.wcF(D,-1), res = [];
      for (const [a,b] of D.du){ let sec, z = null; if (D.sl[a] || D.sl[b]){ const B = this.wcBat(D,[a,b]); B.go = 1; B.end = 1; [z,sec] = this.count(i => [this.sec(B,0,i),this.sec(B,1,i)]); this.save(B); B.full = true; if (this.wt.size) this.push(B); } else { const k = F[a]/(F[a]+(b < 0 ? G : F[b])); sec = [0,0]; for (let i=0;i<LINES;i++) sec[Math.random() < .25+.5*k ? 0 : 1]++; } res.push([a,b,sec[0],sec[1],-1,-1,z]); }
      /* une zone neutre visée par deux vainqueurs va au plus net */
      for (const r of res.slice().sort((x,y) => Math.abs(y[2]-y[3])-Math.abs(x[2]-x[3]))){ const [a,b,sa,sb] = r, def = i => i >= 0 && D.own[D.lk[i === a ? b : a]] === i+1; if (sa === sb){ for (const i of [a,b]) if (def(i)) D.pts[i] += 5; continue; }
        const w = sa > sb ? a : b, l = w === a ? b : a; /* la garnison tient : la zone reste neutre */ if (w < 0) continue; const n = this.wcN(D,w), lead = Math.abs(sa-sb), dw = def(w); if (dw || n >= CAP) D.pts[w] += 5; if (F[l] > F[w]) D.pts[w] += 5; if (lead < this.wcNeed(n)) continue;
        let t = D.lk[w]; /* clan attaqué sans cible : il garde sa zone, rien de plus */ if (t < 0) continue; const ok = this.wcOk(D,w); if (!ok.includes(t)){ /* zone neutre prise le même soir par un vainqueur plus net */ const m = ok.filter(z => !D.own[z]); t = m.length ? m[ri(m.length)] : -1; } if (t < 0) continue; const from = D.own[t]-1; D.own[t] = w+1; D.pts[w] += 10*f2; r[w === a ? 4 : 5] = t; D.hi.unshift([d,t,from,w]);
        /* prime : une zone prise au premier de la carte */
        if (from === first){ D.pts[w] += 5; if (D.sl[w]) for (const x of this.wcAct(D.sl[w])){ const W = this.w(x.id), mo = ECO.share(W.lv,.5); W.mo += mo; ECO.note(W,this.now(),"wprime",{mo}); this.tellp(x.id,{k:"wp",mo,z:t}); } }
        this.wcSay(D,from < 0 ? "pri" : "vol",[this.wcNm(D,w),t+1,from < 0 ? "" : this.wcNm(D,from)],w); }
      D.hi.length = Math.min(D.hi.length,150); D.res = {d,off:off ? 1 : 0,r:res}; D.st = 2; if (R === ECO.SEASON) this.wcEnd(D); this.wcSave(D); }
    this.flushAll(); },
  /* fin de saison : récompenses une seule fois par joueur et par saison */
  wcEnd(D){ const T = this.wcRank(D); D.fin = T.map(i => [this.wcNm(D,i),this.wcN(D,i),D.pts[i]]); T.forEach((i,k) => { const c = D.sl[i], p = k+1; if (!c) return; if (p === 1) this.q.exec("UPDATE clans SET wcr=wcr+1 WHERE id=?",c); if (p <= 3) this.q.exec("UPDATE clans SET wfr=CASE WHEN wfr=0 OR wfr>? THEN ? ELSE wfr END WHERE id=?",p,p,c); if (p <= 3){ this.cl = null; this.cast(c,{t:"clan",clan:this.clan(c)}); }
      for (const x of this.wcAct(c)){ const w = this.w(x.id); if (w.wg >= D.s) continue; w.wg = D.s; const r = lot(p), mo = ECO.share(w.lv,r.mo); w.go += r.go; w.en += r.en; w.mo += mo; if (p === 1) (w.ti || (w.ti = [])).push([D.s,D.id]); ECO.note(w,this.now(),"wseason",{i:p,go:r.go,en:r.en,mo}); this.tellp(x.id,{k:"ws",p,s:D.s,dv:D.id,go:r.go,en:r.en,mo}); } });
    this.wcSay(D,"cha",[this.wcNm(D,T[0]),D.s],T[0]); if (D.sl[T[0]]){ this.cl = null; } },

  /* ---------- ce que reçoit le téléphone ---------- */
  wcNm(D,i){ if (i < 0) return "Garnison"; const c = D.sl[i] && this.one("SELECT name FROM clans WHERE id=?",D.sl[i]); return c ? c.name : "Clan IA "+String(i+1).padStart(2,"0"); },
  /* couleur bien visible et différente pour chaque clan */
  wcCol(D){ const o = Array(14).fill(""), U = [], far = c => Math.min(999,...U.map(u => dist(u,c))); D.sl.forEach((c,i) => { if (c){ const k = this.one("SELECT color FROM clans WHERE id=?",c).color; if (/^#[0-9a-f]{6}$/i.test(k) && lum(k) > 60 && far(k) > 110){ o[i] = k; U.push(k); } } }); for (let i=0;i<14;i++) if (!o[i]){ const k = PAL.slice().sort((x,y) => far(y)-far(x))[0]; o[i] = k; U.push(k); } return o; },
  /* pour un téléphone resté ouvert sur l'ancien écran, qui attend un adversaire pour chaque clan */
  wcOld(D){ const P = D.du.filter(p => p[1] >= 0), r = [...Array(14).keys()].filter(i => !P.some(p => p.includes(i))); return [...P,...r.filter((_,k) => k%2 === 0).map((x,k) => [x,r[2*k+1]])]; },
  wcCom(D){ const col = this.wcCol(D), n = this.wcRank(D); return {mp:3,dv:D.id,nd:this.dv.size,s:D.s,d:D.d,r:this.round(D.d),off:this.wcOff(D.d) ? 1 : 0,st:D.st,a:this.wcAt(D.d,0),b:this.wcAt(D.d,1),c:this.wcAt(D.d,2),h:at(D.d,20,0),own:D.own,cap:D.cap,dw:D.du,du:this.wcOld(D),rk:n,res:D.res,fin:D.fin||null,al:D.al.filter(x => x.st),hi:D.hi.slice(0,60),tm:D.sl.map((c,i) => { const r = c && this.one("SELECT name,color,wcr,wfr FROM clans WHERE id=?",c), a = AI[i]; return {n:r ? r.name : this.wcNm(D,i),i:r ? ini(r.name) : String(i+1).padStart(2,"0"),c:col[i],k:r ? "i-skull" : a[1],h:c,f:this.wcF(D,i),p:D.pts[i],cn:D.cn[i],pr:D.pr[i] > D.d ? D.pr[i]-D.d : 0,cr:r ? r.wcr : 0,fr:r ? r.wfr : 0}; })}; },
  wcMe(D,i,p){ const ok = D.st || D.tg[i] >= 0 ? [] : this.wcOk(D,i), t = this.wcTop(D,i,ok), c = this.one("SELECT chief FROM clans WHERE id=?",D.sl[i]); return {me:i,ok,vt:Object.entries(D.vt[i]).map(([k,v]) => [+k,v[1],v[0]]),top:t.T,mj:this.wcMaj(D.sl[i]),tg:D.st ? D.lk[i] : D.tg[i],thr:this.wcThr(D,i),ch:c && c.chief === p ? 1 : 0,rn:D.rn[i] !== D.s ? 1 : 0,ask:D.al.filter(x => !x.st && (x.a === i || x.b === i))}; },
  wcTo(p,com){ const c = this.me(p).clan, r = c && this.wcOf(c); this.send(p,{t:"wc",now:this.now(),v:r ? {...(com || this.wcCom(r.D)),...this.wcMe(r.D,r.i,p)} : null}); },
  wcAll(D,f){ for (const c of D.sl) if (c) for (const x of this.members(c)) if (this.on.has(x.id)) f(x.id); },
  wcPush(D){ let com = null; this.wcAll(D,p => { this.wcTo(p,com || (com = this.wcCom(D))); }); },
  on_wc(p){ if (this.allow("W"+p,20,2e4)) this.wcTo(p); },

  /* ---------- vote, capitale, alliances ---------- */
  wcErr(p,m){ this.send(p,{t:"err",m}); },
  wcMy(p){ const c = this.me(p).clan, r = c && this.wcOf(c); if (!r) return null; r.c = c; r.ch = this.one("SELECT chief FROM clans WHERE id=?",c).chief === p; return r; },
  on_wcv(p,m){ const r = this.wcMy(p); if (!r || !this.allow("V"+p,30,2e4)) return; const {D,i} = r, z = int(m.z,0,NZ-1); if (D.st) return this.wcErr(p,"Les attaques sont fermées."); if (D.tg[i] >= 0) return this.wcErr(p,"L'attaque est déjà lancée."); if (!this.wcOk(D,i).includes(z)) return this.wcErr(p,"Cette zone n'est pas attaquable."); D.vt[i][p] = [z,this.me(p).name]; const t = this.wcTop(D,i); if (t.T.length === 1 && t.m >= this.wcMaj(r.c)) return this.wcLance(D,i,t.T[0]); this.wcSave(D); this.wcClan(D,r.c); },
  /* le chef lance l'attaque sur une zone en tête du vote */
  on_wck(p,m){ const r = this.wcMy(p); if (!r || !r.ch || !this.allow("V"+p,30,2e4)) return; const {D,i} = r, z = int(m.z,0,NZ-1); if (D.st || D.tg[i] >= 0 || !this.wcTop(D,i).T.includes(z)) return; this.wcLance(D,i,z); },
  wcClan(D,c){ const o = this.wcCom(D); for (const x of this.members(c)) if (this.on.has(x.id)) this.wcTo(x.id,o); },
  on_wcn(p,m){ const r = this.wcMy(p); if (!r || !r.ch || !this.allow("N"+p,10,6e4)) return; const {D,i} = r, n = clean(m.n,16); if (D.rn[i] === D.s) return this.wcErr(p,"Nom déjà changé cette saison."); if (n.length < 2 || insulte(n)) return this.wcErr(p,"Ce nom est refusé."); D.cn[i] = n; D.rn[i] = D.s; this.wcSave(D); this.wcSay(D,"cap",[this.wcNm(D,i),n],i); this.wcPush(D); },
  /* alliance (jusqu'à rupture) ou trêve de 3 jours ; 3 alliés au plus ; rupture : 24 h avant de pouvoir attaquer */
  on_wcl(p,m){ const r = this.wcMy(p); if (!r || !r.ch || !this.allow("L"+p,20,6e4)) return; const {D,i} = r, o = int(m.o,0,13), n = this.now(); if (o === i) return; this.wcTidy(D); const x = D.al.find(y => y.a === i && y.b === o || y.a === o && y.b === i), nb = k => D.al.filter(y => y.st && (y.a === k || y.b === k)).length, A = this.wcNm(D,i), B = this.wcNm(D,o), duel = this.wcOpp(D,i) === o && D.st < 2;
    const go = y => { if (nb(y.a) >= 3 || nb(y.b) >= 3) return this.wcErr(p,"3 alliés au maximum par clan."); y.st = 1; y.e = y.k === "t" ? n+72*H : 0; this.wcSay(D,y.k === "t" ? "alt" : "ala",[this.wcNm(D,y.a),this.wcNm(D,y.b)]); };
    if (duel && (m.a === "ask" || m.a === "yes")) return this.wcErr(p,"Vos clans se battent ce soir. Alliance possible à partir de 21h04.");
    if (m.a === "ask"){ if (x) return; if (nb(i) >= 3) return this.wcErr(p,"3 alliés au maximum par clan."); const y = {a:i,b:o,k:m.k === "t" ? "t" : "a",by:i,st:0,ts:n,e:n+48*H}; D.al.push(y); if (!D.sl[o]){ if (this.wcRank(D)[0] === i){ D.al.pop(); return this.wcErr(p,B+" refuse de s'allier avec le premier de la carte."); } go(y); if (!y.st) D.al.pop(); } else this.cast(D.sl[o],{t:"wcp",n:A,k:y.k}); }
    else if (m.a === "yes"){ if (!x || x.st || x.by === i) return; go(x); }
    else if (m.a === "no"){ if (!x || x.st) return; D.al.splice(D.al.indexOf(x),1); }
    else if (m.a === "end"){ if (!x || x.st !== 1) return; x.st = 2; x.e = Math.min(x.e || Infinity,n+24*H); this.wcSay(D,"rom",[A,B]); }
    this.wcSave(D); this.wcPush(D); },

  /* ---------- tchat Guerre du Monde : tous les clans, toutes les cartes, à part du tchat de clan ----------
     dv = 0 : message d'un joueur, pour tous ; dv > 0 : annonce du jeu pour cette carte (x = phrase et noms). l = langue du message */
  wcL(p){ return this.lp.get(p) || "fr"; },
  wcSay(D,k,a,i = -1){ const r = this.wcPut(D.id,0,"",i >= 0 ? this.wcNm(D,i) : "",i >= 0 ? this.wcCol(D)[i] : "",annonce(k,a,"fr"),"fr",JSON.stringify([k,a])); this.wcAll(D,q => this.send(q,{t:"wcm",x:this.wcRow(r,this.wcL(q))})); },
  wcPut(dv,p,n,cn,co,m,l,x){ const r = this.one("INSERT INTO wmsgs(dv,p,n,cn,co,m,ts,l,x) VALUES(?,?,?,?,?,?,?,?,?) RETURNING *",dv,p,n,cn,co,m,this.now(),l,x); if (r.id%20 === 0){ this.q.exec("DELETE FROM wmsgs WHERE dv=? AND id<(SELECT MIN(id) FROM (SELECT id FROM wmsgs WHERE dv=? ORDER BY id DESC LIMIT 120))",dv,dv); const o = this.one("SELECT MIN(id) i FROM wmsgs").i || 0; this.q.exec("DELETE FROM wtr WHERE m<?",o); this.q.exec("DELETE FROM wrep WHERE m<?",o); } return r; },
  /* ce qu'on envoie : m = texte dans la langue du joueur, o = texte d'origine s'il a été traduit */
  wcRow(r,l,t){ const o = {id:r.id,p:r.p,n:r.n,cn:r.cn,co:r.co,m:r.m,ts:r.ts}; if (r.x){ const [k,a] = JSON.parse(r.x); o.k = k; o.m = annonce(k,a,l); } else if (t && t !== r.m){ o.m = t; o.o = r.m; } return o; },
  /* faut-il traduire ce message pour cette langue ? */
  wcDiff(r,l){ return !!r.p && l !== (r.l || "fr") && /\p{L}{2}/u.test(r.m); },
  /* traduction, gardée pour ne la faire qu'une fois. Limite par jour : on reste dans la part gratuite du service ; au-delà, texte d'origine */
  wcTr(r,l){ const c = this.one("SELECT x FROM wtr WHERE m=? AND l=?",r.id,l); if (c) return Promise.resolve(c.x); const k = r.id+l; let q = this.tr.get(k); if (!q){ q = this.wcAsk(r,l).catch(e => (console.error("traduction",l,String(e).slice(0,200)),"")).finally(() => this.tr.delete(k)); this.tr.set(k,q); this.ctx.waitUntil(q); } return q; },
  async wcAsk(r,l){ const j = Math.floor(Date.now()/864e5), u = this.meta("wn"), used = Math.floor(u/1e6) === j ? u%1e6 : 0; if (used >= QUOTA || !this.allow("Y"+r.p,300,36e5)) return ""; let t, n = 2; const A = this.env.AI;
    if (!A){ if (!this.env.DEV) return ""; t = "["+l+"] "+r.m; } else { const o = await Promise.race([A.run(MODELE,{messages:[{role:"system",content:consigne(nomL(l))},{role:"user",content:r.m}],max_tokens:220,temperature:.2,chat_template_kwargs:{enable_thinking:false}}),new Promise((_,f) => setTimeout(() => f(new Error("trop long")),8000))]); t = o.response || o.choices && o.choices[0] && o.choices[0].message && o.choices[0].message.content; n = Math.ceil(o.usage && o.usage.neurons || 2); }
    const v = this.meta("wn"); this.meta("wn",j*1e6+(Math.floor(v/1e6) === j ? v%1e6 : 0)+n); t = masque(String(t||"").replace(/[\u0000-\u001f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g," ").trim().slice(0,280)); if (t && this.one("SELECT 1 FROM wmsgs WHERE id=?",r.id)) this.q.exec("INSERT OR IGNORE INTO wtr VALUES(?,?,?)",r.id,l,t); return t; },
  /* message d'un joueur : tout de suite à ceux qui ont le tchat ouvert, et aux autres pour la pastille (espacé quand il y a foule) */
  wcTalk(r){ const no = new Set(this.all("SELECT a FROM wblk WHERE b=?",r.p).map(x => x.a)), by = new Map(), add = q => { if (!no.has(q)){ const l = q === r.p ? r.l : this.wcL(q); by.has(l) ? by.get(l).add(q) : by.set(l,new Set([q])); } }, n = Date.now(); for (const [q,ws] of this.cv) if (this.on.get(q) === ws) add(q); else this.cv.delete(q);
    if (this.on.size <= 300 || n-(this.wn||0) > 3e4){ this.wn = n; for (const x of this.all("SELECT id FROM players WHERE clan>0"+(this.on.size <= 300 ? " AND id IN ("+[...this.on.keys()].join(",")+")" : ""))) if (this.on.has(x.id)) add(x.id); }
    const go = (l,S,t) => { const tx = JSON.stringify({t:"wcm",x:this.wcRow(r,l,t)}); for (const q of S) this.send(q,tx); }; let k = 0; for (const [l,S] of [...by].sort((a,b) => b[1].size-a[1].size)) if (this.wcDiff(r,l) && k++ < 12) this.wcTr(r,l).then(t => go(l,S,t)); else go(l,S); },
  on_wlg(p,m,ws,a){ const l = code2(m.l); this.lp.set(p,l); a.l = l; ws.serializeAttachment(a); },
  on_wcm(p,m,ws,a){ const r = this.wcMy(p); if (!r || !this.allow("M"+p,20,2e4)) return; if (ws){ if (m.l) this.lp.set(p,a.l = code2(m.l)); a.c = 1; this.cv.set(p,ws); ws.serializeAttachment(a); } const l = this.wcL(p), L = this.all("SELECT * FROM wmsgs WHERE (dv=0 OR dv=?) AND (p=0 OR p NOT IN (SELECT b FROM wblk WHERE a=?)) ORDER BY id DESC LIMIT 80",r.D.id,p), W = []; const o = L.map(x => { let t; if (x.p !== p && this.wcDiff(x,l)){ const c = this.one("SELECT x FROM wtr WHERE m=? AND l=?",x.id,l); if (c) t = c.x; else if (W.length < 30) W.push(x); } return this.wcRow(x,l,t); }).reverse();
    this.send(p,{t:"wcl",l:o,b:this.all("SELECT k.b id,y.name n FROM wblk k JOIN players y ON y.id=k.b WHERE k.a=?",p)}); if (W.length) this.ctx.waitUntil((async () => { for (let i=0;i<W.length;i+=6){ const g = await Promise.all(W.slice(i,i+6).map(async x => [x,await this.wcTr(x,l)])); const T = g.filter(([x,t]) => t && t !== x.m).map(([x,t]) => this.wcRow(x,l,t)); if (T.length) this.send(p,{t:"wct",l:T}); } })()); },
  /* tchat fermé */
  on_wcz(p,m,ws,a){ a.c = 0; this.cv.delete(p); ws.serializeAttachment(a); },
  on_wcc(p,m){ const r = this.wcMy(p), s = String(m.m||"").replace(/[\u0000-\u001f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g," ").trim().slice(0,140); if (!r || !s) return; if (!this.allow("T"+p,6,1e4)) return this.wcErr(p,"Doucement, un message à la fois."); const u = this.one("SELECT u FROM wmute WHERE p=?",p); if (u && u.u > this.now()) return this.wcErr(p,"Tchat Guerre du Monde coupé pour 24 h après plusieurs signalements."); const t = masque(s); this.wcTalk(this.wcPut(0,p,this.me(p).name,this.wcNm(r.D,r.i),this.wcCol(r.D)[r.i],t,langue(t) || this.wcL(p),null)); },
  on_wcr(p,m){ const r = this.wcMy(p), x = r && this.one("SELECT id,p FROM wmsgs WHERE id=? AND dv=0",int(m.id,1,1e15)); if (!x || !x.p || x.p === p || !this.allow("R"+p,20,36e5)) return; this.q.exec("INSERT OR IGNORE INTO wrep VALUES(?,?)",x.id,p); if (this.one("SELECT COUNT(*) n FROM wrep WHERE m=?",x.id).n >= 3){ this.q.exec("DELETE FROM wmsgs WHERE id=?",x.id); this.q.exec("DELETE FROM wtr WHERE m=?",x.id); this.q.exec("INSERT INTO wmute VALUES(?,?) ON CONFLICT(p) DO UPDATE SET u=excluded.u",x.p,this.now()+24*H); for (const q of this.on.keys()) this.send(q,{t:"wcx",id:x.id}); } },
  on_wcb(p,m){ const b = int(m.id,1,1e12); if (b === p || !this.allow("B"+p,40,6e4)) return; if (m.on){ if (this.one("SELECT 1 FROM players WHERE id=?",b)) this.q.exec("INSERT OR IGNORE INTO wblk VALUES(?,?)",p,b); } else this.q.exec("DELETE FROM wblk WHERE a=? AND b=?",p,b); this.on_wcm(p,{}); }
}; }
