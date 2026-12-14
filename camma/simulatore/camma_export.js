/* =====================================================================
   camma_export.js — esportazione della camma per produzione e CAD
   - STL binario (stampa 3D): solido chiuso con foro per l'albero
   - STEP AP214 (Inventor e altri CAD): solido B-rep, profilo come B-spline cubica
     interpolante estrusa, foro cilindrico
   - DXF R12 del profilo (schizzo da estrudere nel CAD)
   - Tavola di progetto A3: viste quotate, diagramma delle alzate, tabella
     delle coordinate, cartiglio; uscite SVG (anteprima), PDF, DXF
   Unità: mm. Riferimento: assi x-y solidali alla camma, origine nel centro.
   ===================================================================== */
(function (root) {
  'use strict';
  const TAU = 2 * Math.PI, DEG = Math.PI / 180;

  /* ---------------- profilo: orientamento e controlli ---------------- */
  function signedArea(pts) {
    let a = 0;
    for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; }
    return a / 2;
  }
  /* restituisce il profilo in senso antiorario e verifica che sia "stellato" rispetto al centro
     (ogni raggio uscente dal centro lo incontra una sola volta), condizione per il foro coassiale */
  function prepareProfile(xy) {
    let pts = xy.map(p => [p[0], p[1]]);
    if (signedArea(pts) < 0) pts.reverse();
    let prev = Math.atan2(pts[0][1], pts[0][0]), tot = 0, star = true;
    for (let i = 1; i <= pts.length; i++) {
      const p = pts[i % pts.length], a = Math.atan2(p[1], p[0]);
      let d = a - prev; while (d <= -Math.PI) d += TAU; while (d > Math.PI) d -= TAU;
      if (d <= 0) star = false;
      tot += d; prev = a;
    }
    const rmin = Math.min(...pts.map(p => Math.hypot(p[0], p[1])));
    const rmax = Math.max(...pts.map(p => Math.hypot(p[0], p[1])));
    return { pts, star: star && Math.abs(tot - TAU) < 1e-6, rmin, rmax, area: signedArea(pts) };
  }

  /* ---------------- mesh chiusa: estrusione con foro ---------------- */
  function solidTriangles(pts, rHole, b) {
    const n = pts.length, z0 = -b / 2, z1 = b / 2, T = [];
    const hole = pts.map(p => { const a = Math.atan2(p[1], p[0]); return [rHole * Math.cos(a), rHole * Math.sin(a)]; });
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, a = pts[i], c = pts[j], ha = hole[i], hc = hole[j];
      // fianco esterno (normale verso l'esterno)
      T.push([[a[0], a[1], z0], [c[0], c[1], z0], [c[0], c[1], z1]], [[a[0], a[1], z0], [c[0], c[1], z1], [a[0], a[1], z1]]);
      // faccia superiore (normale +z) e inferiore (normale -z): corona fra profilo e foro
      T.push([[a[0], a[1], z1], [c[0], c[1], z1], [hc[0], hc[1], z1]], [[a[0], a[1], z1], [hc[0], hc[1], z1], [ha[0], ha[1], z1]]);
      T.push([[a[0], a[1], z0], [hc[0], hc[1], z0], [c[0], c[1], z0]], [[a[0], a[1], z0], [ha[0], ha[1], z0], [hc[0], hc[1], z0]]);
      // parete del foro (normale verso l'asse)
      T.push([[hc[0], hc[1], z0], [ha[0], ha[1], z0], [ha[0], ha[1], z1]], [[hc[0], hc[1], z0], [ha[0], ha[1], z1], [hc[0], hc[1], z1]]);
    }
    return T;
  }
  function stlBinary(tris, name) {
    const buf = new ArrayBuffer(84 + 50 * tris.length), dv = new DataView(buf);
    const head = ('camma ' + (name || '') + ' - mm').slice(0, 79);
    for (let i = 0; i < head.length; i++) dv.setUint8(i, head.charCodeAt(i) & 0x7f);
    dv.setUint32(80, tris.length, true);
    let o = 84;
    for (const [a, b, c] of tris) {
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const nx = u[1] * v[2] - u[2] * v[1], ny = u[2] * v[0] - u[0] * v[2], nz = u[0] * v[1] - u[1] * v[0], l = Math.hypot(nx, ny, nz) || 1;
      for (const x of [nx / l, ny / l, nz / l, ...a, ...b, ...c]) { dv.setFloat32(o, x, true); o += 4; }
      dv.setUint16(o, 0, true); o += 2;
    }
    return buf;
  }

  /* ---------------- B-spline cubica periodica interpolante ---------------- */
  function periodicCubicControl(D) {
    // risolve (P[i-1] + 4 P[i] + P[i+1]) / 6 = D[i] (ciclico) con iterazioni di Jacobi
    const n = D.length; let P = D.map(p => p.slice());
    for (let it = 0; it < 80; it++) {
      const Q = [];
      for (let i = 0; i < n; i++) {
        const a = P[(i - 1 + n) % n], c = P[(i + 1) % n];
        Q.push([(6 * D[i][0] - a[0] - c[0]) / 4, (6 * D[i][1] - a[1] - c[1]) / 4]);
      }
      P = Q;
    }
    return P;
  }

  /* ---------------- STEP AP214: solido B-rep ---------------- */
  function stepSolid(pts, rHole, b, meta) {
    const z0 = -b / 2, z1 = b / 2, n = pts.length;
    const P = periodicCubicControl(pts);
    // punto iniziale della curva (parametro u = 3): (P0 + 4 P1 + P2) / 6 = D1
    const V = pts[1], phi0 = Math.atan2(V[1], V[0]);
    const L = []; let id = 0;
    const add = s => { L.push(`#${++id}=${s};`); return '#' + id; };
    const f = x => { const s = (Math.abs(x) < 1e-12 ? 0 : x).toExponential(10).replace('e+', 'E+').replace('e-', 'E-'); return s; };
    const pt = (x, y, z) => add(`CARTESIAN_POINT('',(${f(x)},${f(y)},${f(z)}))`);
    const dir = (x, y, z) => add(`DIRECTION('',(${f(x)},${f(y)},${f(z)}))`);
    const ax = (o, zd, xd) => add(`AXIS2_PLACEMENT_3D('',${o},${zd},${xd})`);
    // contesto e prodotto
    const appCtx = add(`APPLICATION_CONTEXT('automotive design')`);
    add(`APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2000,${appCtx})`);
    const prodCtx = add(`PRODUCT_CONTEXT('',${appCtx},'mechanical')`);
    const prod = add(`PRODUCT('Camma','Camma','${meta || ''}',(${prodCtx}))`);
    add(`PRODUCT_RELATED_PRODUCT_CATEGORY('part',$,(${prod}))`);
    const pdf = add(`PRODUCT_DEFINITION_FORMATION('','',${prod})`);
    const pdc = add(`PRODUCT_DEFINITION_CONTEXT('part definition',${appCtx},'design')`);
    const pd = add(`PRODUCT_DEFINITION('design','',${pdf},${pdc})`);
    const pds = add(`PRODUCT_DEFINITION_SHAPE('','',${pd})`);
    const uLen = add(`(LENGTH_UNIT()NAMED_UNIT(*)SI_UNIT(.MILLI.,.METRE.))`);
    const uAng = add(`(NAMED_UNIT(*)PLANE_ANGLE_UNIT()SI_UNIT($,.RADIAN.))`);
    const uSol = add(`(NAMED_UNIT(*)SI_UNIT($,.STERADIAN.)SOLID_ANGLE_UNIT())`);
    const unc = add(`UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(1.E-05),${uLen},'distance_accuracy_value','confusion accuracy')`);
    const ctx = add(`(GEOMETRIC_REPRESENTATION_CONTEXT(3)GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((${unc}))GLOBAL_UNIT_ASSIGNED_CONTEXT((${uLen},${uAng},${uSol}))REPRESENTATION_CONTEXT('Context #1','3D Context with UNIT and UNCERTAINTY'))`);
    const origin = ax(pt(0, 0, 0), dir(0, 0, 1), dir(1, 0, 0));
    // curve del profilo (sotto e sopra)
    const bspl = z => {
      const cps = [...P, P[0], P[1], P[2]].map(p => pt(p[0], p[1], z));
      const m = cps.length + 4, knots = Array.from({ length: m }, (_, i) => f(i)), mult = Array(m).fill(1);
      return add(`B_SPLINE_CURVE_WITH_KNOTS('',3,(${cps.join(',')}),.UNSPECIFIED.,.T.,.F.,(${mult.join(',')}),(${knots.join(',')}),.UNSPECIFIED.)`);
    };
    const Cb = bspl(z0), Ct = bspl(z1);
    const Vb = add(`VERTEX_POINT('',${pt(V[0], V[1], z0)})`), Vt = add(`VERTEX_POINT('',${pt(V[0], V[1], z1)})`);
    const Ls = add(`LINE('',${pt(V[0], V[1], z0)},${add(`VECTOR('',${dir(0, 0, 1)},${f(b)})`)})`);
    // foro
    const hx = rHole * Math.cos(phi0), hy = rHole * Math.sin(phi0), ux = Math.cos(phi0), uy = Math.sin(phi0);
    const Kb = add(`CIRCLE('',${ax(pt(0, 0, z0), dir(0, 0, 1), dir(ux, uy, 0))},${f(rHole)})`);
    const Kt = add(`CIRCLE('',${ax(pt(0, 0, z1), dir(0, 0, 1), dir(ux, uy, 0))},${f(rHole)})`);
    const Hb = add(`VERTEX_POINT('',${pt(hx, hy, z0)})`), Ht = add(`VERTEX_POINT('',${pt(hx, hy, z1)})`);
    const Lh = add(`LINE('',${pt(hx, hy, z0)},${add(`VECTOR('',${dir(0, 0, 1)},${f(b)})`)})`);
    // spigoli
    const E = (a, c, cur) => add(`EDGE_CURVE('',${a},${c},${cur},.T.)`);
    const Eb = E(Vb, Vb, Cb), Et = E(Vt, Vt, Ct), Es = E(Vb, Vt, Ls), Ekb = E(Hb, Hb, Kb), Ekt = E(Ht, Ht, Kt), Eh = E(Hb, Ht, Lh);
    const OE = (e, s) => add(`ORIENTED_EDGE('',*,*,${e},${s ? '.T.' : '.F.'})`);
    const loop = oes => add(`EDGE_LOOP('',(${oes.join(',')}))`);
    const outer = (lp, s = true) => add(`FACE_OUTER_BOUND('',${lp},${s ? '.T.' : '.F.'})`);
    const inner = lp => add(`FACE_BOUND('',${lp},.T.)`);
    const faces = [];
    // fianco: superficie di estrusione della curva inferiore
    const side = add(`SURFACE_OF_LINEAR_EXTRUSION('',${Cb},${add(`VECTOR('',${dir(0, 0, 1)},${f(b)})`)})`);
    faces.push(add(`ADVANCED_FACE('',(${outer(loop([OE(Eb, 1), OE(Es, 1), OE(Et, 0), OE(Es, 0)]))}),${side},.T.)`));
    // faccia superiore
    const top = add(`PLANE('',${ax(pt(0, 0, z1), dir(0, 0, 1), dir(1, 0, 0))})`);
    faces.push(add(`ADVANCED_FACE('',(${outer(loop([OE(Et, 1)]))},${inner(loop([OE(Ekt, 0)]))}),${top},.T.)`));
    // faccia inferiore
    const bot = add(`PLANE('',${ax(pt(0, 0, z0), dir(0, 0, -1), dir(1, 0, 0))})`);
    faces.push(add(`ADVANCED_FACE('',(${outer(loop([OE(Eb, 0)]))},${inner(loop([OE(Ekb, 1)]))}),${bot},.T.)`));
    // foro cilindrico (normale verso l'asse)
    const cyl = add(`CYLINDRICAL_SURFACE('',${ax(pt(0, 0, z0), dir(0, 0, 1), dir(ux, uy, 0))},${f(rHole)})`);
    faces.push(add(`ADVANCED_FACE('',(${outer(loop([OE(Eh, 1), OE(Ekt, 1), OE(Eh, 0), OE(Ekb, 0)]))}),${cyl},.F.)`));
    const shell = add(`CLOSED_SHELL('',(${faces.join(',')}))`);
    const brep = add(`MANIFOLD_SOLID_BREP('Camma',${shell})`);
    const rep = add(`ADVANCED_BREP_SHAPE_REPRESENTATION('Camma',(${origin},${brep}),${ctx})`);
    add(`SHAPE_DEFINITION_REPRESENTATION(${pds},${rep})`);
    const now = new Date().toISOString().slice(0, 19);
    return ['ISO-10303-21;', 'HEADER;', `FILE_DESCRIPTION(('Camma a disco'),'2;1');`,
      `FILE_NAME('camma.stp','${now}',(''),(''),'camma_3D.html','camma_3D.html','');`,
      `FILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }'));`, 'ENDSEC;', 'DATA;', ...L, 'ENDSEC;', 'END-ISO-10303-21;'].join('\n');
  }

  /* =====================================================================
     DXF R12 (AC1009)
     ===================================================================== */
  const DXF_LTYPES = [['CONTINUOUS', 'Solid line', []], ['DASHED', '__ __ __', [3.5, -1.5]], ['CENTER', '____ _ ____', [8, -1.5, 1, -1.5]]];
  function dxfDocument(layers, entities) {
    const o = [];
    const g = (c, v) => o.push(String(c), String(v));
    g(0, 'SECTION'); g(2, 'HEADER'); g(9, '$ACADVER'); g(1, 'AC1009'); g(9, '$INSBASE'); g(10, 0); g(20, 0); g(30, 0);
    g(9, '$LTSCALE'); g(40, 1); g(0, 'ENDSEC');
    g(0, 'SECTION'); g(2, 'TABLES');
    g(0, 'TABLE'); g(2, 'LTYPE'); g(70, DXF_LTYPES.length);
    for (const [name, desc, pat] of DXF_LTYPES) {
      g(0, 'LTYPE'); g(2, name); g(70, 0); g(3, desc); g(72, 65); g(73, pat.length);
      g(40, pat.reduce((s, x) => s + Math.abs(x), 0)); for (const x of pat) g(49, x);
    }
    g(0, 'ENDTAB');
    g(0, 'TABLE'); g(2, 'LAYER'); g(70, layers.length);
    for (const [name, color, lt] of layers) { g(0, 'LAYER'); g(2, name); g(70, 0); g(62, color); g(6, lt); }
    g(0, 'ENDTAB'); g(0, 'ENDSEC');
    g(0, 'SECTION'); g(2, 'ENTITIES'); for (const e of entities) o.push(...e); g(0, 'ENDSEC'); g(0, 'EOF');
    return o.join('\r\n') + '\r\n';
  }
  const n4 = x => (Math.abs(x) < 1e-9 ? 0 : x).toFixed(4);
  const dxf = {
    line: (ly, x1, y1, x2, y2) => ['0', 'LINE', '8', ly, '10', n4(x1), '20', n4(y1), '30', '0', '11', n4(x2), '21', n4(y2), '31', '0'],
    circle: (ly, cx, cy, r) => ['0', 'CIRCLE', '8', ly, '10', n4(cx), '20', n4(cy), '30', '0', '40', n4(r)],
    arc: (ly, cx, cy, r, a0, a1) => ['0', 'ARC', '8', ly, '10', n4(cx), '20', n4(cy), '30', '0', '40', n4(r), '50', n4(a0), '51', n4(a1)],
    poly: (ly, pts, closed) => {
      const e = ['0', 'POLYLINE', '8', ly, '66', '1', '10', '0', '20', '0', '30', '0', '70', closed ? '1' : '0'];
      for (const p of pts) e.push('0', 'VERTEX', '8', ly, '10', n4(p[0]), '20', n4(p[1]), '30', '0');
      e.push('0', 'SEQEND', '8', ly); return e;
    },
    solid: (ly, a, b, c) => ['0', 'SOLID', '8', ly, '10', n4(a[0]), '20', n4(a[1]), '30', '0', '11', n4(b[0]), '21', n4(b[1]), '31', '0',
      '12', n4(c[0]), '22', n4(c[1]), '32', '0', '13', n4(c[0]), '23', n4(c[1]), '33', '0'],
    text: (ly, x, y, h, str, align, rot) => {
      const s = str.replace(/°/g, '%%d').replace(/Ø/g, '%%c').replace(/±/g, '%%p');
      const e = ['0', 'TEXT', '8', ly, '10', n4(x), '20', n4(y), '30', '0', '40', n4(h), '1', s];
      if (rot) e.push('50', n4(rot));
      const ha = { l: 0, c: 1, r: 2 }[align || 'l'];
      if (ha) e.push('72', String(ha), '11', n4(x), '21', n4(y), '31', '0');
      return e;
    },
  };
  function dxfProfile(pts, rHole, meta) {
    const ents = [dxf.poly('PROFILO', pts, true), dxf.circle('FORO', 0, 0, rHole),
      dxf.line('ASSI', -rHole - 5, 0, rHole + 5, 0), dxf.line('ASSI', 0, -rHole - 5, 0, rHole + 5)];
    if (meta) ents.push(dxf.text('TESTI', 0, -Math.max(...pts.map(p => Math.hypot(p[0], p[1]))) - 8, 3, meta, 'c'));
    return dxfDocument([['PROFILO', 7, 'CONTINUOUS'], ['FORO', 7, 'CONTINUOUS'], ['ASSI', 1, 'CENTER'], ['TESTI', 3, 'CONTINUOUS']], ents);
  }

  /* =====================================================================
     TAVOLA DI PROGETTO (A3 orizzontale, mm, origine in basso a sinistra)
     ===================================================================== */
  const SCALES = [[10, 1], [5, 1], [2, 1], [1, 1], [1, 2], [1, 5], [1, 10]];
  function makeSheet(D) {
    // D: { pts (profilo antiorario), pitch (profilo primitivo o null), rb, rr, rHole, b, h, type, lawName,
    //      e, phases:{thH,thA,thD}, lift:[[deg,s]...], table:[[deg,x,y]...], stats:{...}, date }
    const W = 420, H = 297, P = [];
    const L = (x1, y1, x2, y2, w = 0.25, lt = 'cont') => P.push({ t: 'line', x1, y1, x2, y2, w, lt });
    const T = (x, y, s, str, al = 'l', rot = 0) => P.push({ t: 'text', x, y, s, str, al, rot });
    const poly = (pts, closed, w = 0.5, lt = 'cont') => P.push({ t: 'poly', pts, closed, w, lt });
    const circ = (cx, cy, r, w = 0.25, lt = 'cont') => P.push({ t: 'circle', cx, cy, r, w, lt });
    const arc = (cx, cy, r, a0, a1, w = 0.25, lt = 'cont') => P.push({ t: 'arc', cx, cy, r, a0, a1, w, lt });
    const arrow = (x, y, ang) => {        // punta di freccia nel punto (x,y), rivolta verso ang (rad)
      const l = 3, h = 0.55, c = Math.cos(ang), s = Math.sin(ang);
      P.push({ t: 'fill', pts: [[x, y], [x - l * c - h * s, y - l * s + h * c], [x - l * c + h * s, y - l * s - h * c]] });
    };
    const fmt = (v, d = 1) => (Math.round(v * 10 ** d) / 10 ** d).toFixed(d).replace(/\.0+$/, '');
    // cornice
    P.push({ t: 'rect', x: 10, y: 10, w: W - 20, h: H - 20, wd: 0.7 });
    // scala della vista frontale
    const Rmax = Math.max(...D.pts.map(p => Math.hypot(p[0], p[1])), D.pitch ? Math.max(...D.pitch.map(p => Math.hypot(p[0], p[1]))) : 0);
    let sc = SCALES[SCALES.length - 1];
    for (const s of SCALES) if (Rmax * s[0] / s[1] <= 72) { sc = s; break; }
    const k = sc[0] / sc[1], cx = 120, cy = 160;
    const V = p => [cx + p[0] * k, cy + p[1] * k];
    // ---- vista frontale ----
    const ext = Rmax * k + 6;
    L(cx - ext, cy, cx + ext, cy, 0.18, 'center'); L(cx, cy - ext, cx, cy + ext, 0.18, 'center');
    circ(cx, cy, D.rb * k, 0.18, 'dash');                               // cerchio base
    if (D.pitch) poly(D.pitch.map(V), true, 0.18, 'center');            // profilo primitivo
    poly(D.pts.map(V), true, 0.6);                                       // profilo
    circ(cx, cy, D.rHole * k, 0.6);                                      // foro
    // quote: foro (diametro), cerchio base (raggio), raggio massimo
    const leader = (ang, r, len, txt) => {
      const x0 = cx + r * k * Math.cos(ang), y0 = cy + r * k * Math.sin(ang);
      const x1 = cx + (r * k + len) * Math.cos(ang), y1 = cy + (r * k + len) * Math.sin(ang);
      L(x0, y0, x1, y1, 0.18); arrow(x0, y0, ang + Math.PI);
      const right = Math.cos(ang) >= 0, x2 = x1 + (right ? 16 : -16);
      L(x1, y1, x2, y1, 0.18); T(right ? x1 + 1 : x1 - 1, y1 + 1, 3.5, txt, right ? 'l' : 'r');
    };
    // cerchio base: richiamo verso l'esterno (così non si sovrappone al foro)
    const RmaxAll = Math.max(...D.pts.map(p => Math.hypot(p[0], p[1])), D.pitch ? Math.max(...D.pitch.map(p => Math.hypot(p[0], p[1]))) : 0);
    leader(210 * DEG, D.rb, Math.max(8, RmaxAll * k - D.rb * k + 6), 'R' + fmt(D.rb) + ' cerchio base');
    // raggio massimo: nella direzione del punto più lontano
    const far = D.pts.reduce((m, p) => Math.hypot(p[0], p[1]) > Math.hypot(m[0], m[1]) ? p : m);
    const aF = Math.atan2(far[1], far[0]), rF = Math.hypot(far[0], far[1]);
    { const x1 = cx + rF * k * Math.cos(aF), y1 = cy + rF * k * Math.sin(aF);
      L(cx, cy, x1, y1, 0.18); arrow(x1, y1, aF);
      const xm = cx + rF * k * 0.6 * Math.cos(aF), ym = cy + rF * k * 0.6 * Math.sin(aF);
      T(xm + 2 * Math.sin(aF), ym - 2 * Math.cos(aF) - 3, 3.5, 'R' + fmt(rF), 'c'); }
    leader(150 * DEG, D.rHole, Math.max(8, RmaxAll * k - D.rHole * k + 10), 'Ø' + fmt(2 * D.rHole) + ' H7');
    // quote angolari delle fasi (la camma gira in senso orario: le fasi si susseguono in senso antiorario dall'alto)
    const Rd = Rmax * k + 14, ph = D.phases;
    const bounds = [0, ph.thH, ph.thH + ph.thA, ph.thH + ph.thA + ph.thD, 360];
    const names = ['salita', 'sosta', 'discesa', 'riposo'];
    for (let i = 0; i < 4; i++) {
      const t0 = bounds[i], t1 = bounds[i + 1]; if (t1 - t0 < 0.5) continue;
      const a0 = (90 + t0) * DEG, a1 = (90 + t1) * DEG;                 // in senso antiorario da a0 ad a1
      arc(cx, cy, Rd, a0 / DEG, a1 / DEG, 0.18);
      arrow(cx + Rd * Math.cos(a0), cy + Rd * Math.sin(a0), a0 - Math.PI / 2);
      arrow(cx + Rd * Math.cos(a1), cy + Rd * Math.sin(a1), a1 + Math.PI / 2);
      const am = (a0 + a1) / 2, rt = Rd + 5;
      T(cx + rt * Math.cos(am), cy + rt * Math.sin(am) - 1.2, 3.2, `${names[i]} ${fmt(t1 - t0)}°`, 'c');
    }
    for (const t of bounds.slice(0, 4)) {                               // linee di riferimento delle fasi
      const a = (90 + t) * DEG; L(cx + (D.rHole * k + 2) * Math.cos(a), cy + (D.rHole * k + 2) * Math.sin(a), cx + (Rd + 3) * Math.cos(a), cy + (Rd + 3) * Math.sin(a), 0.13);
    }
    // verso di rotazione
    arc(cx, cy, Rd + 13, 55, 80, 0.35); arrow(cx + (Rd + 13) * Math.cos(55 * DEG), cy + (Rd + 13) * Math.sin(55 * DEG), -35 * DEG);
    T(cx + (Rd + 16) * Math.cos(68 * DEG), cy + (Rd + 16) * Math.sin(68 * DEG), 3, 'rotazione', 'l');
    T(cx + 1.5, cy + Rd + 6, 3, '0° inizio salita', 'l');
    T(cx, 22, 5, `VISTA FRONTALE   scala ${sc[0]}:${sc[1]}`, 'c');
    // ---- vista laterale (a destra, metodo europeo) ----
    const ys = D.pts.map(p => p[1]), ymin = Math.min(...ys), ymax = Math.max(...ys);
    const sx = 262, bw = D.b * k;
    P.push({ t: 'rect', x: sx - bw / 2, y: cy + ymin * k, w: bw, h: (ymax - ymin) * k, wd: 0.6 });
    L(sx - bw / 2 - 4, cy, sx + bw / 2 + 4, cy, 0.18, 'center');
    L(sx - bw / 2, cy - D.rHole * k, sx + bw / 2, cy - D.rHole * k, 0.25, 'dash');
    L(sx - bw / 2, cy + D.rHole * k, sx + bw / 2, cy + D.rHole * k, 0.25, 'dash');
    // quota dello spessore
    const yq = cy + ymin * k - 8;
    L(sx - bw / 2, cy + ymin * k - 1, sx - bw / 2, yq - 2, 0.13); L(sx + bw / 2, cy + ymin * k - 1, sx + bw / 2, yq - 2, 0.13);
    L(sx - bw / 2, yq, sx + bw / 2, yq, 0.18); arrow(sx - bw / 2, yq, Math.PI); arrow(sx + bw / 2, yq, 0);
    if (bw >= 12) T(sx, yq - 5, 3.5, fmt(D.b), 'c');
    else T(sx + bw / 2 + 4, yq - 1.2, 3.5, fmt(D.b), 'l');           // quota stretta: testo a lato
    // quota dell'ingombro verticale
    const xq = sx + bw / 2 + 8;
    L(sx + bw / 2 + 1, cy + ymin * k, xq + 2, cy + ymin * k, 0.13); L(sx + bw / 2 + 1, cy + ymax * k, xq + 2, cy + ymax * k, 0.13);
    L(xq, cy + ymin * k, xq, cy + ymax * k, 0.18); arrow(xq, cy + ymin * k, -Math.PI / 2); arrow(xq, cy + ymax * k, Math.PI / 2);
    T(xq + 1.5, cy + (ymin + ymax) / 2 * k, 3.5, fmt(ymax - ymin), 'l', 90);
    T(sx, yq - 14, 5, 'VISTA LATERALE', 'c');
    // ---- diagramma delle alzate ----
    const gx = 300, gy = 212, gw = 105, gh = 55;
    L(gx, gy, gx + gw, gy, 0.25); L(gx, gy, gx, gy + gh, 0.25);
    const smax = Math.max(D.h, 1e-9);
    poly(D.lift.map(([t, s]) => [gx + t / 360 * gw, gy + s / smax * (gh - 5)]), false, 0.45);
    for (const t of [0, 90, 180, 270, 360]) { L(gx + t / 360 * gw, gy, gx + t / 360 * gw, gy - 1.5, 0.18); T(gx + t / 360 * gw, gy - 5, 2.8, t + '°', 'c'); }
    L(gx - 1.5, gy + gh - 5, gx, gy + gh - 5, 0.18); T(gx - 2.5, gy + gh - 6, 2.8, fmt(D.h, 2), 'r');
    T(gx - 2.5, gy - 1, 2.8, '0', 'r');
    T(gx + gw / 2, gy + gh + 3, 3.5, 'DIAGRAMMA DELLE ALZATE s(θ) [mm]'.replace('θ', 'angolo'), 'c');
    // ---- tabella delle coordinate ----
    const tx = 300, ty = 196, rows = D.table, half = Math.ceil(rows.length / 2), rh = 3.4;
    T(tx + 52, ty + 2, 3.5, 'COORDINATE DEL PROFILO [mm]', 'c');
    for (let c = 0; c < 2; c++) {
      const x0 = tx + c * 55;
      T(x0 + 8, ty - 4, 2.8, 'angolo', 'r'); T(x0 + 29, ty - 4, 2.8, 'x', 'r'); T(x0 + 49, ty - 4, 2.8, 'y', 'r');
      L(x0, ty - 5.5, x0 + 51, ty - 5.5, 0.18);
      rows.slice(c * half, (c + 1) * half).forEach(([t, x, y], i) => {
        const yy = ty - 9.5 - i * rh;
        T(x0 + 8, yy, 2.6, fmt(t, 0) + '°', 'r'); T(x0 + 29, yy, 2.6, x.toFixed(3), 'r'); T(x0 + 49, yy, 2.6, y.toFixed(3), 'r');
      });
    }
    T(tx, ty - 9.5 - half * rh - 1.5, 2.4, 'x, y nel riferimento della camma (asse y = inizio salita)', 'l');
    // ---- cartiglio ----
    const cbx = 230, cby = 10, cbw = 180, cbh = 42;
    P.push({ t: 'rect', x: cbx, y: cby, w: cbw, h: cbh, wd: 0.5 });
    L(cbx, cby + 30, cbx + cbw, cby + 30, 0.25); L(cbx + 110, cby, cbx + 110, cby + 30, 0.25);
    T(cbx + 3, cby + 34, 6, 'CAMMA A DISCO', 'l');
    T(cbx + cbw - 3, cby + 34, 3.2, `scala ${sc[0]}:${sc[1]}  ·  quote in mm  ·  metodo europeo`, 'r');
    const info = [
      `Punteria: ${D.type}${D.type === 'rotella' ? ` (rotella Ø${fmt(2 * D.rr)})` : ''}${D.e ? `, eccentricità ${fmt(D.e)}` : ''}`,
      `Legge: ${D.lawName}`,
      `Alzata ${fmt(D.h, 2)}  ·  raggio base ${fmt(D.rb)}  ·  spessore ${fmt(D.b)}  ·  foro Ø${fmt(2 * D.rHole)}`,
      `Fasi: salita ${fmt(ph.thH)}°, sosta ${fmt(ph.thA)}°, discesa ${fmt(ph.thD)}°, riposo ${fmt(360 - ph.thH - ph.thA - ph.thD)}°`,
    ];
    info.forEach((s, i) => T(cbx + 3, cby + 25 - i * 6.2, 3, s, 'l'));
    const st = D.stats || {};
    const info2 = [`Angolo di pressione max ${fmt(st.alpha || 0)}°`, `Raggio di curvatura min ${fmt(st.rho || 0)}`,
      `Raggio max del profilo ${fmt(rF, 2)}`, `Data ${D.date}`];
    info2.forEach((s, i) => T(cbx + 113, cby + 25 - i * 6.2, 3, s, 'l'));
    return { W, H, P, scale: sc };
  }

  /* ---------------- uscite della tavola ---------------- */
  const DASH = { cont: null, dash: [3, 1.5], center: [8, 1.5, 1, 1.5] };
  const lw = p => (p.t === 'rect' ? p.wd : p.w) || 0.25;      // spessore della linea (nei rettangoli w è la larghezza)
  function arcPts(p, n) {
    let a0 = p.a0, a1 = p.a1; while (a1 <= a0) a1 += 360;
    const m = n || Math.max(8, Math.ceil((a1 - a0) / 3)), out = [];
    for (let i = 0; i <= m; i++) { const a = (a0 + (a1 - a0) * i / m) * DEG; out.push([p.cx + p.r * Math.cos(a), p.cy + p.r * Math.sin(a)]); }
    return out;
  }
  function sheetSVG(S) {
    const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    const Y = y => (S.H - y).toFixed(3), X = x => x.toFixed(3);
    const st = p => `stroke="#000" stroke-width="${lw(p)}" fill="none"` + (DASH[p.lt] ? ` stroke-dasharray="${DASH[p.lt].join(' ')}"` : '');
    const o = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${S.W} ${S.H}" width="${S.W}mm" height="${S.H}mm" style="background:#fff">`];
    for (const p of S.P) {
      if (p.t === 'line') o.push(`<line x1="${X(p.x1)}" y1="${Y(p.y1)}" x2="${X(p.x2)}" y2="${Y(p.y2)}" ${st(p)}/>`);
      else if (p.t === 'poly') o.push(`<${p.closed ? 'polygon' : 'polyline'} points="${p.pts.map(q => X(q[0]) + ',' + Y(q[1])).join(' ')}" ${st(p)}/>`);
      else if (p.t === 'circle') o.push(`<circle cx="${X(p.cx)}" cy="${Y(p.cy)}" r="${p.r.toFixed(3)}" ${st(p)}/>`);
      else if (p.t === 'arc') o.push(`<polyline points="${arcPts(p).map(q => X(q[0]) + ',' + Y(q[1])).join(' ')}" ${st(p)}/>`);
      else if (p.t === 'rect') o.push(`<rect x="${X(p.x)}" y="${Y(p.y + p.h)}" width="${p.w.toFixed(3)}" height="${p.h.toFixed(3)}" ${st(p)}/>`);
      else if (p.t === 'fill') o.push(`<polygon points="${p.pts.map(q => X(q[0]) + ',' + Y(q[1])).join(' ')}" fill="#000"/>`);
      else if (p.t === 'text') {
        const anc = { l: 'start', c: 'middle', r: 'end' }[p.al];
        o.push(`<text x="${X(p.x)}" y="${Y(p.y)}" font-family="Helvetica,Arial,sans-serif" font-size="${p.s * 1.38}" text-anchor="${anc}"` +
          (p.rot ? ` transform="rotate(${-p.rot} ${X(p.x)} ${Y(p.y)})"` : '') + `>${esc(p.str)}</text>`);
      }
    }
    o.push('</svg>');
    return o.join('\n');
  }
  // larghezze Helvetica (unità /1000) per i caratteri 32..126; altri caratteri: 556
  const HW = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
  const winAnsi = { '°': 0xB0, 'Ø': 0xD8, '·': 0xB7, 'à': 0xE0, 'è': 0xE8, 'é': 0xE9, 'ì': 0xEC, 'ò': 0xF2, 'ù': 0xF9, '±': 0xB1 };
  function sheetPDF(S) {
    const k = 72 / 25.4, f = x => (x * k).toFixed(2), ops = [];
    const setStroke = p => { ops.push(`${(Math.max(lw(p), 0.1) * k).toFixed(2)} w`); ops.push(DASH[p.lt] ? `[${DASH[p.lt].map(x => (x * k).toFixed(2)).join(' ')}] 0 d` : '[] 0 d'); };
    const path = (pts, closed) => { ops.push(`${f(pts[0][0])} ${f(pts[0][1])} m`); for (let i = 1; i < pts.length; i++) ops.push(`${f(pts[i][0])} ${f(pts[i][1])} l`); ops.push(closed ? 'h S' : 'S'); };
    const enc = s => { let o = ''; for (const ch of s) { const c = winAnsi[ch] || ch.charCodeAt(0); if (ch === '(' || ch === ')' || ch === '\\') o += '\\' + ch; else if (c > 126) o += '\\' + c.toString(8).padStart(3, '0'); else o += ch; } return o; };
    const width = (s, size) => { let w = 0; for (const ch of s) { const c = ch.charCodeAt(0); w += (c >= 32 && c <= 126) ? HW[c - 32] : 556; } return w / 1000 * size; };
    ops.push('0 0 0 RG 0 0 0 rg 1 J 1 j');
    for (const p of S.P) {
      if (p.t === 'line') { setStroke(p); path([[p.x1, p.y1], [p.x2, p.y2]], false); }
      else if (p.t === 'poly') { setStroke(p); path(p.pts, p.closed); }
      else if (p.t === 'circle') { setStroke(p); path(arcPts({ cx: p.cx, cy: p.cy, r: p.r, a0: 0, a1: 360 }, 144), true); }
      else if (p.t === 'arc') { setStroke(p); path(arcPts(p), false); }
      else if (p.t === 'rect') { setStroke(p); ops.push(`${f(p.x)} ${f(p.y)} ${f(p.w)} ${f(p.h)} re S`); }
      else if (p.t === 'fill') { ops.push(`${f(p.pts[0][0])} ${f(p.pts[0][1])} m ${p.pts.slice(1).map(q => `${f(q[0])} ${f(q[1])} l`).join(' ')} h f`); }
      else if (p.t === 'text') {
        const size = p.s * 1.38 * k, w = width(p.str, size), dx = p.al === 'c' ? -w / 2 : p.al === 'r' ? -w : 0;
        const a = (p.rot || 0) * DEG, c = Math.cos(a), s = Math.sin(a);
        const x = p.x * k + dx * c, y = p.y * k + dx * s;
        ops.push(`BT /F1 ${size.toFixed(2)} Tf ${c.toFixed(4)} ${s.toFixed(4)} ${(-s).toFixed(4)} ${c.toFixed(4)} ${x.toFixed(2)} ${y.toFixed(2)} Tm (${enc(p.str)}) Tj ET`);
      }
    }
    const content = ops.join('\n');
    const objs = [
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${f(S.W)} ${f(S.H)}] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>`,
      `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
      `<< /Title (Tavola camma) /Producer (camma_3D.html) >>`,
    ];
    let out = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n'; const xref = [];
    objs.forEach((o, i) => { xref.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
    const xs = out.length;
    out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + xref.map(x => String(x).padStart(10, '0') + ' 00000 n \n').join('');
    out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info 6 0 R >>\nstartxref\n${xs}\n%%EOF\n`;
    // stringa "binaria" (un byte per carattere)
    const bytes = new Uint8Array(out.length); for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 0xff;
    return bytes;
  }
  function sheetDXF(S) {
    const lay = p => p.t === 'text' ? 'TESTI' : p.lt === 'dash' ? 'NASCOSTE' : p.lt === 'center' ? 'ASSI' : (lw(p) >= 0.45 ? 'CONTORNI' : 'QUOTE');
    const ents = [];
    for (const p of S.P) {
      const ly = lay(p);
      if (p.t === 'line') ents.push(dxf.line(ly, p.x1, p.y1, p.x2, p.y2));
      else if (p.t === 'poly') ents.push(dxf.poly(ly, p.pts, p.closed));
      else if (p.t === 'circle') ents.push(dxf.circle(ly, p.cx, p.cy, p.r));
      else if (p.t === 'arc') ents.push(dxf.arc(ly, p.cx, p.cy, p.r, p.a0, p.a1));
      else if (p.t === 'rect') ents.push(dxf.poly(ly, [[p.x, p.y], [p.x + p.w, p.y], [p.x + p.w, p.y + p.h], [p.x, p.y + p.h]], true));
      else if (p.t === 'fill') ents.push(dxf.solid('QUOTE', p.pts[0], p.pts[1], p.pts[2]));
      else if (p.t === 'text') ents.push(dxf.text('TESTI', p.x, p.y, p.s, p.str, p.al, p.rot));
    }
    return dxfDocument([['CONTORNI', 7, 'CONTINUOUS'], ['QUOTE', 3, 'CONTINUOUS'], ['NASCOSTE', 5, 'DASHED'], ['ASSI', 1, 'CENTER'], ['TESTI', 7, 'CONTINUOUS']], ents);
  }

  const API = { prepareProfile, solidTriangles, stlBinary, periodicCubicControl, stepSolid, dxfProfile, makeSheet, sheetSVG, sheetPDF, sheetDXF, signedArea };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.CamExport = API;
})(this);
