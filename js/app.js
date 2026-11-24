// Interfaccia del sito spese. avvia(api, nodo, {oggi}) disegna tutto dentro nodo.
// Dipende da calc.js e grafici.js; i dati arrivano solo tramite l'oggetto api (vero: api.js, finto: test/fixture/api-finta.js).
'use strict';

// ---------- utilità DOM
function h(tag, attr, ...figli) {
  const el = document.createElement(tag);
  Object.entries(attr || {}).forEach(([k, v]) => {
    if (v == null || v === false) return;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  });
  figli.flat().forEach(f => { if (f != null && f !== false) el.append(f.nodeType ? f : String(f)); });
  return el;
}
const leggiLS = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
const scriviLS = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage non disponibile */ } };

const MESSAGGI = {
  pausa: 'Archivio in pausa: riattivalo dal pannello Supabase (supabase.com → il progetto → Restore), poi ricarica la pagina.',
  offline: 'Sei offline: controlla la connessione e riprova.',
  non_autorizzato: 'Accesso non autorizzato: questo account non è tra quelli ammessi.',
  conflitto: 'Già confermata.',
  errore: 'Qualcosa è andato storto'
};
const messaggioErrore = e => (MESSAGGI[e && e.codice] || MESSAGGI.errore) + (e && e.codice === 'errore' && e.messaggio ? ': ' + e.messaggio : '');

const SCHEDE = [
  { id: 'personali', nome: 'Personali', solo: 'titolare' },
  { id: 'altre', nome: 'Altre spese' },
  { id: 'casa', nome: 'Casa' },
  { id: 'scadenzario', nome: 'Scadenzario' },
  { id: 'contratti', nome: 'Contratti' }
];

// ---------- avvio e stati
async function avvia(api, nodo, opz) {
  opz = opz || {};
  const st = { api, nodo, oggi: opz.oggi || oggiRoma(), ruolo: null, scheda: opz.scheda || null, dati: {} };
  try {
    if (!(await api.sessione())) { schermata(st, 'login'); return st; }
    st.ruolo = await api.ruolo();
    if (!st.ruolo) { schermata(st, 'non_autorizzato'); return st; }
    await carica(st);
    if (!st.scheda) st.scheda = st.ruolo === 'titolare' ? 'personali' : 'casa';
    disegna(st);
  } catch (e) { schermata(st, e && MESSAGGI[e.codice] ? e.codice : 'errore', e); }
  return st;
}

async function carica(st) {
  const tabelle = ['altre_spese', 'spese_casa', 'casa_tutte', 'ricorrenti', 'contratti', 'categorie'];
  if (st.ruolo === 'titolare') tabelle.push('movimenti_personali');
  const [ris, nomi] = await Promise.all([Promise.all(tabelle.map(t => st.api.leggi(t))), st.api.nomi ? st.api.nomi() : {}]);
  tabelle.forEach((t, i) => { st.dati[t] = ris[i] || []; });
  st.nomi = nomi || {};
  if (!st.dati.movimenti_personali) st.dati.movimenti_personali = [];
}

function schermata(st, tipo, err) {
  const r = st.nodo; r.replaceChildren();
  if (tipo === 'login') {
    r.append(h('main', { class: 'centro' }, h('h1', null, 'Spese di casa'),
      h('p', null, 'Accedi con il tuo account Google.'),
      h('button', { class: 'primario', 'data-azione': 'entra', onclick: () => st.api.entra() }, 'Entra con Google')));
    return;
  }
  r.append(h('main', { class: 'centro' }, h('h1', null, 'Spese di casa'),
    h('p', { class: 'avviso', role: 'alert' }, tipo === 'errore' ? messaggioErrore(err) : MESSAGGI[tipo]),
    tipo === 'non_autorizzato' ? h('button', { 'data-azione': 'esci', onclick: () => st.api.esci() }, 'Esci') :
      h('button', { 'data-azione': 'riprova', onclick: () => location.reload() }, 'Riprova')));
}

function disegna(st) {
  const r = st.nodo; r.replaceChildren();
  const schede = SCHEDE.filter(s => !s.solo || s.solo === st.ruolo);
  const nav = h('nav', { class: 'schede' }, schede.map(s => h('button', {
    'data-scheda': s.id, class: s.id === st.scheda ? 'attiva' : null,
    onclick: () => { st.scheda = s.id; disegna(st); }
  }, s.nome)));
  const corpo = h('main', { id: 'corpo' });
  r.append(h('header', { class: 'testata' }, h('span', { class: 'titolo' }, 'Spese di casa'),
    h('button', { class: 'piccolo', 'data-azione': 'esci', onclick: () => st.api.esci() }, 'Esci')), nav, corpo);
  (VISTE[st.scheda] || (() => {}))(corpo, st);
}

// Ricarica i dati e ridisegna mantenendo la scheda; gli errori diventano un messaggio in pagina.
async function aggiorna(st) {
  try { await carica(st); disegna(st); } catch (e) { mostraErrore(st, e); }
}
function mostraErrore(st, e) {
  const c = st.nodo.querySelector('#corpo') || st.nodo;
  const vecchio = c.querySelector('.avviso.errore'); if (vecchio) vecchio.remove();
  c.prepend(h('p', { class: 'avviso errore', role: 'alert' }, messaggioErrore(e)));
}

// ---------- liste fisse (le stesse di db/010_categorie.sql; si usano quelle dell'archivio se ci sono)
const LISTE = {
  uscita: ['Spesa', 'Ristorante', 'Lavoro', 'Svago', 'Sport', 'Abbigliamento', 'Cura personale', 'Salute', 'Regalo', 'Vacanza', 'Auto', 'Trasporto', 'Abbonamenti e telefono', 'Tasse', 'Versamento casa', 'Casa', 'Varie'],
  entrata: ['Stipendio', 'Rimborso', 'Interessi', 'Disinvestimenti', 'Altro'],
  casa: ['Mutuo', 'Condominio', 'Luce', 'Internet', 'Polizza casa', 'TARI', 'Arredamento', 'Elettrodomestici', 'Manutenzione', 'Lavori', 'Notaio e imposte', 'Altro'],
  banche: ['ISP', 'BBVA', 'Revolut', 'Paypal', 'Contanti', 'Altro']
};
function lista(st, sezione, tipo) {
  const db = (st.dati.categorie || []).filter(c => c.sezione === sezione && c.tipo === tipo).sort((a, b) => a.ordine - b.ordine).map(c => c.nome);
  return db.length ? db : (sezione === 'casa' ? LISTE.casa : LISTE[tipo]);
}
const TABELLA = { personali: 'movimenti_personali', altre: 'altre_spese', casa: 'spese_casa' };
const numeroInCampo = n => n == null ? '' : String(n).replace('.', ',');
const opzioni = (valori, scelto) => valori.map(v => h('option', { value: v, selected: v === scelto }, v));
const conRecenti = (valori, recenti) => (recenti || []).filter(v => valori.includes(v)).concat(valori.filter(v => !(recenti || []).includes(v)));

// ---------- modulo di inserimento (sezione: personali | altre | casa)
// opz.preset: valori iniziali (sostituiscono la bozza); opz.extra: campi aggiunti alla riga (ricorrente_id, ricorrenza_data)
function moduloSpesa(contenitore, sezione, st, opz) {
  opz = opz || {};
  const tab = TABELLA[sezione], chiaveBozza = 'bozza:' + tab;
  const v = Object.assign({ tipo: 'uscita', data: st.oggi, banca: leggiLS('ultime:banca') || 'ISP', tipo_spesa: 'extra' },
    opz.preset ? opz.preset : (leggiLS(chiaveBozza) || {}));
  const vecchio = contenitore.querySelector('.modulo'); if (vecchio) vecchio.remove();
  const modulo = h('form', { class: 'modulo', onsubmit: e => { e.preventDefault(); salva(); } });
  const msg = h('p', { class: 'avviso errore', role: 'alert', hidden: true });
  const salvaBozza = () => { if (!opz.preset) scriviLS(chiaveBozza, leggiCampi()); };
  modulo.addEventListener('input', salvaBozza); modulo.addEventListener('change', salvaBozza);
  const campo = (nome, etichetta, el) => { el.setAttribute('data-campo', nome); return h('div', null, h('label', null, etichetta), el); };
  const leggiCampi = () => {
    const o = { tipo: v.tipo };
    modulo.querySelectorAll('[data-campo]').forEach(el => { o[el.getAttribute('data-campo')] = el.type === 'checkbox' ? el.checked : el.value; });
    return o;
  };
  function disegnaCampi() {
    modulo.replaceChildren();
    const titolo = { personali: 'Movimento personale', altre: 'Altra spesa', casa: 'Spesa di casa' }[sezione];
    modulo.append(h('h3', null, opz.titolo || titolo));
    if (sezione === 'personali') {
      modulo.append(h('div', { class: 'interruttore' },
        h('button', { type: 'button', 'data-azione': 'tipo-uscita', class: v.tipo === 'uscita' ? 'attiva' : null, onclick: () => { Object.assign(v, leggiCampi(), { tipo: 'uscita', categoria: null }); disegnaCampi(); } }, 'Uscita'),
        h('button', { type: 'button', 'data-azione': 'tipo-entrata', class: v.tipo === 'entrata' ? 'attiva' : null, onclick: () => { Object.assign(v, leggiCampi(), { tipo: 'entrata', categoria: null }); disegnaCampi(); } }, 'Entrata')));
    }
    modulo.append(campo('importo', 'Importo (€)', h('input', { inputmode: 'decimal', autocomplete: 'off', placeholder: '0,00', value: v.importo || '' })));
    if (sezione === 'casa') {
      modulo.append(campo('voce', 'Voce', h('select', null, opzioni(lista(st, 'casa', 'uscita'), v.voce))));
      modulo.append(campo('tipo_spesa', 'Tipo', h('select', null, h('option', { value: 'extra', selected: v.tipo_spesa === 'extra' }, 'Extra'), h('option', { value: 'ricorrente', selected: v.tipo_spesa === 'ricorrente' }, 'Ricorrente'))));
      const contratti = st.dati.contratti || [];
      if (contratti.length) modulo.append(campo('contratto_id', 'Contratto (facoltativo)', h('select', null, h('option', { value: '' }, '—'),
        contratti.map(k => h('option', { value: k.id, selected: k.id === v.contratto_id }, (k.fornitore || k.tipo) + (k.oggetto ? ' — ' + k.oggetto : ''))))));
    } else {
      const sez = sezione === 'personali' ? 'personali' : 'altre', tipo = sezione === 'personali' ? v.tipo : 'uscita';
      const cat = conRecenti(lista(st, sez, tipo), leggiLS('ultime:' + sez + ':' + tipo));
      modulo.append(campo('categoria', 'Categoria', h('select', null, opzioni(cat, v.categoria || cat[0]))));
    }
    if (sezione === 'personali') {
      modulo.append(campo('banca', 'Banca', h('select', null, opzioni(LISTE.banche, v.banca))));
      if (v.tipo === 'uscita') {
        const casella = h('input', { type: 'checkbox', 'data-campo': 'casa', checked: v.casa === true || v.casa === 'true' });
        const voce = campo('voce_casa', 'Voce casa', h('select', null, opzioni(lista(st, 'casa', 'uscita'), v.voce_casa || 'Altro')));
        voce.hidden = !casella.checked;
        casella.addEventListener('change', () => { voce.hidden = !casella.checked; });
        modulo.append(h('label', { class: 'riga' }, casella, 'Spesa di casa (compare anche in Casa)'), voce);
      }
    }
    modulo.append(campo('nota', 'Nota', h('input', { autocomplete: 'off', value: v.nota || '' })));
    modulo.append(campo('data', 'Data', h('input', { type: 'date', value: v.data || st.oggi })));
    modulo.append(msg, h('div', { class: 'azioni' },
      h('button', { type: 'button', 'data-azione': 'annulla', onclick: () => modulo.remove() }, 'Annulla'),
      h('button', { type: 'submit', class: 'primario', 'data-azione': 'salva' }, 'Salva')));
  }
  async function salva() {
    const c = leggiCampi(), importo = parseImporto(c.importo);
    const errore = t => { msg.textContent = t; msg.hidden = false; };
    if (importo == null) return errore('Importo non valido: scrivi per esempio 12,50');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(c.data || '')) return errore('Data non valida');
    let riga;
    if (sezione === 'personali') riga = { data: c.data, importo, tipo: c.tipo, categoria: c.categoria, banca: c.banca, nota: c.nota || null,
      casa: c.tipo === 'uscita' && !!c.casa, voce_casa: c.tipo === 'uscita' && c.casa ? c.voce_casa : null, straordinario: false };
    else if (sezione === 'altre') riga = { data: c.data, importo, categoria: c.categoria, nota: c.nota || null };
    else riga = { data: c.data, importo, voce: c.voce, tipo_spesa: c.tipo_spesa, nota: c.nota || null, contratto_id: c.contratto_id || null };
    Object.assign(riga, opz.extra || {});
    try {
      if (opz.id) await st.api.aggiorna(tab, opz.id, riga); else await st.api.inserisci(tab, riga);
    } catch (e) {
      if (e && e.codice === 'conflitto') { modulo.remove(); await aggiorna(st); mostraErrore(st, e); return; }
      return errore(messaggioErrore(e) + (e && e.codice === 'offline' ? ' La spesa resta qui: riprova quando torni online.' : ''));
    }
    if (!opz.preset) scriviLS(chiaveBozza, null);
    if (riga.categoria) { const k = 'ultime:' + (sezione === 'personali' ? 'personali' : 'altre') + ':' + (riga.tipo || 'uscita');
      scriviLS(k, [riga.categoria].concat((leggiLS(k) || []).filter(x => x !== riga.categoria)).slice(0, 3)); }
    if (riga.banca) scriviLS('ultime:banca', riga.banca);
    modulo.remove();
    await aggiorna(st);
  }
  disegnaCampi();
  contenitore.append(modulo);
  const imp = modulo.querySelector('[data-campo="importo"]'); if (imp && imp.focus) imp.focus();
  return modulo;
}
const pulsantePiu = (c, sezione, st) => c.append(h('button', { class: 'piu', 'data-azione': 'nuova', 'aria-label': 'Nuova spesa', onclick: () => moduloSpesa(c, sezione, st) }, '+'));

// ---------- ricorrenti da confermare (sezione: casa | personali)
const ricorrentiDi = (st, sezione) => (st.dati.ricorrenti || []).filter(r => r.dove === sezione);
const movimentiDi = (st, sezione) => sezione === 'casa' ? (st.dati.spese_casa || []) : (st.dati.movimenti_personali || []);
function previstoPer(r, storico, data) {
  return r.certezza === 'stimata' ? stimaImporto(r, storico).importo : importoAl(r, data);
}
function rigaConferma(st, sezione, r, data, importo) {
  const base = { data, importo, nota: r.nome, ricorrente_id: r.id, ricorrenza_data: data };
  if (sezione === 'casa') return Object.assign(base, { voce: r.voce || 'Altro', tipo_spesa: 'ricorrente', contratto_id: r.contratto_id || null });
  return Object.assign(base, { tipo: 'uscita', categoria: r.categoria || 'Varie', banca: leggiLS('ultime:banca') || 'ISP',
    casa: !!r.casa, voce_casa: r.casa ? (r.voce || 'Altro') : null, straordinario: false });
}
function boxDaConfermare(c, st, sezione) {
  const ric = ricorrentiDi(st, sezione), mov = movimentiDi(st, sezione);
  const occ = daConfermare(ric, mov, st.oggi);
  if (!occ.length) return;
  const box = h('section', { class: 'scheda-box da-confermare' }, h('h3', null, 'Da confermare'));
  const ul = h('ul', { class: 'elenco' });
  occ.forEach(o => {
    const r = ric.find(x => x.id === o.ricorrente_id), previsto = previstoPer(r, mov, o.data);
    const conferma = async () => {
      if (previsto == null) return moduloPerRicorrente();
      try { await st.api.inserisci(TABELLA[sezione], rigaConferma(st, sezione, r, o.data, previsto)); await aggiorna(st); }
      catch (e) { if (e && e.codice === 'conflitto') { await aggiorna(st); } mostraErrore(st, e); }
    };
    const moduloPerRicorrente = () => {
      const riga = rigaConferma(st, sezione, r, o.data, previsto);
      moduloSpesa(c, sezione, st, { titolo: 'Conferma ' + r.nome, extra: { ricorrente_id: r.id, ricorrenza_data: o.data, ...(sezione === 'casa' ? { tipo_spesa: 'ricorrente' } : {}) },
        preset: Object.assign({}, riga, { importo: numeroInCampo(previsto), casa: riga.casa, tipo: 'uscita' }) });
    };
    ul.append(h('li', null,
      h('span', null, h('strong', null, r.nome), ' ', h('span', { class: 'tenue' }, formatData(o.data))),
      h('span', { class: 'importo' }, previsto == null ? 'da definire' : formatEuro(previsto), r.certezza === 'stimata' ? ' ' : null,
        r.certezza === 'stimata' ? h('span', { class: 'badge stimata' }, 'stimata') : null),
      h('span', null,
        h('button', { class: 'piccolo', 'data-azione': 'modifica', onclick: moduloPerRicorrente }, 'Modifica'), ' ',
        h('button', { class: 'piccolo primario', 'data-azione': 'conferma', onclick: conferma }, 'Conferma'))));
  });
  box.append(ul); c.append(box);
}

// ---------- elenco movimenti (con badge per le ricorrenti fuori soglia)
function badgeSoglia(st, riga, storico) {
  if (!riga.ricorrente_id) return null;
  const r = (st.dati.ricorrenti || []).find(x => x.id === riga.ricorrente_id); if (!r) return null;
  const previsto = previstoPer(r, storico.filter(m => m.id !== riga.id), riga.ricorrenza_data || riga.data);
  if (previsto == null || !fuoriSoglia(previsto, riga.importo)) return null;
  return h('span', { class: 'badge allarme', title: 'Previsto ' + formatEuro(previsto) }, '+' + Math.round((riga.importo / previsto - 1) * 100) + '% rispetto al previsto');
}
// opz.sezione: se c'è, le righe modificabili (opz.modificabile(m) → true) hanno Modifica ed Elimina
function elencoMovimenti(c, st, righe, opz) {
  opz = opz || {};
  const tutte = righe.slice().sort((a, b) => a.data < b.data ? 1 : a.data > b.data ? -1 : 0);
  let quante = opz.max || 50;
  const ul = h('ul', { class: 'elenco movimenti' }), altro = h('button', { class: 'piccolo', 'data-azione': 'altri' }, 'Mostra altri');
  const modificabile = m => opz.sezione && (!opz.modificabile || opz.modificabile(m));
  const apri = m => moduloSpesa(c, opz.sezione, st, { id: m.id, titolo: 'Modifica', extra: m.ricorrente_id ? { ricorrente_id: m.ricorrente_id, ricorrenza_data: m.ricorrenza_data } : {},
    preset: Object.assign({}, m, { importo: numeroInCampo(m.importo) }) });
  const elimina = async m => {
    if (!window.confirm('Eliminare ' + formatEuro(m.importo) + ' del ' + formatData(m.data) + '?')) return;
    try { await st.api.elimina(TABELLA[opz.sezione], m.id); await aggiorna(st); } catch (e) { mostraErrore(st, e); }
  };
  function riempi() {
    ul.replaceChildren();
    if (!tutte.length) ul.append(h('li', { class: 'tenue' }, 'Nessun movimento.'));
    tutte.slice(0, quante).forEach(m => ul.append(h('li', { 'data-id': m.id },
      h('span', null, h('strong', null, m.categoria || m.voce || ''), ' ',
        h('span', { class: 'tenue' }, formatData(m.data) + (m.nota ? ' · ' + m.nota : '') + (opz.chi && m.inserita_da ? ' · ' + nomeRuolo(m.inserita_da, st) : ''))),
      h('span', null, badgeSoglia(st, m, righe), ' ', h('span', { class: 'importo' }, (m.tipo === 'entrata' ? '+' : '') + formatEuro(m.importo)),
        modificabile(m) ? [' ', h('button', { class: 'piccolo', 'data-azione': 'modifica-mov', onclick: () => apri(m) }, 'Modifica'),
          ' ', h('button', { class: 'piccolo', 'data-azione': 'elimina-mov', onclick: () => elimina(m) }, 'Elimina')] : null))));
    altro.hidden = tutte.length <= quante;
  }
  altro.addEventListener('click', () => { quante += 100; riempi(); });
  riempi();
  c.append(h('h3', null, opz.titolo || 'Movimenti'), ul, altro);
}
const nomeRuolo = (r, st) => (st && st.nomi && st.nomi[r]) || (r === 'titolare' ? 'Titolare' : r === 'partner' ? 'Partner' : r || '');

// ---------- filtri (dal/al non si ricordano: ogni apertura parte dal mese corrente)
const primoDelMese = d => d.slice(0, 8) + '01';
function statoFiltri(st, chiave, base) {
  return Object.assign({ dal: primoDelMese(st.oggi), al: st.oggi, categoria: '', banca: '', testo: '', casa: '', straordinari: false }, base || {}, leggiLS('filtro:' + chiave) || {});
}
function barraFiltri(st, chiave, f, campi, ridisegna) {
  const salva = () => { const { dal, al, ...resto } = f; scriviLS('filtro:' + chiave, resto); };
  const cambia = (k, v) => { f[k] = v; salva(); ridisegna(); };
  const ctrl = (k, el) => { el.setAttribute('data-filtro', k); const ev = () => cambia(k, el.type === 'checkbox' ? el.checked : el.value);
    el.addEventListener('change', ev); if (k === 'testo') el.addEventListener('input', ev); return el; };
  const periodo = (nome, dal) => h('button', { type: 'button', class: 'piccolo', 'data-periodo': nome, onclick: () => { f.dal = dal; f.al = st.oggi; ridisegna(true); } }, nome);
  const anno = st.oggi.slice(0, 4);
  const box = h('section', { class: 'scheda-box' },
    h('div', { class: 'interruttore' }, periodo('Mese', primoDelMese(st.oggi)), periodo('Anno', anno + '-01-01'),
      periodo('12 mesi', spostaMese(meseDi(st.oggi), -11) + '-01'), periodo('Tutto', '2000-01-01')),
    h('div', { class: 'filtri' },
      h('div', null, h('label', null, 'Dal'), ctrl('dal', h('input', { type: 'date', value: f.dal }))),
      h('div', null, h('label', null, 'Al'), ctrl('al', h('input', { type: 'date', value: f.al }))),
      campi.categorie ? h('div', null, h('label', null, 'Categoria'), ctrl('categoria', h('select', null, h('option', { value: '' }, 'Tutte'), opzioni(campi.categorie, f.categoria)))) : null,
      campi.banche ? h('div', null, h('label', null, 'Banca'), ctrl('banca', h('select', null, h('option', { value: '' }, 'Tutte'), opzioni(LISTE.banche, f.banca)))) : null,
      h('div', null, h('label', null, 'Cerca nelle note'), ctrl('testo', h('input', { value: f.testo, autocomplete: 'off' }))),
      campi.casa ? h('div', null, h('label', null, 'Spese di casa'), ctrl('casa', h('select', null,
        h('option', { value: '', selected: f.casa === '' }, 'Tutte'), h('option', { value: 'si', selected: f.casa === 'si' }, 'Solo casa'), h('option', { value: 'no', selected: f.casa === 'no' }, 'Escludi casa')))) : null,
      h('label', { class: 'riga' }, ctrl('straordinari', h('input', { type: 'checkbox', checked: f.straordinari })), 'Includi straordinari')));
  return box;
}
const filtroCalc = (f, conDate) => ({ dal: conDate ? f.dal : null, al: conDate ? f.al : null, categorie: f.categoria ? [f.categoria] : [], banche: f.banca ? [f.banca] : [],
  testo: f.testo, casa: f.casa === 'si' ? true : f.casa === 'no' ? false : null, straordinari: f.straordinari });
const totale = (mov, tipo) => euro(mov.filter(m => (m.tipo || 'uscita') === tipo).reduce((a, m) => a + cent(m.importo), 0));
const boxRiquadro = (nome, etichetta, valore, nota) => h('div', { class: 'riquadro', 'data-riquadro': nome },
  h('div', { class: 'etichetta' }, etichetta), h('div', { class: 'valore' }, valore), nota ? h('div', { class: 'tenue' }, nota) : null);
const graficoBox = (titolo, svg) => h('section', { class: 'scheda-box' }, h('h3', null, titolo), h('div', { class: 'grafico' }, svg));
const percentuale = x => x == null ? '—' : (x * 100).toLocaleString('it-IT', { maximumFractionDigits: 1 }) + '%';

function risultatiPersonali(ris, st, tutti, f) {
  const mov = filtra(tutti, filtroCalc(f, true)), senzaDate = filtra(tutti, filtroCalc(f, false));
  const speso = totale(mov, 'uscita'), entrato = totale(mov, 'entrata'), risparmio = euro(cent(entrato) - cent(speso));
  const fine = meseDi(f.al), media = riepilogoMese(senzaDate, fine).mediaSpeso12;
  ris.append(h('div', { class: 'riquadri' },
    boxRiquadro('speso', 'Speso', formatEuro(speso), media != null ? 'media 12 mesi: ' + formatEuro(media) : null),
    boxRiquadro('entrato', 'Entrato', formatEuro(entrato)),
    boxRiquadro('risparmio', 'Risparmio', formatEuro(risparmio)),
    boxRiquadro('tasso', 'Tasso di risparmio', percentuale(entrato ? risparmio / entrato : null))));
  ris.append(graficoBox('Spese per categoria', barreOrizzontali(perCategoria(mov).map(x => ({ etichetta: x.categoria, valore: x.totale })))));
  const primo = senzaDate.reduce((a, m) => m.data < a ? m.data : a, f.al), inizio = [meseDi(primo), spostaMese(fine, -35)].sort()[1];
  ris.append(graficoBox('Entrate e uscite per mese', senzaDate.length ? linee(serieMensile(senzaDate, inizio, fine).map(x => ({ mese: x.mese, serie: { Uscite: x.uscite, Entrate: x.entrate } }))) : barreOrizzontali([])));
  ris.append(graficoBox('Categorie per mese (ultimi 12)', mappaCalore(calore(senzaDate, spostaMese(fine, -11), fine))));
  elencoMovimenti(ris, st, mov, { sezione: 'personali', max: 100 });
}

function elencoScadenze(lista) {
  const ul = h('ul', { class: 'elenco scadenze' });
  if (!lista.length) ul.append(h('li', { class: 'tenue' }, 'Nessuna scadenza nel periodo.'));
  lista.forEach(o => ul.append(h('li', { 'data-tipo': o.tipo },
    h('span', null, h('strong', null, o.nome), ' ', h('span', { class: 'tenue' }, formatData(o.data))),
    h('span', null, h('span', { class: 'importo' }, o.importo == null ? (o.tipo === 'contratto' ? '' : 'da definire') : formatEuro(o.importo)), ' ',
      h('span', { class: 'badge ' + (o.certezza === 'certa' ? 'certa' : o.certezza === 'stimata' ? 'stimata' : '') },
        o.certezza === 'certa' ? 'certa' : o.certezza === 'stimata' ? 'stimata' + (o.min != null && o.min !== o.max ? ' ' + formatEuro(o.min) + '–' + formatEuro(o.max) : '') :
          o.certezza === 'da_definire' ? 'da definire' : 'promemoria')))));
  return ul;
}

// ---------- viste
const VISTE = {
  personali(c, st) {
    c.append(h('h2', null, 'Personali'));
    boxDaConfermare(c, st, 'personali');
    const tutti = st.dati.movimenti_personali, f = st.filtriPersonali = st.filtriPersonali || statoFiltri(st, 'personali');
    const ris = h('div');
    const ridisegna = rifai => { if (rifai) return disegna(st); ris.replaceChildren(); risultatiPersonali(ris, st, tutti, f); };
    const cats = [...new Set(LISTE.uscita.concat(LISTE.entrata, tutti.map(m => m.categoria)))];
    c.append(barraFiltri(st, 'personali', f, { categorie: cats, banche: true, casa: true }, ridisegna), ris);
    ridisegna();
    pulsantePiu(c, 'personali', st);
  },
  altre(c, st) {
    c.append(h('h2', null, 'Altre spese'));
    const tutti = st.dati.altre_spese, f = st.filtriAltre = st.filtriAltre || statoFiltri(st, 'altre');
    const ris = h('div');
    const ridisegna = rifai => {
      if (rifai) return disegna(st);
      ris.replaceChildren();
      const mov = filtra(tutti, filtroCalc(f, true)), per = {};
      mov.forEach(m => { per[m.inserita_da] = (per[m.inserita_da] || 0) + cent(m.importo); });
      ris.append(h('div', { class: 'riquadri' }, boxRiquadro('totale', 'Totale nel periodo', formatEuro(totale(mov, 'uscita')), mov.length + ' spese')),
        graficoBox('Per categoria', barreOrizzontali(perCategoria(mov.map(m => Object.assign({ tipo: 'uscita' }, m))).map(x => ({ etichetta: x.categoria, valore: x.totale })))),
        graficoBox('Per persona', barreOrizzontali(Object.keys(per).sort().map(k => ({ etichetta: nomeRuolo(k, st), valore: euro(per[k]) })))));
      elencoMovimenti(ris, st, mov, { sezione: 'altre', chi: true });
    };
    c.append(barraFiltri(st, 'altre', f, { categorie: LISTE.uscita }, ridisegna), ris);
    ridisegna();
    pulsantePiu(c, 'altre', st);
  },
  casa(c, st) {
    c.append(h('h2', null, 'Casa'));
    boxDaConfermare(c, st, 'casa');
    const righe = filtra(st.dati.casa_tutte.map(m => Object.assign({ tipo: 'uscita', categoria: m.voce }, m)), {});
    const mese = meseDi(st.oggi), anno = st.oggi.slice(0, 4);
    const delMese = righe.filter(m => meseDi(m.data) === mese), dellAnno = righe.filter(m => m.data.slice(0, 4) === anno);
    const ric = (st.dati.ricorrenti || []).filter(r => (r.dove === 'casa' || r.casa) && (!r.fine || r.fine >= st.oggi));
    const fisso = euro(ric.filter(r => r.certezza === 'certa' && r.frequenza === 'mensile').reduce((a, r) => a + cent(importoAl(r, st.oggi) || 0), 0));
    c.append(h('div', { class: 'riquadri' },
      boxRiquadro('mese', 'Questo mese', formatEuro(totale(delMese, 'uscita')), delMese.length + ' spese'),
      boxRiquadro('anno', 'Dall\'inizio dell\'anno', formatEuro(totale(dellAnno, 'uscita'))),
      boxRiquadro('fisso', 'Costo fisso mensile', formatEuro(fisso), 'ricorrenti certe mensili'),
      boxRiquadro('mutuo', 'Mutuo', formatEuro(MUTUO.rata), 'di cui ' + formatEuro(MUTUO.incasso) + ' di incasso · residuo stimato ' + formatEuro(residuoMutuo(st.oggi)) +
        ' · ' + mesiAlVariabile(st.oggi) + ' mesi al tasso variabile')));
    const mesi = mesiTra(spostaMese(mese, -11), mese);
    c.append(graficoBox('Ricorrenti ed extra, ultimi 12 mesi', barreImpilate(mesi.map(k => {
      const g = righe.filter(m => meseDi(m.data) === k);
      return { etichetta: meseBreve(k), parti: { Ricorrenti: totale(g.filter(m => m.tipo_spesa === 'ricorrente'), 'uscita'), Extra: totale(g.filter(m => m.tipo_spesa !== 'ricorrente'), 'uscita') } };
    }), ['Ricorrenti', 'Extra'])),
      graficoBox('Per voce, ' + anno, barreOrizzontali(perCategoria(dellAnno).map(x => ({ etichetta: x.categoria, valore: x.totale })))));
    const prossime = scadenzario(ric, st.dati.contratti || [], st.dati.casa_tutte, st.oggi, 60);
    c.append(h('section', { class: 'scheda-box' }, h('h3', null, 'Prossime scadenze (60 giorni)'), elencoScadenze(prossime)));
    elencoMovimenti(c, st, righe, { sezione: 'casa', modificabile: m => m.origine !== 'titolare', titolo: 'Spese di casa' });
    pulsantePiu(c, 'casa', st);
  },
  scadenzario(c, st) {
    c.append(h('h2', null, 'Scadenzario'));
    const g = st.giorniScad || 30, ric = st.dati.ricorrenti || [];
    // conferme: casa_tutte (casa + personali di casa) e, per il titolare, tutte le personali
    const mov = (st.dati.casa_tutte || []).concat(st.dati.movimenti_personali || []);
    c.append(h('div', { class: 'interruttore' }, [[30, '30 giorni'], [90, '90 giorni'], [365, '12 mesi']].map(([n, t]) =>
      h('button', { type: 'button', 'data-giorni': n, class: n === g ? 'attiva' : null, onclick: () => { st.giorniScad = n; disegna(st); } }, t))));
    if (g === 365) {
      const p = previsione12Mesi(ric, mov, st.oggi), somma = k => euro(p.reduce((a, x) => a + cent(x[k]), 0));
      const dd = p.reduce((a, x) => a + x.daDefinire, 0);
      c.append(h('div', { class: 'riquadri' },
        boxRiquadro('certo', 'Certo, prossimi 12 mesi', formatEuro(somma('certo'))),
        boxRiquadro('stimato', 'Stimato, prossimi 12 mesi', formatEuro(somma('stimato')), 'bollette e voci variabili'),
        boxRiquadro('dadefinire', 'Da definire', String(dd), dd === 1 ? 'scadenza senza importo' : 'scadenze senza importo')),
        graficoBox('Uscite previste per mese', barreImpilate(p.map(x => ({ etichetta: meseBreve(x.mese), parti: { Certo: x.certo, Stimato: x.stimato } })), ['Certo', 'Stimato'])));
    }
    c.append(h('section', { class: 'scheda-box' }, elencoScadenze(scadenzario(ric, st.dati.contratti || [], mov, st.oggi, g))));
  },
  contratti(c, st) {
    c.append(h('h2', null, 'Contratti'));
    const lista = (st.dati.contratti || []).slice().sort((a, b) => (a.scadenza || '9999') < (b.scadenza || '9999') ? -1 : 1);
    if (!lista.length) c.append(h('p', { class: 'tenue' }, 'Nessun contratto.'));
    const tra60 = addGiorni(st.oggi, 60);
    lista.forEach(k => {
      const inScadenza = k.scadenza && k.scadenza >= st.oggi && k.scadenza <= tra60;
      const riga = (et, v) => v ? h('div', null, h('span', { class: 'tenue' }, et + ': '), v) : null;
      c.append(h('section', { class: 'scheda-box', 'data-contratto': k.id },
        h('h3', null, (k.fornitore || k.tipo) + ' ', h('span', { class: 'badge' }, k.tipo), inScadenza ? [' ', h('span', { class: 'badge allarme' }, 'in scadenza')] : null),
        riga('Oggetto', k.oggetto), riga('Intestatari', k.intestatari),
        riga('Decorrenza', k.decorrenza && formatData(k.decorrenza)), riga('Scadenza', k.scadenza && formatData(k.scadenza)),
        riga('Preavviso disdetta', k.preavviso_giorni ? k.preavviso_giorni + ' giorni' : null),
        riga('Importo', k.importo ? formatEuro(k.importo) + (k.periodicita ? ' · ' + k.periodicita : '') : null), riga('Note', k.note),
        h('div', { class: 'azioni' },
          /^https:\/\//i.test(k.link_drive || '') ? h('a', { href: k.link_drive, target: '_blank', rel: 'noopener noreferrer', class: 'piccolo' }, 'Apri su Drive') : null, ' ',
          h('button', { class: 'piccolo', 'data-azione': 'modifica-contratto', onclick: () => moduloContratto(c, st, k) }, 'Modifica'))));
    });
    c.append(h('button', { class: 'piu', 'data-azione': 'nuovo-contratto', 'aria-label': 'Nuovo contratto', onclick: () => moduloContratto(c, st, null) }, '+'));
  }
};

function moduloContratto(c, st, k) {
  k = k || {};
  const vecchio = c.querySelector('.modulo'); if (vecchio) vecchio.remove();
  const msg = h('p', { class: 'avviso errore', role: 'alert', hidden: true });
  const campo = (nome, et, attr) => h('div', null, h('label', null, et), h('input', Object.assign({ 'data-campo': nome, value: k[nome] == null ? '' : (nome === 'importo' ? numeroInCampo(k[nome]) : k[nome]), autocomplete: 'off' }, attr || {})));
  const modulo = h('form', { class: 'modulo', onsubmit: async e => {
    e.preventDefault();
    const v = n => modulo.querySelector('[data-campo="' + n + '"]').value.trim();
    const errore = t => { msg.textContent = t; msg.hidden = false; };
    if (!v('tipo')) return errore('Il tipo è obbligatorio');
    const imp = v('importo') ? parseImporto(v('importo')) : null;
    if (v('importo') && imp == null) return errore('Importo non valido');
    const pre = v('preavviso_giorni') ? parseInt(v('preavviso_giorni'), 10) : null;
    if (v('preavviso_giorni') && !(pre >= 0)) return errore('Preavviso non valido');
    if (v('link_drive') && !/^https:\/\//i.test(v('link_drive'))) return errore('Il link deve iniziare con https://');
    const riga = { tipo: v('tipo'), fornitore: v('fornitore') || null, oggetto: v('oggetto') || null, intestatari: v('intestatari') || null,
      decorrenza: v('decorrenza') || null, scadenza: v('scadenza') || null, preavviso_giorni: pre, importo: imp, periodicita: v('periodicita') || null,
      link_drive: v('link_drive') || null, note: v('note') || null };
    try { if (k.id) await st.api.aggiorna('contratti', k.id, riga); else await st.api.inserisci('contratti', riga); }
    catch (err) { return errore(messaggioErrore(err)); }
    modulo.remove(); await aggiorna(st);
  } },
    h('h3', null, k.id ? 'Modifica contratto' : 'Nuovo contratto'),
    campo('tipo', 'Tipo (es. Polizza, Utenza, Mutuo)'), campo('fornitore', 'Fornitore'), campo('oggetto', 'Oggetto'), campo('intestatari', 'Intestatari'),
    campo('decorrenza', 'Decorrenza', { type: 'date' }), campo('scadenza', 'Scadenza', { type: 'date' }),
    campo('preavviso_giorni', 'Preavviso disdetta (giorni)', { inputmode: 'numeric' }), campo('importo', 'Importo (€)', { inputmode: 'decimal' }),
    campo('periodicita', 'Periodicità (es. mensile, annuale)'), campo('link_drive', 'Link al PDF su Drive (https://…)', { inputmode: 'url' }), campo('note', 'Note'),
    msg, h('div', { class: 'azioni' }, h('button', { type: 'button', onclick: () => modulo.remove() }, 'Annulla'), h('button', { type: 'submit', class: 'primario', 'data-azione': 'salva' }, 'Salva')));
  c.append(modulo);
  return modulo;
}
