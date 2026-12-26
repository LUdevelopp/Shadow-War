/* Shadow War : toute l'économie du jeu, au même endroit.
   Le serveur l'exécute (tirages, gains, dépenses) ; le téléphone s'en sert pour afficher les prix. */
var ECO = (function(){
  var MULTS = [1,3,5,10,15,25,50], EMAX = 50, REGEN = 6e5, DAY = 864e5, MEDALS = 10, TIERS = 30, SEASON = 28;
  /* 3 cartes identiques, sur 100 tirages ; le reste (26) : cartes non identiques */
  var DRAW = [["attack",12],["possession",14],["energy",14],["money",16],["gift",10],["shield",8]];
  var GOLD = [{n:16,eur:"2,49 €"},{n:49,eur:"4,99 €"},{n:106,eur:"9,99 €"},{n:229,eur:"19,99 €"},{n:586,eur:"49,99 €"},{n:1245,eur:"99,99 €"}];
  var ENERGY = [{n:75,go:5},{n:450,go:35},{n:1250,go:90},{n:1950,go:135},{n:4100,go:250},{n:9000,go:540}];
  var PASS = [{n:"GRATUIT",eur:"0 €"},{n:"PASS COMBAT",eur:"9,99 €"},{n:"PASS SUPÉRIEUR",eur:"14,99 €"}];
  /* énergie par palier : [dernier palier, gratuit, 9,99 €, 14,99 €] */
  var PEN = [[5,50,100,150],[10,100,200,300],[15,150,300,450],[19,200,400,600],[20,300,600,800],[25,350,700,950],[29,400,800,1100],[30,500,1000,1500]];
  var PGO = {5:[1,5,10],10:[2,10,20],15:[3,15,30],20:[5,20,40],25:[7,30,60],30:[10,50,100]};
  var MATCH = {win:{en:25,k:10,md:MEDALS},draw:{en:15,k:6,md:0},loss:{en:10,k:3,md:0}}, BEST = 10, START = 25;
  var CUP = [{en:25,go:0},{en:50,go:5},{en:100,go:10},{en:250,go:25,tr:1}];
  /* calendrier des 7 jours et événement : l'argent suit le prix des bâtiments (part du prix de base) */
  var DAILY = [{en:20},{pb:.2},{en:30},{pb:.3},{en:40},{pb:.4},{go:5,pb:.6,en:50}];
  var EVT = [{pts:80,pb:.5},{pts:180,en:25},{pts:320,go:10},{pts:500,pb:1},{pts:720,go:30}], EVP = {draws:4,triples:10,wins:50};
  /* missions des 6 événements : [action, objectif, points] */
  var EVM = [
    [["draws",40,40],["energy",3,70],["triples",8,100],["wins",2,140]],
    [["attack",5,40],["possession",4,70],["wins",3,100],["draws",50,140]],
    [["money",4,40],["draws",40,70],["triples",10,100],["rebuild",2,140]],
    [["gift",3,40],["gifts",3,70],["shield",2,100],["draws",40,140]],
    [["shield",4,40],["possession",4,70],["wins",2,100],["triples",8,140]],
    [["rebuild",3,40],["money",3,70],["draws",50,100],["triples",10,140]]];
  var CLAN = 30, FRIEND = 2, FRIEND_EN = 10, GOLD0 = 40, MONEY0 = 500;
  /* pouvoirs : minutes de possession x2 (p), argent x2 (a), énergie illimitée en x50 (e) ; donnés une seule fois, aux paliers de niveau seulement */
  var PW = {p15:{p:15},p20:{p:20},a5:{a:5},e5:{e:5},e10:{e:10},sup:{p:10,e:5,a:10}}, FREE = 50;
  var STEPS = [{lv:500,g:{p15:3,a5:1}},{lv:1000,g:{e5:2}},{lv:1500,g:{p15:1,e10:1}},{lv:2000,ch:[{g:{e10:1}},{g:{p20:3}},{go:200,en:5000}]},{lv:3000,g:{sup:1}}];
  /* rival : points et argent d'une vengeance (part du prix de base d'un bâtiment) */
  var RV = {p:10,pb:.5};
  /* missions de clan : objectif par joueur actif, puis coffres bronze, argent, or (jour et semaine) */
  var CMD = {draws:20,triples:12,build:1,aid:5,shields:1,gifts:1,venge:.25}, CMW = {draws:100,triples:70,aid:25,shields:5,lines:2};
  var CHEST = [[{pb:.2,en:5},{pb:.3,en:10},{pb:.5,en:15,go:2}],[{pb:.6,en:20},{pb:.9,en:30},{pb:1.5,en:50,go:8}]];

  function base(lv){ return lv*5; }
  /* un tir réussi vaut presque le double de 3 cartes POSSESSION */
  var SHOT = 1.9;
  function price(lv,star){ var b = Math.max(500,lv*100); return star === 0 ? b : star === 1 ? Math.ceil(b*1.5/10)*10 : b*2; }
  function share(lv,k){ return Math.round(price(lv,0)*k/10)*10; }
  function consol(lv,m){ return lv*m; } /* 3 cartes différentes : un tout petit peu d'argent, jamais de possession */
  function tier(n,tr,lv){ var e = PEN.filter(function(x){ return n <= x[0]; })[0], r = lv*(5+n)*(tr+1); return {mo:r,dom:r,en:e[tr+1],go:PGO[n] ? PGO[n][tr] : 0,st:PGO[n] ? 1 : 0}; }
  function place(p){ return p === 1 ? {en:500,go:50,tr:1} : p === 2 ? {en:350,go:35} : p === 3 ? {en:250,go:25} : p <= 7 ? {en:150,go:15} : {en:75,go:5}; }
  /* événement de la saison : le même pour tous, différent de la saison d'avant, 10 jours */
  function event(s){ var i = (s*5+1)%6; return {i:i,a:[1,6,15][(s*2+1)%3]}; }

  function fresh(now){ return {v:1,lv:1,mo:MONEY0,go:GOLD0,en:EMAX,t:now,b:[0,0,0],cy:0,sh:3,md:0,pv:0,ps:0,pc:[0,0,0],pt:0,pp:0,gf:0,gd:now,dl:{i:0,d:0},ev:null,mt:0,st:{dr:0,hi:0,gi:0,dm:0},sk:{},tr:0,n:0,r:null,pg:0,nt:[],rw:null,sr:null,lg:[]}; }
  /* comptes d'avant les pouvoirs, le rival et les missions de clan */
  function up(w){ if (!w.pw) w.pw = {g:0,s:{},ch:0,on:{p:0,a:0,e:0},ed:0}; if (!w.rv) w.rv = {s:0,c:0,p:0,bd:0,vd:0,a:null,h:[],ne:{}}; if (!w.cm) w.cm = {d:0,g:0,w:0,h:0}; return w; }
  function stock(w,g){ for (var k in g) w.pw.s[k] = (w.pw.s[k]||0)+g[k]; }
  /* paliers atteints et pas encore reçus, y compris ceux d'avant l'arrivée des pouvoirs */
  function steps(w,x){ STEPS.forEach(function(s,i){ if (w.lv < s.lv || w.pw.g>>i&1) return; w.pw.g |= 1<<i; if (s.ch) w.pw.ch = 1; else stock(w,s.g); note(w,x.now,"step",{i:s.lv}); }); }
  function past(w,a,o,how){ w.rv.h.unshift({i:a.i,n:a.n,c:a.c,lv:a.lv,t:a.t,br:a.br,ht:a.ht,o:o,w:how}); if (w.rv.h.length > 20) w.rv.h.length = 20; w.rv.a = null; }
  /* un vrai joueur m'a tiré dessus : s'il casse un bouclier, il devient mon rival (le dernier seulement) */
  function struck(w,x,a,br){ var v = w.rv, e = v.ne[a.i] || (v.ne[a.i] = ["",0]); e[0] = a.n; e[1]++; if (v.a && v.a.i === a.i){ if (br){ v.a.br++; v.a.t = x.now; } else v.a.ht++; v.a.lv = a.lv; v.a.c = a.c; return; } if (!br) return; if (v.a) past(w,v.a,0); v.a = {i:a.i,n:a.n,c:a.c,lv:a.lv,t:x.now,br:1,ht:0,d:x.day}; }
  /* vengeance : une seule récompensée par jour ; rival sous la moitié de mon niveau : badge et points, pas d'argent */
  function venge(w,x,how){ var v = w.rv, a = v.a, r = {n:a.n,mo:0,p:0,w:how}; if (v.vd !== x.day){ v.vd = x.day; v.c++; v.bd++; v.p += RV.p; r.p = RV.p; r.mo = a.lv*2 < w.lv ? 0 : share(w.lv,RV.pb); w.mo += r.mo; note(w,x.now,"venge",{n:a.n,mo:r.mo}); if (x.mis) x.mis("venge",1); } past(w,a,1,how); return r; }
  function gain(lv,wk,i){ var c = CHEST[wk][i]; return {mo:share(lv,c.pb),en:Math.round(c.en*(1+Math.min(lv,2000)/1000)),go:c.go||0}; }
  /* coffre du clan : chaque palier une seule fois par joueur et par jour (ou par semaine), quel que soit le clan */
  function chest(w,x,wk,tier,id){ var c = w.cm, a = wk ? "w" : "d", b = wk ? "h" : "g", r = {q:0,wk:wk,t:tier,mo:0,en:0,go:0}; if (c[a] > id) return r; if (c[a] !== id){ c[a] = id; c[b] = 0; } for (var i=0;i<tier;i++) if (!(c[b]>>i&1)){ var g = gain(w.lv,wk,i); c[b] |= 1<<i; r.q++; r.mo += g.mo; r.en += g.en; r.go += g.go; } w.mo += r.mo; w.en += r.en; w.go += r.go; if (r.q) note(w,x.now,"chest",{i:tier,wk:wk,mo:r.mo,en:r.en,go:r.go}); return r; }
  function note(w,now,k,o){ var e = Object.assign({t:now,k:k},o); w.lg.unshift(e); if (w.lg.length > 60) w.lg.length = 60; }
  /* tirages : une seule ligne d'historique par jour */
  function noteDraw(w,x,o){ var e = w.lg.filter(function(y){ return y.k === "draws" && y.d === x.day; })[0]; if (!e){ note(w,x.now,"draws",{d:x.day,q:0,mo:0,en:0,dm:0}); e = w.lg[0]; } e.t = x.now; e.q += o.q||0; e.mo += o.mo||0; e.en += o.en||0; e.dm += o.dm||0; }
  function track(w,x,k,n){ var e = w.ev; if (!e || e.s !== x.ss) return; var d = event(x.ss); if (x.sd < d.a || x.sd > d.a+9) return; n = n||1; e.c[k] = (e.c[k]||0)+n; e.p += (EVP[k]||0)*n; EVM[d.i].forEach(function(m,i){ if (m[0] === k && !(e.m>>i&1) && e.c[k] >= m[1]){ e.m |= 1<<i; e.p += m[2]; } }); }
  /* énergie gratuite (jusqu'à 50), or gratuit (1 par 24 h), nouvelle saison du Pass */
  function touch(w,x){ up(w);
    if (w.en >= EMAX) w.t = x.now; else { var n = Math.floor((x.now-w.t)/REGEN); if (n > 0){ w.en = Math.min(EMAX,w.en+n); w.t = w.en >= EMAX ? x.now : w.t+n*REGEN; } }
    var g = Math.floor((x.now-w.gd)/DAY); if (g > 0){ w.go += g; w.gd += g*DAY; note(w,x.now,"free",{go:g}); }
    if (w.ps !== x.ss){ if (w.ps){ for (var t=1;t<=reached(w);t++) for (var tr=0;tr<=w.pv;tr++) if (!has(w,tr,t)) give(w,x,t,tr); } w.ps = x.ss; w.md = 0; w.pv = 0; w.pc = [0,0,0]; w.pt = 0; }
    if (!w.ev || w.ev.s !== x.ss) w.ev = {s:x.ss,p:0,c:{},m:0,g:0};
    if (w.rv.a && w.rv.a.d !== x.day) past(w,w.rv.a,0); if (w.rv.s !== x.ss){ w.rv.s = x.ss; w.rv.c = 0; w.rv.p = 0; w.rv.ne = {}; } steps(w,x);
    return w; }
  function reached(w){ return Math.min(TIERS,Math.floor(w.md/10)); }
  function has(w,tr,n){ return !!(w.pc[tr]>>(n-1)&1); }
  /* un palier du Pass ; l'étoile d'un palier n'est donnée qu'une fois : +1 niveau, jamais plus */
  function give(w,x,n,tr){ var r = tier(n,tr,w.lv); w.pc[tr] |= 1<<(n-1); w.mo += r.mo; w.en += r.en; w.go += r.go; x.poss(r.dom); if (r.st && !(w.pt>>(n-1)&1)){ w.pt |= 1<<(n-1); w.lv++; } else r.st = 0; note(w,x.now,"tier",{i:n,tr:tr,mo:r.mo,en:r.en,go:r.go,dm:r.dom,lv:r.st}); return r; }
  function cards(t,rnd){ if (t) return [t,t,t]; var a, k = function(){ return DRAW[Math.floor(rnd()*6)][0]; }; do a = [k(),k(),k()]; while (a[0] === a[1] && a[1] === a[2]); return a; }
  function roll(rnd){ var r = rnd()*100, s = 0; for (var i=0;i<6;i++){ s += DRAW[i][1]; if (r < s) return DRAW[i][0]; } return null; }
  function sendGift(w,x,m,to,k){ var v = k === "en" ? 5*m : base(w.lv)*m; w.pg = 0; w.st.gi++; track(w,x,"gifts"); if (x.mis) x.mis("gifts",1); x.gift(to,k,v); return {to:x.name(to),k:k,v:v}; }

  /* Une action du joueur. x = ce que la partie sait : now, day, ss (saison), sd (jour de saison), rnd, live,
     shield() → casse un bouclier du rival visé (vrai si cassé), dom(n) → points sur la ligne visée,
     struck(cassé) → prévient le vrai joueur visé et rend son numéro, mis(action,n) → missions de clan, chest(semaine) → [palier, numéro],
     poss(n) → possession sur SA ligne (ou au prochain match), refill() → 3 boucliers (faux si déjà 3), mates() → vrais coéquipiers, gift(), name(). */
  function op(w,m,x){ touch(w,x); var r = act(w,m,x); steps(w,x); return r; }
  function act(w,m,x){
    var k = m.k, r;
    if (k === "draw"){
      var on = w.pw.on, fr = on.e > x.now, P2 = on.p > x.now ? 2 : 1, A2 = on.a > x.now ? 2 : 1, q = fr ? FREE : m.m, c0 = fr ? 0 : q, B; if (!fr && m.fr) return {e:"fin"}; if (!fr && MULTS.indexOf(q) < 0) return {e:"mult"}; if (w.en < c0) return {e:"en",q:c0-w.en};
      if (w.pg) auto(w,x); w.en -= c0; if (w.en < EMAX && w.en+c0 >= EMAX) w.t = x.now;
      var t = roll(x.rnd); B = base(w.lv)*q; r = {k:"draw",m:q,c:cards(t,x.rnd),t:t,live:x.live ? 1 : 0}; if (fr) r.fr = 1; w.st.dr++; track(w,x,"draws"); if (x.mis) x.mis("draws",1); if (t){ track(w,x,"triples"); track(w,x,t); if (x.mis) x.mis("triples",1); }
      if (t === "attack"){ if (x.live && x.shield()) r.br = 1; else { r.dom = Math.round(B*SHOT); r.mo = w.lv*5*q; w.st.hi++; } if (x.live && x.struck){ var f = x.struck(r.br||0); if (f && w.rv.a && w.rv.a.i === f) r.vg = venge(w,x,r.br ? "b" : "t"); } if (r.br && x.mis) x.mis("shields",1); }
      else if (t === "possession") r.dom = B;
      else if (t === "energy") r.en = 5*q;
      else if (t === "money") r.mo = w.lv*20*q;
      else if (t === "shield"){ if (x.refill()) r.sh = 3; else r.rf = q; }
      else if (t === "gift"){ var M = x.mates(); if (!M.length){ r.en = 5*q; r.me = 1; } else if (m.a){ w.pg = q; r.gf = auto(w,x); } else { w.pg = q; r.ch = M; } }
      else r.mo = consol(w.lv,q);
      if (r.dom && P2 > 1){ r.dom *= 2; r.p2 = 1; } if (r.mo && A2 > 1){ r.mo *= 2; r.a2 = 1; }
      if (r.dom && x.live){ x.dom(r.dom); w.st.dm += r.dom; if (x.aid && x.mis) x.mis("aid",1); } w.mo += r.mo||0; w.en += (r.en||0)+(r.rf||0);
      noteDraw(w,x,{q:1,mo:r.mo,en:(r.en||0)+(r.rf||0)-c0,dm:x.live ? r.dom : 0}); return r; }
    if (k === "gift"){ if (!w.pg) return {e:"non"}; var L = x.mates(1), to = L.filter(function(y){ return y.i === m.i; })[0]; if (!to) return {k:k,gf:auto(w,x)}; return {k:k,gf:sendGift(w,x,w.pg,to.i,m.g === "en" ? "en" : "dom")}; }
    if (k === "build"){ if (w.b[0]+w.b[1]+w.b[2] >= 9){ w.b = [0,0,0]; w.cy++; } var i = m.i|0; if (!(i >= 0 && i < 3) || w.b[i] >= 3) return {e:"non"}; var c = price(w.lv,w.b[i]); if (m.c !== c) return {e:"prix"}; if (w.mo < c) return {e:"mo",q:c-w.mo};
      w.mo -= c; w.b[i]++; w.lv++; /* +25 énergies et +1 or seulement quand les 3 sont finis (9 étoiles) */ var z = w.b[0]+w.b[1]+w.b[2] >= 9 ? 1 : 0; w.en += 25*z; w.go += z; track(w,x,"rebuild"); if (x.mis) x.mis("build",1); note(w,x.now,"build",{mo:-c,en:25*z,go:z,lv:1}); return {k:k,i:i,c:c,s:w.b[i],z:z}; }
    if (k === "buyE"){ var p = ENERGY[m.i|0]; if (!p) return {e:"non"}; if (w.go < p.go) return {e:"go",q:p.go-w.go}; w.go -= p.go; w.en += p.n; note(w,x.now,k,{go:-p.go,en:p.n}); return {k:k,n:p.n,go:p.go}; }
    if (k === "buyG"){ var g = GOLD[m.i|0]; if (!g) return {e:"non"}; w.go += g.n; note(w,x.now,k,{go:g.n,eur:g.eur}); return {k:k,n:g.n,eur:g.eur}; }
    if (k === "pass"){ var v = m.v|0; if (v < 1 || v > 2 || w.pv >= v) return {e:"non"}; w.pv = v; note(w,x.now,k,{i:v,eur:PASS[v].eur}); r = {k:k,v:v,q:0,mo:0,en:0,go:0,dm:0,lv:0};
      /* tout ce qui est déjà atteint dans la voie achetée est donné tout de suite */
      for (var n=1;n<=reached(w);n++) for (var a=1;a<=v;a++) if (!has(w,a,n)){ var z = give(w,x,n,a); r.q++; r.mo += z.mo; r.en += z.en; r.go += z.go; r.dm += z.dom; r.lv += z.st; } return r; }
    if (k === "tier"){ var N = m.i|0, T = m.tr|0; if (N < 1 || N > TIERS || T < 0 || T > 2 || T > w.pv || N > reached(w) || has(w,T,N)) return {e:"non"}; var y = give(w,x,N,T); return {k:k,i:N,tr:T,mo:y.mo,en:y.en,go:y.go,dm:y.dom,lv:y.st}; }
    if (k === "daily"){ if (w.dl.d === x.day) return {e:"non"}; var D = DAILY[w.dl.i], o = {i:w.dl.i,mo:D.pb ? share(w.lv,D.pb) : 0,en:D.en||0,go:D.go||0}; w.dl = {i:(w.dl.i+1)%7,d:x.day}; w.mo += o.mo; w.en += o.en; w.go += o.go; note(w,x.now,k,o); return Object.assign({k:k},o); }
    if (k === "event"){ var E = EVT[m.i|0]; if (!E || w.ev.p < E.pts || w.ev.g>>m.i&1) return {e:"non"}; w.ev.g |= 1<<m.i; var u = {i:m.i|0,mo:E.pb ? share(w.lv,E.pb) : 0,en:E.en||0,go:E.go||0}; w.mo += u.mo; w.en += u.en; w.go += u.go; note(w,x.now,k,u); return Object.assign({k:k},u); }
    if (k === "useG"){ if (!w.gf) return {e:"non"}; w.gf--; w.en += FRIEND_EN; note(w,x.now,k,{en:FRIEND_EN}); return {k:k,en:FRIEND_EN}; }
    if (k === "skin"){ var s = x.skin(m.id); if (!s || w.sk[m.id]) return {e:"non"}; if (w.go < s) return {e:"go",q:s-w.go}; w.go -= s; w.sk[m.id] = 1; note(w,x.now,k,{go:-s}); return {k:k,id:m.id,go:s}; }
    /* pouvoir activé : jamais deux fois le même effet en même temps, une seule énergie illimitée par match */
    if (k === "power"){ var W = w.pw, H = Object.prototype.hasOwnProperty.call(PW,m.id) && PW[m.id]; if (!H || !W.s[m.id]) return {e:"non"}; for (var h in H) if (W.on[h] > x.now) return {e:"actif"}; if (H.e && W.ed === x.day) return {e:"match"}; W.s[m.id]--; if (H.e) W.ed = x.day; for (h in H) W.on[h] = x.now+H[h]*6e4; note(w,x.now,k,{id:m.id}); return {k:k,id:m.id}; }
    if (k === "pick"){ var Z = STEPS[3].ch[m.i|0]; if (w.pw.ch !== 1 || !Z) return {e:"non"}; w.pw.ch = 2+(m.i|0); if (Z.g) stock(w,Z.g); w.go += Z.go||0; w.en += Z.en||0; note(w,x.now,k,{i:m.i|0,go:Z.go||0,en:Z.en||0}); return {k:k,i:m.i|0,go:Z.go||0,en:Z.en||0}; }
    if (k === "chest"){ var wk = m.w ? 1 : 0, T0 = x.chest && x.chest(wk); if (!T0) return {e:"non"}; r = chest(w,x,wk,T0[0],T0[1]); if (!r.q) return {e:"non"}; r.k = k; return r; }
    if (k === "log") return {k:k,l:w.lg};
    return {e:"non"}; }
  /* mode AUTO : le cadeau part vers un vrai coéquipier actif, en domination pendant un match, en énergie sinon */
  function auto(w,x){ var M = x.mates(1), on = M.filter(function(y){ return y.on; }), L = on.length ? on : M, q = w.pg; if (!L.length){ w.pg = 0; w.en += 5*q; return null; } return sendGift(w,x,q,L[Math.floor(x.rnd()*L.length)].i,x.live ? "dom" : "en"); }
  /* début d'un match en direct : +25 énergies, et la possession du Pass mise de côté */
  function start(w,x){ if (w.mt === x.day) return 0; w.mt = x.day; touch(w,x); w.en += START; note(w,x.now,"start",{en:START}); var p = w.pp; w.pp = 0; return p; }
  /* fin de match : o = win, draw, loss ; best = meilleur joueur de l'équipe */
  function finish(w,x,o,best,id){ touch(w,x); var R = MATCH[o], r = {id:id,o:o,en:R.en,mo:w.lv*R.k,md:R.md,best:best ? 1 : 0}; w.en += R.en+(best ? BEST : 0); w.mo += r.mo; w.md += R.md; if (o === "win") track(w,x,"wins"); w.rw = r; note(w,x.now,"match",{o:o,en:R.en+(best ? BEST : 0),mo:r.mo,md:R.md}); return r; }
  function final(w,x,p){ var r = place(p); w.en += r.en; w.go += r.go; w.tr += r.tr||0; w.sr = {s:x.ss,p:p,en:r.en,go:r.go,tr:r.tr||0}; note(w,x.now,"season",{i:p,en:r.en,go:r.go}); return w.sr; }
  /* ce que le téléphone reçoit */
  function view(w,x,sh){ up(w); var o = w.pw.on, l = function(t){ return Math.max(0,t-x.now); }, a = w.rv.a && w.rv.a.d === x.day ? w.rv.a : null; return {pw:{g:w.pw.g,s:w.pw.s,ch:w.pw.ch,on:{p:l(o.p),a:l(o.a),e:l(o.e)},el:w.pw.ed === x.day ? 1 : 0},rv:{a:a && {i:a.i,n:a.n},c:w.rv.c,p:w.rv.p,bd:w.rv.bd,vd:w.rv.vd === x.day ? 1 : 0},cm:w.cm,lv:w.lv,mo:w.mo,go:w.go,en:w.en,nx:w.en < EMAX ? Math.max(0,w.t+REGEN-x.now) : 0,gx:Math.max(0,w.gd+DAY-x.now),b:w.b,cy:w.cy,sh:sh === undefined ? w.sh : sh,md:w.md,pv:w.pv,pc:w.pc,pt:w.pt,pp:w.pp,gf:w.gf,dl:[w.dl.i,w.dl.d === x.day ? 1 : 0],ev:w.ev,sd:x.sd,st:w.st,sk:w.sk,tr:w.tr,rw:w.rw,sr:w.sr,pg:w.pg,n:w.n}; }

  return {PW:PW,STEPS:STEPS,FREE:FREE,RV:RV,CMD:CMD,CMW:CMW,CHEST:CHEST,gain:gain,chest:chest,struck:struck,venge:venge,up:up,MULTS:MULTS,EMAX:EMAX,REGEN:REGEN,DAY:DAY,TIERS:TIERS,SEASON:SEASON,DRAW:DRAW,GOLD:GOLD,ENERGY:ENERGY,PASS:PASS,MATCH:MATCH,CUP:CUP,BEST:BEST,START:START,DAILY:DAILY,EVT:EVT,EVM:EVM,EVP:EVP,CLAN:CLAN,FRIEND:FRIEND,FRIEND_EN:FRIEND_EN,GOLD0:GOLD0,MONEY0:MONEY0,
    base:base, SHOT:SHOT,price:price,share:share,consol:consol,tier:tier,place:place,event:event,fresh:fresh,note:note,touch:touch,reached:reached,has:has,op:op,start:start,finish:finish,final:final,view:view,roll:roll};
})();
export { ECO };
