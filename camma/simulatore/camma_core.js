/* =====================================================================
   camma_core.js — nucleo matematico del simulatore di camma piana
   Profilo per inversione cinematica (la camma ferma, la punteria che le gira
   attorno), angolo di pressione dalla velocità relativa, curvatura del profilo,
   forze su punteria/molla e pressione di contatto di Hertz.

   Convenzioni:
   - la camma ruota in senso orario di un angolo theta (rad);
   - e > 0: asse della punteria spostato a destra del centro;
   - assi fissi o (orizzontale) e p (verticale, asse della punteria);
   - assi x-y solidali alla camma, origine nel centro di rotazione O;
   - s(theta) alzata della punteria [mm], s' = ds/dtheta, s'' = d2s/dtheta2.
   Unità: mm, rad, N, kg, s.
   ===================================================================== */
(function (root) {
  'use strict';
  const PI = Math.PI, TAU = 2 * Math.PI;

  /* ---------- Leggi di moto normalizzate: f(x), x in [0,1], f(0)=0, f(1)=1 ----------
     ognuna restituisce [f, f', f''] rispetto a x. */
  function polyPQR(p, q, r) {
    // y(u) = 1 + Cp u^p + Cq u^q + Cr u^r con u = 1 - x (u=0 al culmine dell'alzata)
    // imponendo y(1)=0, y'(1)=0, y''(1)=0 (raccordo dolce con il cerchio base)
    const Cp = -q * r / ((q - p) * (r - p));
    const Cq = p * r / ((q - p) * (r - q));
    const Cr = -p * q / ((r - p) * (r - q));
    const fn = function (x) {
      const u = 1 - x;
      const f = 1 + Cp * Math.pow(u, p) + Cq * Math.pow(u, q) + Cr * Math.pow(u, r);
      // d/dx = -d/du
      const d1 = -(Cp * p * Math.pow(u, p - 1) + Cq * q * Math.pow(u, q - 1) + Cr * r * Math.pow(u, r - 1));
      const d2 = Cp * p * (p - 1) * Math.pow(u, p - 2) + Cq * q * (q - 1) * Math.pow(u, q - 2) + Cr * r * (r - 1) * Math.pow(u, r - 2);
      return [f, d1, d2];
    };
    fn.coeffs = { Cp, Cq, Cr };
    return fn;
  }

  const LAWS = {
    costante: {
      nome: 'Velocità costante',
      f: x => [x, 1, 0]
    },
    armonico: {
      nome: 'Armonico (sinusoidale)',
      f: x => [(1 - Math.cos(PI * x)) / 2, PI / 2 * Math.sin(PI * x), PI * PI / 2 * Math.cos(PI * x)]
    },
    parabolico: {
      nome: 'Parabolico (acc. costante)',
      f: x => x < 0.5 ? [2 * x * x, 4 * x, 4] : [1 - 2 * (1 - x) * (1 - x), 4 * (1 - x), -4]
    },
    cicloidale: {
      nome: 'Cicloidale',
      f: x => [x - Math.sin(TAU * x) / TAU, 1 - Math.cos(TAU * x), TAU * Math.sin(TAU * x)]
    },
    poly345: {
      nome: 'Polinomiale 3-4-5',
      f: x => [x * x * x * (10 - 15 * x + 6 * x * x), 30 * x * x * (1 - x) * (1 - x), 60 * x * (1 - x) * (1 - 2 * x)]
    },
    pqr: {
      nome: 'Polinomiale p-q-r (distribuzione)',
      f: null // costruita al volo da p, q, r
    }
  };

  /* ---------- diagramma delle alzate s(theta) su un giro completo ----------
     P: { h, thH, thA, thD (rad), law, p, q, r }  (thR = 2pi - thH - thA - thD) */
  function makeMotion(P) {
    const f = P.law === 'pqr' ? polyPQR(P.p, P.q, P.r) : LAWS[P.law].f;
    const h = P.h, tH = P.thH, tA = P.thA, tD = P.thD;
    return function (th) {
      th = ((th % TAU) + TAU) % TAU;
      if (th < tH) {                             // salita
        const [F, F1, F2] = f(th / tH);
        return [h * F, h * F1 / tH, h * F2 / (tH * tH)];
      }
      if (th < tH + tA) return [h, 0, 0];        // sosta in alto
      if (th < tH + tA + tD) {                   // discesa (specchio della salita)
        const [F, F1, F2] = f(1 - (th - tH - tA) / tD);
        return [h * F, -h * F1 / tD, h * F2 / (tD * tD)];
      }
      return [0, 0, 0];                          // riposo sul cerchio base
    };
  }

  /* ---------- profilo della camma ----------
     G: { type: 'coltello'|'rotella'|'piattello', rb, rr, e }
     Restituisce, per ogni theta campionato:
       x,y     punto di contatto P nel riferimento della camma
       cx,cy   punto tracciatore C (profilo primitivo) nel riferimento della camma
       Ro,Rp   coordinate di P negli assi fissi o-p (camma ruotata di theta)
       Rs      quota del punto tracciatore sull'asse della punteria
       alpha   angolo di pressione [rad]
       rho     raggio di curvatura del profilo della camma [mm]
       rho0    raggio di curvatura del profilo primitivo [mm] */
  function computeProfile(P, G, N) {
    const motion = makeMotion(P);
    const type = G.type;
    const rr = type === 'rotella' ? G.rr : 0;
    const e = type === 'piattello' ? 0 : G.e;
    const r0 = G.rb + rr;                          // raggio del cerchio primitivo
    const rE = Math.sqrt(Math.max(r0 * r0 - e * e, 0)); // quota del piede dell'asse sul cerchio primitivo
    const out = [];
    for (let i = 0; i < N; i++) {
      const th = TAU * i / N;
      const [s, s1, s2] = motion(th);
      const Rs = rE + s;                           // quota del punto tracciatore sull'asse
      let Ro, Rp, alpha, rho, rho0;
      if (type === 'piattello') {
        Rp = G.rb + s;                             // piattello: componente lungo l'asse
        Ro = -s1;                                  // piattello: il contatto dista s' dall'asse (a sinistra in salita)
        alpha = 0;
        rho = G.rb + s + s2;                       // piattello: raggio di curvatura
        rho0 = rho;
      } else {
        const s1e = s1 + e;                        // s' corretta dell'eccentricità (rotazione oraria)
        const vr = Math.hypot(Rs, s1e);            // modulo della velocità relativa / omega
        alpha = Math.atan2(s1e, Rs);               // tan(alpha) = s'_e / R_s (positivo in salita con e = 0)
        Rp = Rs - rr * Rs / vr;                    // contatto spostato di r_r lungo la normale
        Ro = e - rr * s1e / vr;
        // curvatura del profilo primitivo, poi rho_c = rho0 - rr
        const den = Rs * Rs - e * s1e + 2 * s1e * s1e - Rs * s2;
        rho0 = Math.pow(Rs * Rs + s1e * s1e, 1.5) / den;
        rho = rho0 - rr;
      }
      const c = Math.cos(th), sn = Math.sin(th);
      const x = Ro * c - Rp * sn;                  // dagli assi fissi o-p a quelli della camma (ruotati di theta in senso orario)
      const y = Ro * sn + Rp * c;
      const cx = e * c - Rs * sn;                  // tracciatore C: (Ro,Rp) = (e, Rs)
      const cy = e * sn + Rs * c;
      out.push({ th, s, s1, s2, Rs, Ro, Rp, x, y, cx, cy, alpha, rho, rho0 });
    }
    return out;
  }

  /* ---------- dinamica: forze, distacco, Hertz ----------
     D: { rpmMotore, M (kg), K (N/mm), F0 (N), Fe (N), b (mm), E (MPa), nu,
          l1, l2 (mm, guida), mu }
     La camma di distribuzione ruota a metà dei giri motore. */
  function dynamics(prof, G, D) {
    const omega = D.rpmMotore / 2 * TAU / 60;      // rad/s della camma
    const Dl = 2 * (1 - D.nu * D.nu) / D.E;        // costante elastica di contatto (stesso materiale)
    const rhoP = G.type === 'rotella' ? G.rr : (G.type === 'coltello' ? 0.5 : Infinity);
    const res = [];
    let omCrit2 = Infinity;
    for (const q of prof) {
      const v = omega * q.s1 / 1000;               // m/s
      const a = omega * omega * q.s2 / 1000;       // m/s^2
      const Fm = D.F0 + D.K * q.s;                 // molla: F = F0 + K s
      const Fin = D.M * a;                         // forza d'inerzia M*s..  [N]
      const FP = D.Fe + Fm + Fin;                  // forze che si oppongono al moto (senza peso)
      // forza normale, con l'attrito nella guida
      const ca = Math.cos(q.alpha), sa = Math.abs(Math.sin(q.alpha));
      const den = ca - D.mu * sa * (2 * D.l1 + D.l2) / D.l2;  // F1+F2 = Fn sin(a)(2l1+l2)/l2
      const Fn = den > 0.05 ? FP / den : Infinity;
      // Hertz: p = 0.564 sqrt(Fn / (b rho Delta))
      let pH = NaN;
      if (Fn > 0 && isFinite(Fn) && q.rho > 0) {
        const invR = 1 / q.rho + (isFinite(rhoP) ? 1 / rhoP : 0);
        pH = 0.564 * Math.sqrt(Fn * invR / (D.b * Dl));
      }
      // regime critico di distacco: F0 + K s + M w^2 s''/1000 = 0
      if (q.s2 < 0) {
        const w2 = (D.Fe + Fm) / (D.M * (-q.s2) / 1000);
        if (w2 < omCrit2) omCrit2 = w2;
      }
      res.push({ v, a, Fm, Fin, FP, Fn, pH });
    }
    const omCrit = Math.sqrt(omCrit2);
    return { omega, res, rpmCritico: isFinite(omCrit) ? omCrit * 60 / TAU * 2 : Infinity };
  }

  /* ---------- coefficienti adimensionali della legge (Cv, Ca+, Ca-) ---------- */
  function lawCoefficients(P) {
    const f = P.law === 'pqr' ? polyPQR(P.p, P.q, P.r) : LAWS[P.law].f;
    let cv = 0, cap = -Infinity, cam = Infinity;
    for (let i = 0; i <= 2000; i++) {
      const [, d1, d2] = f(i / 2000);
      cv = Math.max(cv, Math.abs(d1)); cap = Math.max(cap, d2); cam = Math.min(cam, d2);
    }
    return { Cv: cv, CaPlus: cap, CaMinus: cam };
  }

  /* ---------- diagnosi geometrica del profilo ----------
     Controlla ciò che rende la camma impossibile o sospetta:
       eTooLarge    |e| >= r0: l'asse della punteria non incontra il cerchio (primitivo)
       selfCross    il profilo si incrocia (cappi): non esiste un contorno reale
       cusp         piattello con r_b + s + s'' <= 0
       undercut     rotella con 0 < rho0 < r_r (sottotaglio)
       concave[i]   tratti concavi (rientranze) ben visibili
       jam          angolo di pressione >= 60°: la punteria si impunta
     Restituisce anche gli indici dei punti problematici per evidenziarli. */
  function analyze(prof, G) {
    const n = prof.length, rr = G.type === 'rotella' ? G.rr : 0;
    const r0 = G.rb + rr, e = G.type === 'piattello' ? 0 : G.e;
    const pts = prof.map(q => [q.x, q.y]);
    const Rmax = Math.max(...pts.map(p => Math.hypot(p[0], p[1])));
    // intersezioni fra lati non adiacenti (con scarto rapido per riquadri)
    const bad = new Set();
    const orient = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    const box = [];
    for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; box.push([Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[1], b[1])]); }
    let selfCross = false;
    for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const A = box[i], B = box[j];
      if (A[1] < B[0] || B[1] < A[0] || A[3] < B[2] || B[3] < A[2]) continue;
      const a = pts[i], b = pts[(i + 1) % n], c = pts[j], d = pts[(j + 1) % n];
      if (orient(a, b, c) * orient(a, b, d) < 0 && orient(c, d, a) * orient(c, d, b) < 0) { selfCross = true; bad.add(i); bad.add(j); }
    }
    const cuspIdx = [], underIdx = [], concIdx = [];
    prof.forEach((q, i) => {
      if (G.type === 'piattello' && q.rho <= 0) cuspIdx.push(i);
      if (G.type === 'rotella' && q.rho0 > 0 && q.rho0 < rr) underIdx.push(i);
      // concavità "visibile": raggio negativo e non quasi rettilineo
      if (G.type !== 'piattello' && q.rho < 0 && Math.abs(q.rho) < 10 * Rmax) concIdx.push(i);
    });
    const amax = Math.max(...prof.map(q => Math.abs(q.alpha)));
    return {
      eTooLarge: Math.abs(e) >= r0 - 1e-9,
      selfCross, crossIdx: [...bad],
      cusp: cuspIdx.length > 0, cuspIdx,
      undercut: underIdx.length > 0, underIdx,
      concave: concIdx.length > 0, concIdx,
      amaxDeg: amax * 180 / PI, jam: amax * 180 / PI >= 60,
      buildable: !(Math.abs(e) >= r0 - 1e-9 || selfCross || cuspIdx.length || underIdx.length || amax * 180 / PI >= 60)
    };
  }

  /* ---------- formula della legge in HTML (x = frazione di salita, u = 1 − x) ---------- */
  function lawFormulaHTML(law, p, q, r) {
    const sup = n => `<sup>${n}</sup>`;
    const num = v => { const a = Math.abs(v); return Math.abs(a - Math.round(a)) < 1e-9 ? String(Math.round(a)) : String(+a.toFixed(4)); };
    const term = (c, pow, first) => (first ? (c < 0 ? '−' : '') : (c < 0 ? ' − ' : ' + ')) + (Math.abs(Math.abs(c) - 1) < 1e-12 ? '' : num(c)) + 'u' + sup(pow);
    switch (law) {
      case 'costante': return 's = h·x';
      case 'parabolico': return 's = h·2x' + sup(2) + ' (prima metà), &nbsp;s = h·[1 − 2(1 − x)' + sup(2) + '] (seconda metà)';
      case 'armonico': return 's = h·(1 − cos πx)/2';
      case 'cicloidale': return 's = h·[x − sin(2πx)/(2π)]';
      case 'poly345': return 's = h·(10x' + sup(3) + ' − 15x' + sup(4) + ' + 6x' + sup(5) + ')';
      case 'pqr': {
        const { Cp, Cq, Cr } = polyPQR(p, q, r).coeffs;
        return 's = h·(1' + term(Cp, p, false) + term(Cq, q, false) + term(Cr, r, false) + '), &nbsp;u = 1 − x';
      }
    }
    return '';
  }

  /* ---------- camma reale e moto effettivo della punteria ----------
     Quando il profilo teorico non è realizzabile (cuspide del piattello, sottotaglio della rotella),
     la camma che si ottiene lavorandola con un utensile della stessa forma della punteria è:
       piattello: l'intersezione dei semipiani n(θ)·p ≤ r_b + s(θ)   (la parte convessa, senza cappi)
       rotella:   la regione fuori da tutti i dischi di raggio r_r centrati sul profilo primitivo
     Il profilo reale è campionato in coordinate polari; poi si "appoggia" la punteria sulla camma reale
     ruotata di θ e si ottiene l'alzata effettiva sReal(θ), confrontabile con quella voluta s(θ). */
  function realCam(prof, G) {
    const N = prof.length, rr = G.type === 'rotella' ? G.rr : 0, e = G.type === 'piattello' ? 0 : G.e;
    const r0 = G.rb + rr, rE = Math.sqrt(Math.max(r0 * r0 - e * e, 0));
    if (G.type === 'coltello') return { poly: prof.map(q => [q.x, q.y]), sReal: prof.map(q => q.s), loss: 0, zone: null, peak: Math.max(...prof.map(q => q.s)) };
    const poly = [];
    for (let j = 0; j < N; j++) {
      const phi = TAU * j / N, ux = Math.cos(phi), uy = Math.sin(phi);
      let best = Infinity;
      for (const q of prof) {
        if (G.type === 'piattello') {
          const nu = -Math.sin(q.th) * ux + Math.cos(q.th) * uy;   // asse della punteria visto dalla camma
          if (nu > 1e-6) { const r = (G.rb + q.s) / nu; if (r < best) best = r; }
        } else {
          const uc = ux * q.cx + uy * q.cy, disc = uc * uc - (q.cx * q.cx + q.cy * q.cy) + rr * rr;
          if (disc >= 0) { const r1 = uc - Math.sqrt(disc); if (r1 > 0 && r1 < best) best = r1; }
        }
      }
      poly.push([best * ux, best * uy]);
    }
    const sReal = prof.map(q => {
      const c = Math.cos(q.th), s = Math.sin(q.th);
      let y = -Infinity;
      for (const [px, py] of poly) {
        const X = px * c + py * s, Y = -px * s + py * c;            // camma ruotata di θ in senso orario
        if (G.type === 'piattello') { if (Y > y) y = Y; }
        else { const dx = X - e; if (Math.abs(dx) <= rr) { const v = Y + Math.sqrt(rr * rr - dx * dx); if (v > y) y = v; } }
      }
      return Math.min(q.s, G.type === 'piattello' ? y - G.rb : y - rE);
    });
    let loss = 0, t1 = null, t2 = null;
    prof.forEach((q, i) => { const d = q.s - sReal[i]; if (d > loss) loss = d; if (d > 0.02) { if (t1 === null) t1 = q.th; t2 = q.th; } });
    return { poly, sReal, loss, zone: t1 === null ? null : [t1, t2], peak: Math.max(...sReal) };
  }

  /* ---------- motivi di impossibilità, in parole (semplici per il 2D, tecniche per il 3D) ---------- */
  function reasons(an, G) {
    const r0 = G.rb + (G.type === 'rotella' ? G.rr : 0), out = [];
    const circ = G.type === 'rotella' ? 'del cerchio su cui corre il centro della rotella' : 'del cerchio base';
    if (an.eTooLarge) out.push({ code: 'e',
      simple: `lo spostamento dell'asse non può arrivare al raggio ${circ} (${r0.toFixed(1)} mm): la punteria passerebbe accanto alla camma senza mai toccarla.`,
      tech: `|e| ≥ r<sub>0</sub> = ${r0.toFixed(1)} mm: l'asse della punteria non interseca il cerchio primitivo (r<sub>E</sub> = √(r<sub>0</sub>² − e²) non esiste).` });
    if (an.cusp) out.push({ code: 'cusp',
      simple: `vicino alla cima la punteria frena troppo bruscamente per una camma così piccola: la curva che tocca tutte le rette del piattello non esiste più (il contorno farebbe una punta rovesciata).`,
      tech: `piattello: deve essere ρ<sub>c</sub> = r<sub>b</sub> + s + s″ > 0 per ogni θ; qui diventa ≤ 0 (cuspide).` });
    if (an.undercut) out.push({ code: 'under',
      simple: `la rotella sarebbe più grande delle curve strette percorse dal suo centro: non riuscirebbe a entrarci (sottotaglio).`,
      tech: `rotella: nei tratti convessi serve ρ<sub>0</sub> > r<sub>r</sub>; qui ρ<sub>0</sub> scende sotto r<sub>r</sub> (sottotaglio).` });
    if (an.selfCross && !an.cusp && !an.undercut) out.push({ code: 'cross',
      simple: `il contorno della camma si incrocerebbe su se stesso formando un cappio: nessun pezzo di metallo può avere quella forma.`,
      tech: `il profilo si autointerseca (cappio): tipicamente uno spigolo del profilo primitivo (salto di s′) spostato verso l'interno di r<sub>r</sub>.` });
    if (an.jam) out.push({ code: 'jam',
      simple: `la camma spingerebbe la punteria quasi di lato (angolo di spinta ${an.amaxDeg.toFixed(0)}° ≥ 60°) invece che verso l'alto: la punteria si bloccherebbe nella guida.`,
      tech: `angolo di pressione ${an.amaxDeg.toFixed(0)}° ≥ 60°: la componente F<sub>n</sub> sin α sulla guida supera quella utile, la punteria si impunta.` });
    return out;
  }

  /* ---------- ricerca del limite: ok(a) vero, ok(b) falso -> ultimo valore ammesso sulla griglia dello slider ---------- */
  function searchLimit(ok, a, b, step, min) {
    let lo = a, hi = b;
    for (let i = 0; i < 28; i++) { const m = (lo + hi) / 2; if (ok(m)) lo = m; else hi = m; }
    const g = v => +(min + Math.round((v - min) / step) * step).toFixed(6);
    let v = g(lo);
    if ((b - a) * (v - lo) > 0) v = +(v - Math.sign(b - a) * step).toFixed(6);   // resta dal lato ammesso
    for (let k = 0; k < 4 && !ok(v); k++) v = +(v - Math.sign(b - a) * step).toFixed(6);
    return ok(v) ? v : a;
  }

  const API = { LAWS, polyPQR, makeMotion, computeProfile, dynamics, lawCoefficients, analyze, reasons, searchLimit, realCam, lawFormulaHTML };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.CamCore = API;
})(this);
