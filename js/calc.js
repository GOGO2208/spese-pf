// Calcoli puri del sito spese: importi, date (fuso Europe/Rome), filtri e aggregati.
// Nessun accesso a rete o DOM: tutto è testato in test/calc.test.html.
'use strict';

// ---------- importi (somme sempre in centesimi interi)
const cent = n => Math.round(n * 100);
const euro = c => c / 100;

function parseImporto(s) {
  if (typeof s === 'number') return s > 0 ? euro(cent(s)) : null;
  let t = String(s == null ? '' : s).replace(/€/g, '').replace(/\s/g, '');
  if (!t) return null;
  if (t.includes(',')) {
    // virgola = decimali, punti = migliaia (a gruppi di 3)
    if (!/^\d{1,3}(\.\d{3})*,\d{1,2}$|^\d+,\d{1,2}$/.test(t)) return null;
    t = t.replace(/\./g, '').replace(',', '.');
  } else if (/^\d{1,3}(\.\d{3})+$/.test(t)) {
    t = t.replace(/\./g, '');                       // "1.237" = milleduecentotrentasette
  } else if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  const n = Number(t);
  return n > 0 ? euro(cent(n)) : null;
}

function formatEuro(n) {
  const c = cent(Math.abs(n)), int = String(Math.floor(c / 100)), dec = String(c % 100).padStart(2, '0');
  return (n < 0 ? '-' : '') + int.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ',' + dec + ' €';
}

// ---------- date: stringhe "AAAA-MM-GG", "oggi" sempre ora italiana
function oggiRoma(now) {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(now || new Date());
  const v = t => p.find(x => x.type === t).value;
  return v('year') + '-' + v('month') + '-' + v('day');
}
const formatData = d => d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4);
const ultimoGiorno = (anno, mese) => new Date(Date.UTC(anno, mese, 0)).getUTCDate();
const pad2 = n => String(n).padStart(2, '0');
const dataClamp = (anno, mese, giorno) => anno + '-' + pad2(mese) + '-' + pad2(Math.min(giorno, ultimoGiorno(anno, mese)));
const meseDi = d => d.slice(0, 7);
function mesiTra(dal, al) {           // "AAAA-MM" inclusi
  const out = []; let [a, m] = dal.split('-').map(Number); const [a2, m2] = al.split('-').map(Number);
  while (a < a2 || (a === a2 && m <= m2)) { out.push(a + '-' + pad2(m)); if (++m > 12) { m = 1; a++; } }
  return out;
}
function spostaMese(mese, n) {        // "AAAA-MM" ± n mesi
  let [a, m] = mese.split('-').map(Number); m += n;
  while (m < 1) { m += 12; a--; } while (m > 12) { m -= 12; a++; }
  return a + '-' + pad2(m);
}

// ---------- filtri
function filtra(mov, f) {
  f = f || {};
  const testo = f.testo ? f.testo.toLowerCase() : '';
  return mov.filter(m =>
    (f.straordinari || !m.straordinario) &&
    (!f.dal || m.data >= f.dal) && (!f.al || m.data <= f.al) &&
    (!f.categorie || !f.categorie.length || f.categorie.includes(m.categoria)) &&
    (!f.banche || !f.banche.length || f.banche.includes(m.banca)) &&
    (f.casa == null || !!m.casa === f.casa) &&
    (!testo || ((m.nota || '') + ' ' + (m.categoria || '')).toLowerCase().includes(testo)));
}

// ---------- aggregati (su movimenti già filtrati)
const somma = (mov, tipo) => euro(mov.filter(m => m.tipo === tipo).reduce((s, m) => s + cent(m.importo), 0));

function riepilogoMese(mov, mese) {
  const qui = mov.filter(m => meseDi(m.data) === mese);
  const speso = somma(qui, 'uscita'), entrato = somma(qui, 'entrata');
  const risparmio = euro(cent(entrato) - cent(speso));
  const prec = mesiTra(spostaMese(mese, -12), spostaMese(mese, -1))
    .map(k => mov.filter(m => meseDi(m.data) === k)).filter(g => g.length);
  const mediaSpeso12 = prec.length ? euro(Math.round(prec.reduce((s, g) => s + cent(somma(g, 'uscita')), 0) / prec.length)) : null;
  return { speso, entrato, risparmio, tasso: entrato ? risparmio / entrato : null, mediaSpeso12 };
}

function perCategoria(mov) {
  const t = {};
  mov.filter(m => m.tipo === 'uscita').forEach(m => { t[m.categoria] = (t[m.categoria] || 0) + cent(m.importo); });
  return Object.keys(t).map(k => ({ categoria: k, totale: euro(t[k]) })).sort((a, b) => b.totale - a.totale);
}

function serieMensile(mov, dal, al) {
  return mesiTra(dal, al).map(k => {
    const g = mov.filter(m => meseDi(m.data) === k);
    return { mese: k, uscite: somma(g, 'uscita'), entrate: somma(g, 'entrata') };
  });
}

function calore(mov, dal, al) {
  const mesi = mesiTra(dal, al), usc = mov.filter(m => m.tipo === 'uscita');
  const categorie = perCategoria(usc.filter(m => meseDi(m.data) >= dal && meseDi(m.data) <= al)).map(x => x.categoria);
  const valori = categorie.map(c => mesi.map(k => somma(usc.filter(m => m.categoria === c && meseDi(m.data) === k), 'uscita')));
  return { mesi, categorie, valori };
}
