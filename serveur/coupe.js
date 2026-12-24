/* Shadow War : COUPE GUERRE DU MONDE.
   À part du championnat de 18h30 : ses divisions, sa carte, ses batailles (20h30 à 21h03) et ses points ne touchent à rien d'autre.
   Une division D = 14 clans sur une carte de 140 zones :
   sl = clan de chaque place (0 : recrues), own = maître de chaque zone (place+1, 0 : neutre), cap/cn/rn = capitale, son nom, saison du dernier changement,
   du = 7 duels du jour d, st = 0 vote, 1 bataille, 2 résultat, vt/tg/lk = votes, choix du chef, cible retenue, al = alliances et trêves, pr = protégé jusqu'au jour, hi = conquêtes. */
import { CARTE } from "./carte.js";
import { insulte, masque } from "./filtre.js";
export const RW = [{go:100,en:10000,mo:10},{go:60,en:6000,mo:6},{go:40,en:4000,mo:4},{go:20,en:2000,mo:2},{go:10,en:1000,mo:1}], CAP = 12;
export const lot = p => RW[p <= 3 ? p-1 : p <= 7 ? 3 : 4];
const NZ = CARTE.a.length, H = 36e5, PAL = ["#19b6ff","#ff3b46","#2fe07a","#ffc233","#b45cff","#ff7a1a","#19e0d2","#ff5fb4","#9bd12e","#5a7dff","#e8e3d0","#c98b52","#8fb7d9","#c22a68"];
const rgb = c => [1,3,5].map(i => parseInt(c.slice(i,i+2),16)), dist = (a,b) => { const x = rgb(a), y = rgb(b), r = (x[0]+y[0])/2; return Math.sqrt((2+r/256)*(x[0]-y[0])**2+4*(x[1]-y[1])**2+(2+(255-r)/256)*(x[2]-y[2])**2); };
const lum = c => { const x = rgb(c); return .3*x[0]+.59*x[1]+.11*x[2]; };
/* deux forces assez proches pour partager une carte */
export const proche = (a,b) => Math.abs(a-b) <= 8 || Math.max(a,b) <= 1.6*Math.min(a,b);

export function coupe({ECO,AI,ICONS,BOTS,LINES,ri,rnd,int,clean,ini,at,mix}){ return {
  wcInit(){ this.dv = new Map(); this.wm = new Map(); this.wx = null; for (const r of this.all("SELECT j FROM wdiv")) this.wcSet(JSON.parse(r.j)); },
  wcSet(D){ this.dv.set(D.id,D); D.sl.forEach((c,i) => { if (c) this.wm.set(c,[D.id,i]); }); },
  wcSave(D){ this.wcSet(D); const {col,...o} = D; this.q.exec("INSERT INTO wdiv VALUES(?,?) ON CONFLICT(id) DO UPDATE SET j=excluded.j",D.id,JSON.stringify(o)); },

  /* ---------- horloge : 20h30 cible fixée, 21h03 fin et conquêtes, 21h04 nouveaux duels ---------- */
  wcAt(d,s){ return s === 0 ? at(d,20,30) : at(d,21,s === 1 ? 3 : 4); },
  wcNext(){ return this.wx ? this.wx.t : Infinity; },
  wcRoll(){ const n = this.now(); if (this.wx && n < this.wx.t) return; if (!this.wx){ const k = this.meta("cup"); if (k) this.wx = {d:Math.floor(k/3),s:k%3}; else { const t = this.today(), d = n < at(t,20,30) ? t : t+1; this.wx = {d,s:0}; this.ctx.storage.transactionSync(() => { this.wcBuild(this.season(d),d); this.meta("cup",d*3); }); } this.wx.t = this.wcAt(this.wx.d,this.wx.s); }
    let k = 0; while (n >= this.wx.t && k++ < 400){ const {d,s} = this.wx; this.flushAll(); try { this.ctx.storage.transactionSync(() => { this[["wcLock","wcClose","wcDraw"][s]](d); this.meta("cup",s === 2 ? (d+1)*3 : d*3+s+1); }); } catch(e){ /* rien n'est enregistré à moitié : on relit la base et on réessaie dans une minute ; le championnat continue */ console.error("coupe",d,s,e && e.stack); this.ec.clear(); this.bt.clear(); this.hc.clear(); this.wcInit(); this.wx = {d,s,t:n+6e4}; return; } this.wx = s === 2 ? {d:d+1,s:0} : {d,s:s+1}; this.wx.t = this.wcAt(this.wx.d,this.wx.s); }
    if (k) for (const D of this.dv.values()) this.wcPush(D); },
  wcOff(d){ const e = this.d0+this.season(d)*ECO.SEASON-1, w = (e+3)%7, u = w === 6 ? e : e-w-1; return d === u || d === u-1; },
  wcLive(B){ return B.d === this.today() && this.wx && this.wx.d === B.d && this.wx.s === 1; },

  /* ---------- force et divisions ----------
     force = joueurs actifs + niveau moyen, le niveau d'un joueur comptant jusqu'à 30 */
  wcAct(c){ const t = this.now()-2592e5; return this.members(c).filter(x => this.on.has(x.id) || x.ts > t); },
  wcForce(c){ const a = this.wcAct(c), m = a.length ? a : this.members(c); return m.length ? Math.round((a.length+m.reduce((s,x) => s+Math.min(30,x.lv),0)/m.length)*10)/10 : 1; },
  wcF(D,i){ return D.sl[i] ? this.wcForce(D.sl[i]) : D.ai[i]; },
  wcOf(c){ if (!c || !this.wx) return null; let r = this.wm.get(c); if (!r){ if (!this.one("SELECT 1 FROM clans WHERE id=?",c)) return null; this.wcJoin(c); r = this.wm.get(c); } return r ? {D:this.dv.get(r[0]),i:r[1]} : null; },
  wcBlank(id,s,d){ const st = mix(CARTE.c.slice()), D = {id,s,d,st:0,sl:Array(14).fill(0),ai:Array(14).fill(1),own:Array(NZ).fill(0),cap:st.map(x => x[0]),b0:st,cn:Array(14).fill(""),rn:Array(14).fill(0),pts:Array(14).fill(0),pr:Array(14).fill(0),du:[],vt:[],tg:[],lk:[],th:[],al:[],hi:[],res:null}; st.forEach((x,i) => x.forEach(z => { D.own[z] = i+1; })); return D; },
  wcAI(D){ const f = D.sl.filter(Boolean).map(c => this.wcForce(c)), a = f.length ? f.reduce((x,y) => x+y)/f.length : 5; D.ai = D.ai.map(() => Math.max(1,Math.round(a*rnd(.8,1.2)*10)/10)); },
  /* nouvelle saison : divisions par force ; les 3 premiers montent, les 3 derniers descendent */
  wcBuild(s,d){ const old = new Map(), md = D => { const f = D.sl.filter(Boolean).map(c => this.wcForce(c)); return f.reduce((a,x) => a+x,0)/Math.max(1,f.length); }; [...this.dv.values()].map(D => [md(D),D]).sort((a,b) => b[0]-a[0] || a[1].id-b[1].id).forEach(([,D],t) => { const T = this.wcRank(D); D.sl.forEach((c,i) => { if (c) old.set(c,{t:t+1,p:T.indexOf(i)+1,n:D.cn[i]}); }); });
    const L = this.all("SELECT DISTINCT c.id FROM clans c JOIN players p ON p.clan=c.id").map(({id}) => { const f = this.wcForce(id), o = old.get(id); return {id,f,o,r:f*(!o ? 1 : o.p <= 3 ? 1.2 : o.p >= 12 ? .8 : 1)}; });
    L.sort((a,b) => b.r-a.r || (a.o ? a.o.t : 1e6)-(b.o ? b.o.t : 1e6) || (a.o ? a.o.p : 99)-(b.o ? b.o.p : 99) || a.id-b.id);
    const G = []; for (const x of L){ const g = G[G.length-1]; if (g && g.length < 14 && g.every(y => proche(y.f,x.f))) g.push(x); else G.push([x]); }
    this.q.exec("DELETE FROM wdiv"); this.dv.clear(); this.wm.clear();
    /* le tchat suit la division : nouvelle carte, nouveaux voisins */
    if (old.size){ this.q.exec("DELETE FROM wmsgs"); this.q.exec("DELETE FROM wrep"); }
    G.forEach((g,k) => { const D = this.wcBlank(k+1,s,d); mix([...Array(14).keys()]).slice(0,g.length).forEach((i,j) => { const x = g[j]; D.sl[i] = x.id; if (x.o){ D.cn[i] = x.o.n; if (x.o.t > k+1) D.pr[i] = d+7; } }); this.wcAI(D); this.wcDuels(D,d); this.wcSave(D); this.wcSay(D,"Saison "+s+" : la carte du monde est remise à zéro, 14 clans au départ."); this.wcSayDuels(D); }); },
  /* nouveau clan en cours de saison : il prend la place d'un clan de recrues, 3 zones, protégé 7 jours */
  wcJoin(c){ const f = this.wcForce(c), d = this.wx.d; let D = null, v = 1e9; for (const E of this.dv.values()){ const g = E.sl.filter(Boolean).map(x => this.wcForce(x)); if (g.length < 14 && g.every(x => proche(x,f))){ const a = g.length ? Math.abs(g.reduce((x,y) => x+y)/g.length-f) : 50; if (a < v){ v = a; D = E; } } }
    if (!D){ D = this.wcBlank(Math.max(0,...this.dv.keys())+1,this.season(d),d); D.sl[0] = c; this.wcAI(D); this.wcDuels(D,d); D.st = this.wx.s; if (D.st) for (let i=0;i<14;i++) D.lk[i] = this.wcFinal(D,i); }
    const own0 = i => D.b0[i].filter(z => D.own[z] === i+1).length; let i = D.sl.indexOf(c); if (i < 0) i = [...Array(14).keys()].filter(k => !D.sl[k]).sort((a,b) => own0(b)-own0(a) || (D.sl[this.wcOpp(D,b)] ? 1 : 0)-(D.sl[this.wcOpp(D,a)] ? 1 : 0))[0];
    D.sl[i] = c; D.own.forEach((o,z) => { if (o === i+1) D.own[z] = 0; }); D.own[D.cap[i]] = i+1; for (const z of [...D.b0[i].slice(1),...CARTE.a[D.cap[i]]]) if (this.wcN(D,i) < 3 && !D.own[z]) D.own[z] = i+1;
    D.cn[i] = ""; D.rn[i] = 0; D.pts[i] = 0; D.pr[i] = d+7; D.al = D.al.filter(x => x.a !== i && x.b !== i); D.hi = D.hi.filter(x => x[2] !== i && x[3] !== i); D.vt[i] = {}; D.tg[i] = -1; const o = this.wcOpp(D,i); if (D.st === 1) D.lk[i] = this.wcFinal(D,i); if (D.own[D.lk[o]] === i+1 || D.lk[o] === -1) D.lk[o] = D.st === 1 ? this.wcFinal(D,o) : D.lk[o]; if (!D.sl[o]) D.tg[o] = this.wcAuto(D,o);
    this.wcSave(D); this.wcSay(D,this.wcNm(D,i)+" arrive sur la carte.",i); this.wcPush(D); },
  wcGone(c){ const r = this.wm.get(c); if (!r) return; this.wm.delete(c); const D = this.dv.get(r[0]); D.sl[r[1]] = 0; D.cn[r[1]] = ""; D.vt[r[1]] = {}; D.al = D.al.filter(x => x.a !== r[1] && x.b !== r[1]); if (!D.sl.some(Boolean)){ this.dv.delete(D.id); this.q.exec("DELETE FROM wdiv WHERE id=?",D.id); this.q.exec("DELETE FROM wmsgs WHERE dv=?",D.id); return; } if (D.st === 0) D.tg[r[1]] = this.wcAuto(D,r[1]); this.wcSave(D); this.wcPush(D); },

  /* ---------- carte ---------- */
  wcN(D,i){ let n = 0; for (const o of D.own) if (o === i+1) n++; return n; },
  wcRank(D){ const n = D.sl.map((_,i) => this.wcN(D,i)); return [...Array(14).keys()].sort((a,b) => n[b]-n[a] || D.pts[b]-D.pts[a] || a-b); },
  wcOpp(D,i){ const p = D.du.find(x => x.includes(i)); return p ? p[0] === i ? p[1] : p[0] : -1; },
  wcAlly(D,a,b){ const n = this.now(); return D.al.find(x => (x.a === a && x.b === b || x.a === b && x.b === a) && x.st && !(x.e && x.e <= n)); },
  wcTidy(D){ const n = this.now(); D.al = D.al.filter(x => !(x.e && x.e <= n)); },
  /* zones attaquables aujourd'hui : voisines du territoire, neutres ou à l'adversaire du jour ; jamais une capitale, un allié ou un clan protégé */
  wcOk(D,i){ if (this.wcN(D,i) >= CAP) return []; const o = this.wcOpp(D,i), can = o >= 0 && D.pr[o] <= D.d && D.pr[i] <= D.d && !this.wcAlly(D,i,o), S = new Set(); D.own.forEach((w,z) => { if (w === i+1) for (const y of CARTE.a[z]){ const v = D.own[y]; if (!v || can && v === o+1 && !D.cap.includes(y)) S.add(y); } }); return [...S].sort((a,b) => a-b); },
  wcNeed(n){ return n >= CAP ? 99 : n >= 10 ? 4 : n >= 7 ? 2 : 1; },
  /* zone en tête du vote ; à égalité c'est le chef qui tranche */
  wcTop(D,i,ok = this.wcOk(D,i)){ const n = {}; for (const p in D.vt[i]){ const z = D.vt[i][p][0]; if (ok.includes(z)) n[z] = (n[z]||0)+1; } const L = Object.keys(n).map(Number), m = Math.max(0,...L.map(z => n[z])), T = L.filter(z => n[z] === m); return {T,z:T.length === 1 ? T[0] : T.includes(D.tg[i]) ? D.tg[i] : -1}; },
  wcAuto(D,i,ok = this.wcOk(D,i)){ if (!ok.length) return -1; const a = ok.filter(z => D.own[z]); return (a.length ? a : ok)[ri((a.length ? a : ok).length)]; },
  wcFinal(D,i){ const ok = this.wcOk(D,i); if (!D.sl[i]) return ok.includes(D.tg[i]) ? D.tg[i] : this.wcAuto(D,i,ok); const t = this.wcTop(D,i,ok); return t.z >= 0 ? t.z : t.T.length ? t.T[ri(t.T.length)] : this.wcAuto(D,i,ok); },
  /* zone à moi visée par l'adversaire du jour */
  wcThr(D,i){ const o = this.wcOpp(D,i); if (o < 0 || D.st > 1) return -1; const z = D.st ? D.lk[o] : D.sl[o] ? this.wcTop(D,o).z : this.wcOk(D,o).includes(D.tg[o]) ? D.tg[o] : -1; return z >= 0 && D.own[z] === i+1 ? z : -1; },
  wcWarn(D){ for (let i=0;i<14;i++) if (D.sl[i]){ const z = this.wcThr(D,i); if (z >= 0 && D.th[i] !== z){ D.th[i] = z; this.cast(D.sl[i],{t:"wca",z,n:this.wcNm(D,this.wcOpp(D,i))}); } } },

  /* ---------- duels du jour : des voisins, de force proche ---------- */
  wcGap(D,i){ const g = Array(NZ).fill(99), q = []; D.own.forEach((o,z) => { if (o === i+1){ g[z] = 0; q.push(z); } }); for (let k=0;k<q.length;k++) for (const y of CARTE.a[q[k]]) if (g[y] > 90){ g[y] = g[q[k]]+1; q.push(y); } return Array.from({length:14},(_,j) => Math.min(...D.own.map((o,z) => o === j+1 ? g[z] : 99))); },
  wcDuels(D,d){ this.wcTidy(D); const f = D.sl.map((_,i) => this.wcF(D,i)), g = D.sl.map((_,i) => this.wcGap(D,i)), last = D.du, C = f.map((x,i) => f.map((y,j) => 3*Math.min(7,g[i][j])+Math.min(12,Math.abs(x-y))+(last.some(p => p.includes(i) && p.includes(j)) ? 5 : 0)+(this.wcAlly(D,i,j) ? 500 : 0)));
    let best = null, bv = 1e9; for (let t=0;t<40;t++){ const a = mix([...Array(14).keys()]), c = k => C[a[k]][a[k^1]]; for (let go=1;go;){ go = 0; for (let x=0;x<14;x++) for (let y=x+1;y<14;y++) if (x>>1 !== y>>1){ const v = c(x)+c(y); [a[x],a[y]] = [a[y],a[x]]; if (c(x)+c(y) < v-.001) go = 1; else [a[x],a[y]] = [a[y],a[x]]; } } let v = 0; for (let k=0;k<14;k+=2) v += c(k); if (v < bv){ bv = v; best = a.slice(); } }
    D.d = d; D.st = 0; D.du = Array.from({length:7},(_,k) => [best[2*k],best[2*k+1]]); D.vt = Array.from({length:14},() => ({})); D.tg = Array(14).fill(-1); D.lk = Array(14).fill(-1); D.th = Array(14).fill(-1); D.sl.forEach((c,i) => { if (!c) D.tg[i] = this.wcAuto(D,i); }); },
  wcLock(d){ for (const D of this.dv.values()){ D.lk = D.sl.map((_,i) => this.wcFinal(D,i)); D.st = 1; this.wcSave(D); this.wcWarn(D); D.sl.forEach((c,i) => { if (c) this.cast(c,{t:"wcg",o:this.wcNm(D,this.wcOpp(D,i)),z:D.lk[i]}); }); } },
  wcDraw(d){ if (this.season(d+1) !== this.season(d)) return this.wcBuild(this.season(d+1),d+1); for (const D of this.dv.values()){ this.wcDuels(D,d+1); this.wcSave(D); this.wcSayDuels(D); this.wcWarn(D); } },

  /* ---------- bataille : les mêmes 11 lignes 2 contre 2, à part de celle de 18h30 ---------- */
  cupB(c){ const r = this.wcOf(c); if (!r) return null; const p = r.D.du.find(x => x.includes(r.i)); return p ? this.wcBat(r.D,p) : null; },
  wcBat(D,[a,b]){ const id = "W"+D.s+"."+D.id+":"+D.d+":"+a+"-"+b; let B = this.bt.get(id); if (B) return B; const r = this.one("SELECT j FROM battles WHERE id=?",id); if (r){ B = JSON.parse(r.j); this.bt.set(id,B); return B; }
    const real = [a,b].flatMap(i => D.sl[i] ? this.members(D.sl[i]).map(x => x.lv) : []), av = real.length ? real.reduce((x,y) => x+y)/real.length : 1;
    B = {id,v:2,cup:1,dv:D.id,lg:0,d:D.d,s:[a,b],h:[Array(LINES).fill(0),Array(LINES).fill(0)],hp:this.none(),u:[0,1].map(() => { const ic = mix(ICONS.slice()); return Array.from({length:BOTS},(_,i) => { const l = this.blv(av); return {p:0,n:"",l,bl:l,c:ic[i],d:0,s:3}; }); })};
    B.u.forEach(U => mix([...Array(BOTS).keys()]).forEach((k,i) => U[i].k = k+1)); this.bt.set(id,B); for (const s of [0,1]) if (D.sl[B.s[s]]) for (const m of mix(this.members(D.sl[B.s[s]]))) this.seat(B,m.id,D.sl[B.s[s]]); this.save(B); return B; },
  wcHere(p){ const c = this.me(p).clan, b = c && this.cupB(c); if (!b) return null; const s = this.side(b,c); if (s < 0) return null; let i = b.u[s].findIndex(x => x.p === p); if (i < 0){ this.seat(b,p,c); i = b.u[s].findIndex(x => x.p === p); } return i < 0 ? null : {b,s,i,x:b.u[s][i]}; },
  /* le joueur regarde-t-il la bataille de la Coupe ? */
  wcOn(p){ const a = this.wt.get(p); return !!a && String(a.b)[0] === "W"; },
  wcFree(p,c){ const r = this.wm.get(c); if (!r) return; for (const B of this.bt.values()) if (B.cup && B.dv === r[0]) for (const s of [0,1]) for (const x of B.u[s]) if (x.p === p){ B.h[s][B.u[s].indexOf(x)>>1] += x.d; Object.assign(x,{p:0,n:"",d:0,s:3,l:x.bl}); B.dirty = true; this.push(B); } const D = this.dv.get(r[0]); if (D && D.vt[r[1]] && D.vt[r[1]][p]){ delete D.vt[r[1]][p]; this.wcSave(D); this.wcPush(D); } },

  /* ---------- 21h03 : résultat et conquête, enregistrés ensemble ---------- */
  wcClose(d){ const R = this.round(d), off = this.wcOff(d), f2 = off ? 2 : 1; for (const D of this.dv.values()){ const first = this.wcRank(D)[0], F = D.sl.map((_,i) => this.wcF(D,i)), res = [];
      for (const [a,b] of D.du){ let sec, z = null; if (D.sl[a] || D.sl[b]){ const B = this.wcBat(D,[a,b]); B.go = 1; B.end = 1; [z,sec] = this.count(i => [this.sec(B,0,i),this.sec(B,1,i)]); this.save(B); B.full = true; if (this.wt.size) this.push(B); } else { const k = F[a]/(F[a]+F[b]); sec = [0,0]; for (let i=0;i<LINES;i++) sec[Math.random() < .25+.5*k ? 0 : 1]++; } res.push([a,b,sec[0],sec[1],-1,-1,z]); }
      /* une zone neutre visée par deux vainqueurs va au plus net */
      for (const r of res.slice().sort((x,y) => Math.abs(y[2]-y[3])-Math.abs(x[2]-x[3]))){ const [a,b,sa,sb] = r, def = i => D.own[D.lk[i === a ? b : a]] === i+1; if (sa === sb){ for (const i of [a,b]) if (def(i)) D.pts[i] += 5; continue; }
        const w = sa > sb ? a : b, l = w === a ? b : a, n = this.wcN(D,w), lead = Math.abs(sa-sb), dw = def(w); if (dw || n >= CAP) D.pts[w] += 5; if (F[l] > F[w]) D.pts[w] += 5; if (lead < this.wcNeed(n)) continue;
        const ok = this.wcOk(D,w); let t = D.lk[w]; if (!ok.includes(t)){ const m = ok.filter(z => !D.own[z]); t = m.length ? m[ri(m.length)] : -1; } if (t < 0) continue; const from = D.own[t]-1; D.own[t] = w+1; D.pts[w] += 10*f2; r[w === a ? 4 : 5] = t; D.hi.unshift([d,t,from,w]);
        /* prime : une zone prise au premier de la carte */
        if (from === first){ D.pts[w] += 5; if (D.sl[w]) for (const x of this.wcAct(D.sl[w])){ const W = this.w(x.id), mo = ECO.share(W.lv,.5); W.mo += mo; ECO.note(W,this.now(),"wprime",{mo}); this.tellp(x.id,{k:"wp",mo,z:t}); } }
        this.wcSay(D,from < 0 ? this.wcNm(D,w)+" prend la zone "+(t+1)+"." : this.wcNm(D,w)+" prend la zone "+(t+1)+" à "+this.wcNm(D,from)+".",w); }
      D.hi.length = Math.min(D.hi.length,150); D.res = {d,off:off ? 1 : 0,r:res}; D.st = 2; if (R === ECO.SEASON) this.wcEnd(D); this.wcSave(D); }
    this.flushAll(); },
  /* fin de saison : récompenses une seule fois par joueur et par saison */
  wcEnd(D){ const T = this.wcRank(D); D.fin = T.map(i => [this.wcNm(D,i),this.wcN(D,i),D.pts[i]]); T.forEach((i,k) => { const c = D.sl[i], p = k+1; if (!c) return; if (p === 1) this.q.exec("UPDATE clans SET wcr=wcr+1 WHERE id=?",c); if (p <= 3) this.q.exec("UPDATE clans SET wfr=CASE WHEN wfr=0 OR wfr>? THEN ? ELSE wfr END WHERE id=?",p,p,c); if (p <= 3){ this.cl = null; this.cast(c,{t:"clan",clan:this.clan(c)}); }
      for (const x of this.wcAct(c)){ const w = this.w(x.id); if (w.wg >= D.s) continue; w.wg = D.s; const r = lot(p), mo = ECO.share(w.lv,r.mo); w.go += r.go; w.en += r.en; w.mo += mo; if (p === 1) (w.ti || (w.ti = [])).push([D.s,D.id]); ECO.note(w,this.now(),"wseason",{i:p,go:r.go,en:r.en,mo}); this.tellp(x.id,{k:"ws",p,s:D.s,dv:D.id,go:r.go,en:r.en,mo}); } });
    this.wcSay(D,this.wcNm(D,T[0])+" est CHAMPION DU MONDE de la saison "+D.s+" !",T[0]); if (D.sl[T[0]]){ this.cl = null; } },

  /* ---------- ce que reçoit le téléphone ---------- */
  wcNm(D,i){ const c = D.sl[i] && this.one("SELECT name FROM clans WHERE id=?",D.sl[i]); return c ? c.name : "Clan IA "+String(i+1).padStart(2,"0"); },
  /* couleur bien visible et différente pour chaque clan */
  wcCol(D){ const o = Array(14).fill(""), U = [], far = c => Math.min(999,...U.map(u => dist(u,c))); D.sl.forEach((c,i) => { if (c){ const k = this.one("SELECT color FROM clans WHERE id=?",c).color; if (/^#[0-9a-f]{6}$/i.test(k) && lum(k) > 60 && far(k) > 110){ o[i] = k; U.push(k); } } }); for (let i=0;i<14;i++) if (!o[i]){ const k = PAL.slice().sort((x,y) => far(y)-far(x))[0]; o[i] = k; U.push(k); } return o; },
  wcCom(D){ const col = this.wcCol(D), n = this.wcRank(D); return {dv:D.id,nd:this.dv.size,s:D.s,d:D.d,r:this.round(D.d),off:this.wcOff(D.d) ? 1 : 0,st:D.st,a:this.wcAt(D.d,0),b:this.wcAt(D.d,1),c:this.wcAt(D.d,2),own:D.own,cap:D.cap,du:D.du,rk:n,res:D.res,fin:D.fin||null,al:D.al.filter(x => x.st),hi:D.hi.slice(0,60),tm:D.sl.map((c,i) => { const r = c && this.one("SELECT name,color,wcr,wfr FROM clans WHERE id=?",c), a = AI[i]; return {n:r ? r.name : this.wcNm(D,i),i:r ? ini(r.name) : String(i+1).padStart(2,"0"),c:col[i],k:r ? "i-skull" : a[1],h:c,f:this.wcF(D,i),p:D.pts[i],cn:D.cn[i],pr:D.pr[i] > D.d ? D.pr[i]-D.d : 0,cr:r ? r.wcr : 0,fr:r ? r.wfr : 0}; })}; },
  wcMe(D,i,p){ const ok = D.st ? [] : this.wcOk(D,i), t = this.wcTop(D,i,ok), c = this.one("SELECT chief FROM clans WHERE id=?",D.sl[i]); return {me:i,ok,vt:Object.entries(D.vt[i]).map(([k,v]) => [+k,v[1],v[0]]),tie:t.T.length > 1 ? t.T : null,tg:D.st ? D.lk[i] : t.z,thr:this.wcThr(D,i),ch:c && c.chief === p ? 1 : 0,rn:D.rn[i] !== D.s ? 1 : 0,ask:D.al.filter(x => !x.st && (x.a === i || x.b === i))}; },
  wcTo(p,com){ const c = this.me(p).clan, r = c && this.wcOf(c); this.send(p,{t:"wc",now:this.now(),v:r ? {...(com || this.wcCom(r.D)),...this.wcMe(r.D,r.i,p)} : null}); },
  wcAll(D,f){ for (const c of D.sl) if (c) for (const x of this.members(c)) if (this.on.has(x.id)) f(x.id); },
  wcPush(D){ let com = null; this.wcAll(D,p => { this.wcTo(p,com || (com = this.wcCom(D))); }); },
  on_wc(p){ if (this.allow("W"+p,20,2e4)) this.wcTo(p); },

  /* ---------- vote, capitale, alliances ---------- */
  wcErr(p,m){ this.send(p,{t:"err",m}); },
  wcMy(p){ const c = this.me(p).clan, r = c && this.wcOf(c); if (!r) return null; r.c = c; r.ch = this.one("SELECT chief FROM clans WHERE id=?",c).chief === p; return r; },
  on_wcv(p,m){ const r = this.wcMy(p); if (!r || !this.allow("V"+p,30,2e4)) return; const {D,i} = r, z = int(m.z,0,NZ-1); if (D.st) return this.wcErr(p,"Le vote est fermé."); if (!this.wcOk(D,i).includes(z)) return this.wcErr(p,"Cette zone n'est pas attaquable."); D.vt[i][p] = [z,this.me(p).name]; this.wcSave(D); this.wcWarn(D); this.wcClan(D,i,r.c); },
  on_wck(p,m){ const r = this.wcMy(p); if (!r || !r.ch) return; const {D,i} = r, z = int(m.z,0,NZ-1); if (D.st || !this.wcTop(D,i).T.includes(z)) return; D.tg[i] = z; this.wcSave(D); this.wcWarn(D); this.wcClan(D,i,r.c); },
  wcClan(D,i,c){ const o = this.wcCom(D); for (const x of this.members(c)) if (this.on.has(x.id)) this.wcTo(x.id,o); const j = D.sl[this.wcOpp(D,i)]; if (j) for (const x of this.members(j)) if (this.on.has(x.id)) this.wcTo(x.id,o); },
  on_wcn(p,m){ const r = this.wcMy(p); if (!r || !r.ch || !this.allow("N"+p,10,6e4)) return; const {D,i} = r, n = clean(m.n,16); if (D.rn[i] === D.s) return this.wcErr(p,"Nom déjà changé cette saison."); if (n.length < 2 || insulte(n)) return this.wcErr(p,"Ce nom est refusé."); D.cn[i] = n; D.rn[i] = D.s; this.wcSave(D); this.wcSay(D,"La capitale de "+this.wcNm(D,i)+" s'appelle "+n+".",i); this.wcPush(D); },
  /* alliance (jusqu'à rupture) ou trêve de 3 jours ; 3 alliés au plus ; rupture : 24 h avant de pouvoir attaquer */
  on_wcl(p,m){ const r = this.wcMy(p); if (!r || !r.ch || !this.allow("L"+p,20,6e4)) return; const {D,i} = r, o = int(m.o,0,13), n = this.now(); if (o === i) return; this.wcTidy(D); const x = D.al.find(y => y.a === i && y.b === o || y.a === o && y.b === i), nb = k => D.al.filter(y => y.st && (y.a === k || y.b === k)).length, A = this.wcNm(D,i), B = this.wcNm(D,o), nm = k => k === "t" ? "trêve de 3 jours" : "alliance";
    const go = y => { if (nb(y.a) >= 3 || nb(y.b) >= 3) return this.wcErr(p,"3 alliés au maximum par clan."); y.st = 1; y.e = y.k === "t" ? n+72*H : 0; this.wcSay(D,A+" et "+B+" : "+nm(y.k)+"."); };
    if (m.a === "ask"){ if (x) return; if (nb(i) >= 3) return this.wcErr(p,"3 alliés au maximum par clan."); const y = {a:i,b:o,k:m.k === "t" ? "t" : "a",by:i,st:0,ts:n,e:n+48*H}; D.al.push(y); if (!D.sl[o]){ if (this.wcRank(D)[0] === i){ D.al.pop(); return this.wcErr(p,B+" refuse de s'allier avec le premier de la carte."); } go(y); if (!y.st) D.al.pop(); } else this.cast(D.sl[o],{t:"wcp",n:A,k:y.k}); }
    else if (m.a === "yes"){ if (!x || x.st || x.by === i) return; go(x); }
    else if (m.a === "no"){ if (!x || x.st) return; D.al.splice(D.al.indexOf(x),1); }
    else if (m.a === "end"){ if (!x || x.st !== 1) return; x.st = 2; x.e = Math.min(x.e || Infinity,n+24*H); this.wcSay(D,A+" rompt son "+(x.k === "t" ? "accord" : "alliance")+" avec "+B+"."); }
    if (!D.st) D.sl.forEach((c,k) => { if (!c && !this.wcOk(D,k).includes(D.tg[k])) D.tg[k] = this.wcAuto(D,k); }); this.wcSave(D); this.wcPush(D); },

  /* ---------- tchat de la division ---------- */
  wcSay(D,m,i = -1){ this.wcMsg(D,0,"",i,m); },
  wcSayDuels(D){ this.wcSay(D,(this.wcOff(D.d) ? "GRANDE OFFENSIVE, zones prises comptées double. " : "")+"Duels du "+new Intl.DateTimeFormat("fr-FR",{timeZone:"UTC",weekday:"long",day:"numeric",month:"long"}).format(D.d*864e5)+", 20h30 : "+D.du.map(p => this.wcNm(D,p[0])+" contre "+this.wcNm(D,p[1])).join(", ")+"."); },
  wcMsg(D,p,n,i,m){ const c = i >= 0 ? this.wcCol(D)[i] : "", cn = i >= 0 ? this.wcNm(D,i) : "", r = this.one("INSERT INTO wmsgs(dv,p,n,cn,co,m,ts) VALUES(?,?,?,?,?,?,?) RETURNING id,p,n,cn,co,m,ts",D.id,p,n,cn,c,m,this.now()); if (r.id%20 === 0) this.q.exec("DELETE FROM wmsgs WHERE dv=? AND id<(SELECT MIN(id) FROM (SELECT id FROM wmsgs WHERE dv=? ORDER BY id DESC LIMIT 120))",D.id,D.id); const tx = JSON.stringify({t:"wcm",x:r}); this.wcAll(D,q => { if (!p || !this.one("SELECT 1 FROM wblk WHERE a=? AND b=?",q,p)) this.send(q,tx); }); },
  on_wcm(p){ const r = this.wcMy(p); if (!r || !this.allow("M"+p,20,2e4)) return; this.send(p,{t:"wcl",l:this.all("SELECT id,p,n,cn,co,m,ts FROM wmsgs WHERE dv=? AND (p=0 OR p NOT IN (SELECT b FROM wblk WHERE a=?)) ORDER BY id DESC LIMIT 80",r.D.id,p).reverse(),b:this.all("SELECT k.b id,y.name n FROM wblk k JOIN players y ON y.id=k.b WHERE k.a=?",p)}); },
  on_wcc(p,m){ const r = this.wcMy(p), s = String(m.m||"").replace(/[\u0000-\u001f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g," ").trim().slice(0,140); if (!r || !s) return; if (!this.allow("T"+p,6,1e4)) return this.wcErr(p,"Doucement, un message à la fois."); const u = this.one("SELECT u FROM wmute WHERE p=?",p); if (u && u.u > this.now()) return this.wcErr(p,"Tchat de la division coupé pour 24 h après plusieurs signalements."); this.wcMsg(r.D,p,this.me(p).name,r.i,masque(s)); },
  on_wcr(p,m){ const r = this.wcMy(p), x = r && this.one("SELECT id,p FROM wmsgs WHERE id=? AND dv=?",int(m.id,1,1e15),r.D.id); if (!x || !x.p || x.p === p || !this.allow("R"+p,20,36e5)) return; this.q.exec("INSERT OR IGNORE INTO wrep VALUES(?,?)",x.id,p); if (this.one("SELECT COUNT(*) n FROM wrep WHERE m=?",x.id).n >= 3){ this.q.exec("DELETE FROM wmsgs WHERE id=?",x.id); this.q.exec("INSERT INTO wmute VALUES(?,?) ON CONFLICT(p) DO UPDATE SET u=excluded.u",x.p,this.now()+24*H); this.wcAll(r.D,q => this.send(q,{t:"wcx",id:x.id})); } },
  on_wcb(p,m){ const b = int(m.id,1,1e12); if (b === p || !this.allow("B"+p,40,6e4)) return; if (m.on){ if (this.one("SELECT 1 FROM players WHERE id=?",b)) this.q.exec("INSERT OR IGNORE INTO wblk VALUES(?,?)",p,b); } else this.q.exec("DELETE FROM wblk WHERE a=? AND b=?",p,b); this.on_wcm(p); }
}; }
