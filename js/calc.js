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

// ---------- ricorrenti
function addGiorni(d, n) {
  const t = new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10) + n));
  return t.getUTCFullYear() + '-' + pad2(t.getUTCMonth() + 1) + '-' + pad2(t.getUTCDate());
}
function importoAl(r, data) {                // vale l'ultimo cambio con dal <= data
  let v = r.importo == null ? null : r.importo;
  (r.cambi || []).slice().sort((a, b) => a.dal < b.dal ? -1 : 1).forEach(c => { if (c.dal <= data) v = c.importo; });
  return v;
}
function occorrenze(r, dal, al) {
  const da = r.inizio && r.inizio > dal ? r.inizio : dal, a = r.fine && r.fine < al ? r.fine : al;
  if (da > a) return [];
  const voce = (data, importo) => ({ ricorrente_id: r.id, data, importo, certezza: r.certezza });
  if (r.frequenza === 'date')
    return (r.date_previste || []).filter(x => x.data >= da && x.data <= a).map(x => voce(x.data, x.importo));
  const out = [];
  for (const k of mesiTra(meseDi(da), meseDi(a))) {
    const [y, m] = k.split('-').map(Number);
    if (r.frequenza === 'annuale' && m !== r.mese) continue;
    if (r.frequenza === 'bimestrale' && ((y - +r.inizio.slice(0, 4)) * 12 + m - +r.inizio.slice(5, 7)) % 2) continue;
    const d = dataClamp(y, m, r.giorno);
    if (d >= da && d <= a) out.push(voce(d, importoAl(r, d)));
  }
  return out;
}
const confermata = (o, mov) => mov.some(m => m.ricorrente_id === o.ricorrente_id && m.ricorrenza_data === o.data);
function daConfermare(ricorrenti, movimenti, oggi) {
  return ricorrenti.flatMap(r => occorrenze(r, r.inizio || oggi, oggi)).filter(o => !confermata(o, movimenti))
    .sort((a, b) => a.data < b.data ? -1 : 1);
}
function stimaImporto(r, storico) {
  const st = storico.filter(m => m.ricorrente_id === r.id)
    .sort((a, b) => (a.ricorrenza_data || a.data) < (b.ricorrenza_data || b.data) ? -1 : 1).slice(-6).map(m => m.importo);
  if (!st.length) return { importo: r.importo, min: r.importo, max: r.importo, n: 0 };
  return { importo: euro(Math.round(st.reduce((s, v) => s + cent(v), 0) / st.length)), min: Math.min(...st), max: Math.max(...st), n: st.length };
}
const fuoriSoglia = (previsto, confermato) => cent(confermato) > cent(previsto) * 1.15;

function futureOccorrenze(ricorrenti, movimenti, dal, al) {
  return ricorrenti.flatMap(r => occorrenze(r, dal, al).map(o => {
    if (r.certezza === 'stimata') { const s = stimaImporto(r, movimenti); o.importo = s.importo; o.min = s.min; o.max = s.max; }
    if (r.certezza === 'da_definire') o.importo = null;
    o.nome = r.nome; o.tipo = 'ricorrente'; return o;
  })).filter(o => !confermata(o, movimenti));
}
function scadenzario(ricorrenti, contratti, movimenti, oggi, giorni) {
  const al = addGiorni(oggi, giorni), out = futureOccorrenze(ricorrenti, movimenti, oggi, al);
  (contratti || []).forEach(k => {
    if (!k.scadenza) return;
    const nome = k.fornitore || k.tipo;
    if (k.preavviso_giorni) out.push({ data: addGiorni(k.scadenza, -k.preavviso_giorni), nome: nome + ' — termine disdetta', importo: null, certezza: 'promemoria', tipo: 'contratto', contratto_id: k.id });
    out.push({ data: k.scadenza, nome: nome + ' — scadenza', importo: null, certezza: 'promemoria', tipo: 'contratto', contratto_id: k.id });
  });
  return out.filter(o => o.data >= oggi && o.data <= al).sort((a, b) => a.data < b.data ? -1 : a.data > b.data ? 1 : 0);
}
function previsione12Mesi(ricorrenti, movimenti, oggi) {
  const mesi = mesiTra(meseDi(oggi), spostaMese(meseDi(oggi), 11)), fine = mesi[11] + '-31';
  const occ = futureOccorrenze(ricorrenti, movimenti, oggi, fine);
  return mesi.map(k => {
    const g = occ.filter(o => meseDi(o.data) === k);
    const tot = c => euro(g.filter(o => o.certezza === c && o.importo != null).reduce((s, o) => s + cent(o.importo), 0));
    return { mese: k, certo: tot('certa'), stimato: tot('stimata'), daDefinire: g.filter(o => o.importo == null).length };
  });
}

// ---------- mutuo (180.000 €, 15 anni; 10 anni fisso 2,85%, poi Euribor 3M + 1,10%)
const MUTUO = { capitale: 180000, mesi: 180, tassoFisso: 0.0285, mesiFisso: 120, spread: 0.011, euriborStimato: 0.026,
  rata: 1237.86, incasso: 2.50, primaRata: '2026-07', primaRataImporto: 1308.13, giornoRata: 1 };
function ratePagate(oggi) {
  if (meseDi(oggi) < MUTUO.primaRata) return 0;
  return Math.min(MUTUO.mesi, mesiTra(MUTUO.primaRata, meseDi(oggi)).filter(k => {
    const [y, m] = k.split('-').map(Number); return dataClamp(y, m, MUTUO.giornoRata) <= oggi;
  }).length);
}
function residuoDopo(c, tassoAnnuo, mesiTot, k) {     // piano alla francese: residuo dopo k rate su mesiTot
  const i = tassoAnnuo / 12, rata = c * i / (1 - Math.pow(1 + i, -mesiTot));
  for (let n = 0; n < k; n++) c -= rata - c * i;
  return c;
}
function residuoMutuo(oggi) {
  const k = ratePagate(oggi), F = MUTUO.mesiFisso;
  if (k <= F) return euro(cent(residuoDopo(MUTUO.capitale, MUTUO.tassoFisso, MUTUO.mesi, k)));
  const c = residuoDopo(MUTUO.capitale, MUTUO.tassoFisso, MUTUO.mesi, F);
  return euro(cent(Math.max(0, residuoDopo(c, MUTUO.euriborStimato + MUTUO.spread, MUTUO.mesi - F, k - F))));
}
const mesiAlVariabile = oggi => Math.max(0, MUTUO.mesiFisso - ratePagate(oggi));

function calore(mov, dal, al) {
  const mesi = mesiTra(dal, al), usc = mov.filter(m => m.tipo === 'uscita');
  const categorie = perCategoria(usc.filter(m => meseDi(m.data) >= dal && meseDi(m.data) <= al)).map(x => x.categoria);
  const valori = categorie.map(c => mesi.map(k => somma(usc.filter(m => m.categoria === c && meseDi(m.data) === k), 'uscita')));
  return { mesi, categorie, valori };
}

// ---------- movimenti di patrimonio: vendere o comprare oro e investimenti non è guadagnare o spendere
// (esclusi da entrate, spese, risparmio e grafici; mostrati a parte)
const PATRIMONIO = { entrata: ['Disinvestimenti'], uscita: ['Investimenti'] };
const diPatrimonio = m => (PATRIMONIO[m.tipo || 'uscita'] || []).includes(m.categoria);
