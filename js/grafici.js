// Grafici SVG fatti a mano. Colori solo da variabili CSS (--s1, --s2, --calore-*, --griglia, --carta): reggono tema chiaro e scuro.
// Ogni segno ha un <title> con il valore formattato (tooltip al passaggio del mouse / tocco lungo).
'use strict';
const NS = 'http://www.w3.org/2000/svg';
function s(tag, attr, ...figli) {
  const el = document.createElementNS(NS, tag);
  Object.entries(attr || {}).forEach(([k, v]) => { if (v != null) el.setAttribute(k, v); });
  figli.flat().forEach(f => { if (f != null) el.append(f.nodeType ? f : document.createTextNode(String(f))); });
  return el;
}
const tt = testo => s('title', null, testo);
const accorcia = (t, spazio) => { const n = Math.floor((spazio - 10) / 6.3); return t.length > n ? t.slice(0, n - 1) + "…" : t; };
const SERIE = ['var(--s1)', 'var(--s2)'];
const meseBreve = k => k.slice(5, 7) + '/' + k.slice(0, 4);
// larghezza del disegno = larghezza utile dello schermo (le scritte restano a 11px anche da telefono)
const larghezza = () => Math.max(300, Math.min(640, ((typeof window !== "undefined" && window.innerWidth) || 640) - 64));
const svgBase = (w, hgt, etichetta) => s('svg', { viewBox: '0 0 ' + w + ' ' + hgt, width: w, height: hgt, role: 'img', 'aria-label': etichetta || 'grafico' });
const vuoto = () => { const g = svgBase(larghezza(), 40); g.append(s('text', { x: 0, y: 24 }, 'Nessun dato nel periodo')); return g; };
function scalaY(max) {                  // massimo "tondo" e 4 tacche
  if (!(max > 0)) return { top: 1, tacche: [0] };
  const p = Math.pow(10, Math.floor(Math.log10(max / 4)));
  const passo = [1, 2, 2.5, 5, 10].map(x => x * p).find(x => x * 4 >= max);
  return { top: passo * 4, tacche: [0, 1, 2, 3, 4].map(i => passo * i) };
}
const eurBreve = v => v >= 1000 ? (v / 1000).toLocaleString('it-IT', { maximumFractionDigits: 1 }) + 'k' : String(Math.round(v));
function legenda(nomi, y) {
  const g = s('g', { class: 'legenda' }); let x = 0;
  nomi.forEach((n, i) => { g.append(s('rect', { x, y: y - 9, width: 10, height: 10, rx: 2, fill: SERIE[i] }), s('text', { x: x + 14, y }, n)); x += 22 + n.length * 7; });
  return g;
}

// [{etichetta, valore}] → barre orizzontali ordinate come arrivano
// opz.scegli(d): se c'è, ogni riga è un pulsante (tocco, Invio o spazio) con data-voce = etichetta
function barreOrizzontali(dati, opz) {
  opz = opz || {};
  if (!dati || !dati.length) return vuoto();
  const W = larghezza(), L = Math.min(150, Math.round(W * 0.34)), R = 84, riga = 26, H = dati.length * riga + 4;
  const max = Math.max(...dati.map(d => d.valore)) || 1, svg = svgBase(W, H, opz.etichetta);
  dati.forEach((d, i) => {
    const y = i * riga + 4, w = Math.max(2, (W - L - R) * d.valore / max), titolo = d.etichetta + ': ' + formatEuro(d.valore);
    const g = opz.scegli ? s('g', { class: 'cliccabile', 'data-voce': d.etichetta, role: 'button', tabindex: 0, 'aria-label': titolo + ', mostra le spese' }) : s('g');
    if (opz.scegli) {
      g.append(s('rect', { x: 0, y, width: W, height: riga - 2, fill: 'transparent', class: 'area' }));
      g.addEventListener('click', () => opz.scegli(d));
      g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); opz.scegli(d); } });
    }
    svg.append(g);
    g.append(s('g', null,
      s('text', { x: L - 8, y: y + 13, 'text-anchor': 'end' }, accorcia(d.etichetta, L)),
      s('rect', { x: L, y: y + 3, width: w.toFixed(1), height: 14, rx: 4, fill: opz.colore || SERIE[0] }, tt(titolo)),
      s('text', { x: L + w + 6, y: y + 14 }, formatEuro(d.valore))));
  });
  return svg;
}

// [{mese, serie:{Nome: valore}}] → linee (max 2 serie), legenda in alto ed etichetta diretta a fine linea
function linee(dati, opz) {
  opz = opz || {};
  if (!dati || !dati.length) return vuoto();
  const nomi = Object.keys(dati[0].serie).slice(0, 2), W = larghezza(), H = 240, L = 48, R = 64, T = 28, B = 26;
  const max = Math.max(...dati.flatMap(d => nomi.map(n => d.serie[n] || 0))), sc = scalaY(max), svg = svgBase(W, H, opz.etichetta);
  const x = i => L + (dati.length === 1 ? (W - L - R) / 2 : i * (W - L - R) / (dati.length - 1)), y = v => T + (H - T - B) * (1 - v / sc.top);
  sc.tacche.forEach(t => svg.append(s('line', { x1: L, x2: W - R, y1: y(t), y2: y(t), stroke: 'var(--griglia)', 'stroke-width': 1 }),
    s('text', { x: L - 6, y: y(t) + 4, 'text-anchor': 'end' }, eurBreve(t))));
  const ogni = Math.max(1, Math.ceil(dati.length / Math.max(4, Math.floor(W / 80))));
  dati.forEach((d, i) => { if (i % ogni === 0 || i === dati.length - 1) svg.append(s('text', { x: x(i), y: H - 8, 'text-anchor': 'middle' }, meseBreve(d.mese).replace(/\/20/, '/'))); });
  svg.append(legenda(nomi, 14));
  nomi.forEach((n, k) => {
    const pts = dati.map((d, i) => [x(i), y(d.serie[n] || 0)]);
    svg.append(s('path', { d: 'M' + pts.map(p => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' L'), fill: 'none', stroke: SERIE[k], 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
    dati.forEach((d, i) => svg.append(s('circle', { cx: pts[i][0].toFixed(1), cy: pts[i][1].toFixed(1), r: 4, fill: SERIE[k], stroke: 'var(--carta)', 'stroke-width': 2 },
      tt(n + ' · ' + meseBreve(d.mese) + ': ' + formatEuro(d.serie[n] || 0)))));
    const ult = pts[pts.length - 1];
    svg.append(s('text', { x: ult[0] + 8, y: ult[1] + 4 + (k ? 10 : -2) }, n));
  });
  return svg;
}

// {mesi, categorie, valori[cat][mese]} → mappa di calore a una tinta (chiaro → scuro)
function mappaCalore(m, opz) {
  opz = opz || {};
  if (!m || !m.categorie.length) return vuoto();
  const L0 = larghezza(), L = Math.min(150, Math.round(L0 * 0.34)), cw = Math.max(14, Math.min(40, Math.floor((L0 - L - 4) / m.mesi.length))), ch = 22, T = 22;
  const W = L + cw * m.mesi.length + 4, H = T + ch * m.categorie.length + 4, svg = svgBase(W, H, opz.etichetta);
  const max = Math.max(...m.valori.flat()) || 1, ogni = Math.max(1, Math.ceil(m.mesi.length / Math.max(3, Math.floor((L0 - L) / 60))));
  m.mesi.forEach((k, j) => { if (j % ogni === 0) svg.append(s('text', { x: L + j * cw, y: 14 }, meseBreve(k).replace(/\/20/, '/'))); });
  m.categorie.forEach((c, i) => {
    svg.append(s('text', { x: L - 8, y: T + i * ch + 15, 'text-anchor': 'end' }, accorcia(c, L)));
    m.mesi.forEach((k, j) => {
      const v = m.valori[i][j];
      svg.append(s('rect', { x: L + j * cw, y: T + i * ch, width: cw - 2, height: ch - 2, rx: 3, 'data-valore': v,
        fill: v > 0 ? 'var(--calore-1)' : 'var(--calore-0)', 'fill-opacity': v > 0 ? (0.15 + 0.85 * v / max).toFixed(3) : 1 },
        tt(c + ' · ' + meseBreve(k) + ': ' + formatEuro(v))));
    });
  });
  return svg;
}

// [{etichetta, parti:{Nome: valore}}], nomi → colonne impilate (max 2 parti), 2px di stacco tra le parti
function barreImpilate(dati, nomi, opz) {
  opz = opz || {};
  if (!dati || !dati.length) return vuoto();
  nomi = nomi.slice(0, 2);
  const W = larghezza(), H = 220, L = 44, T = 28, B = 26, R = 8, svg = svgBase(W, H, opz.etichetta);
  const tot = d => nomi.reduce((a, n) => a + (d.parti[n] || 0), 0), sc = scalaY(Math.max(...dati.map(tot)));
  const y = v => (H - T - B) * v / sc.top, larg = (W - L - R) / dati.length, bw = Math.min(36, larg * 0.6);
  sc.tacche.forEach(t => svg.append(s('line', { x1: L, x2: W - R, y1: H - B - y(t), y2: H - B - y(t), stroke: 'var(--griglia)', 'stroke-width': 1 }),
    s('text', { x: L - 6, y: H - B - y(t) + 4, 'text-anchor': 'end' }, eurBreve(t))));
  svg.append(legenda(nomi, 14));
  const ogni = Math.max(1, Math.ceil(dati.length / Math.max(4, Math.floor(W / 50))));
  dati.forEach((d, i) => {
    const cx = L + larg * i + larg / 2; let base = H - B;
    nomi.forEach((n, k) => {
      const v = d.parti[n] || 0; if (!(v > 0)) return;
      const hh = Math.max(2, y(v) - (base < H - B ? 2 : 0));
      svg.append(s('rect', { x: (cx - bw / 2).toFixed(1), y: (base - hh).toFixed(1), width: bw.toFixed(1), height: hh.toFixed(1), rx: 4, fill: SERIE[k], 'data-parte': n },
        tt(d.etichetta + ' · ' + n + ': ' + formatEuro(v))));
      base -= hh + 2;
    });
    if (i % ogni === 0) svg.append(s('text', { x: cx, y: H - 8, 'text-anchor': 'middle' }, d.etichetta.replace(/\/20/, '/')));
  });
  return svg;
}

// [{etichetta, parti:{Nome: valore}}], nomi → colonne affiancate per gruppo (max 2), 2px di stacco, legenda in alto
function barreAffiancate(dati, nomi, opz) {
  opz = opz || {};
  if (!dati || !dati.length) return vuoto();
  nomi = nomi.slice(0, 2);
  const W = larghezza(), H = 220, L = 44, T = 28, B = 26, R = 8, svg = svgBase(W, H, opz.etichetta);
  const sc = scalaY(Math.max(...dati.flatMap(d => nomi.map(n => d.parti[n] || 0))));
  const y = v => (H - T - B) * v / sc.top, larg = (W - L - R) / dati.length, bw = Math.max(3, Math.min(16, (larg * 0.72 - 2) / nomi.length));
  sc.tacche.forEach(t => svg.append(s('line', { x1: L, x2: W - R, y1: H - B - y(t), y2: H - B - y(t), stroke: 'var(--griglia)', 'stroke-width': 1 }),
    s('text', { x: L - 6, y: H - B - y(t) + 4, 'text-anchor': 'end' }, eurBreve(t))));
  svg.append(legenda(nomi, 14));
  const ogni = Math.max(1, Math.ceil(dati.length / Math.max(4, Math.floor(W / 50))));
  dati.forEach((d, i) => {
    const cx = L + larg * i + larg / 2, x0 = cx - (bw * nomi.length + 2 * (nomi.length - 1)) / 2;
    nomi.forEach((n, k) => {
      const v = d.parti[n] || 0, hh = v > 0 ? Math.max(2, y(v)) : 0;
      if (!hh) return;
      svg.append(s('path', { d: barraArrotondata(x0 + k * (bw + 2), H - B - hh, bw, hh, Math.min(4, bw / 2)), fill: SERIE[k], 'data-parte': n },
        tt(d.etichetta + ' · ' + n + ': ' + formatEuro(v))));
    });
    // area di tocco grande quanto la colonna del mese, con il riepilogo del mese
    svg.append(s('rect', { x: (L + larg * i).toFixed(1), y: T, width: larg.toFixed(1), height: H - T - B, fill: 'transparent' },
      tt(d.etichetta + '\n' + nomi.map(n => n + ': ' + formatEuro(d.parti[n] || 0)).join('\n'))));
    if (i % ogni === 0) svg.append(s('text', { x: cx, y: H - 8, 'text-anchor': 'middle' }, d.etichetta.replace(/\/20/, '/')));
  });
  return svg;
}
// rettangolo con gli angoli in alto arrotondati e la base dritta sull'asse
function barraArrotondata(x, y, w, hh, r) {
  r = Math.min(r, hh);
  return 'M' + x.toFixed(1) + ',' + (y + hh).toFixed(1) + 'V' + (y + r).toFixed(1) + 'Q' + x.toFixed(1) + ',' + y.toFixed(1) + ' ' + (x + r).toFixed(1) + ',' + y.toFixed(1) +
    'H' + (x + w - r).toFixed(1) + 'Q' + (x + w).toFixed(1) + ',' + y.toFixed(1) + ' ' + (x + w).toFixed(1) + ',' + (y + r).toFixed(1) + 'V' + (y + hh).toFixed(1) + 'Z';
}
