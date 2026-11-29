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
  casa: ['Mutuo', 'Condominio', 'Luce', 'Internet', 'Polizza casa', 'TARI', 'Pulizie', 'Arredamento', 'Elettrodomestici', 'Manutenzione', 'Lavori', 'Notaio e imposte', 'Altro'],
  banche: ['ISP', 'BBVA', 'Revolut', 'Paypal', 'Contanti', 'Altro']
};
function lista(st, sezione, tipo) {
  const db = (st.dati.categorie || []).filter(c => c.sezione === sezione && c.tipo === tipo).sort((a, b) => a.ordine - b.ordine).map(c => c.nome);
  if (db.length) return db;
  if (sezione === 'casa') return LISTE.casa;
  return sezione === 'personali' && tipo === 'uscita' ? LISTE.uscita.slice(0, -1).concat('Investimenti', 'Varie') : LISTE[tipo];
}
const TABELLA = { personali: 'movimenti_personali', altre: 'altre_spese', casa: 'spese_casa' };
const numeroInCampo = n => n == null ? '' : String(n).replace('.', ',');
const opzioni = (valori, scelto) => valori.map(v => h('option', { value: v, selected: v === scelto }, v));
const conRecenti = (valori, recenti) => (recenti || []).filter(v => valori.includes(v)).concat(valori.filter(v => !(recenti || []).includes(v)));
// in Altre spese le categorie principali stanno sempre in cima, poi le altre nel loro ordine (niente riordino per le ultime usate)
const PRINCIPALI_ALTRE = ['Spesa', 'Auto', 'Casa'];
const principaliPrima = valori => PRINCIPALI_ALTRE.filter(v => valori.includes(v)).concat(valori.filter(v => !PRINCIPALI_ALTRE.includes(v)));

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
      const cat = sez === 'altre' ? principaliPrima(lista(st, sez, tipo)) : conRecenti(lista(st, sez, tipo), leggiLS('ultime:' + sez + ':' + tipo));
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
// nota chiara per la spesa confermata: "Rata condominio novembre 2026", "Prima rata condominio", "Bolletta luce novembre 2026", "<nome della polizza> 2027"
const PREFISSI_NOTA = { Mutuo: 'Rata mutuo', Condominio: 'Rata condominio', Luce: 'Bolletta luce', Internet: 'Internet', TARI: 'TARI', Pulizie: 'Pulizie' };
function notaConferma(r, data) {
  if (r.frequenza === 'annuale') return r.nome + ' ' + data.slice(0, 4);
  const pref = PREFISSI_NOTA[r.voce] || r.nome;
  if (r.frequenza === 'date' && (r.date_previste || [])[0] && r.date_previste[0].data === data && /^Rata /.test(pref)) return 'Prima r' + pref.slice(1);
  return pref + ' ' + nomeMese(meseDi(data));
}
function rigaConferma(st, sezione, r, data, importo) {
  const base = { data, importo, nota: notaConferma(r, data), ricorrente_id: r.id, ricorrenza_data: data };
  if (sezione === 'casa') return Object.assign(base, { voce: r.voce || 'Altro', tipo_spesa: 'ricorrente', contratto_id: r.contratto_id || null });
  return Object.assign(base, { tipo: 'uscita', categoria: r.categoria || 'Varie', banca: leggiLS('ultime:banca') || 'ISP',
    casa: !!r.casa, voce_casa: r.casa ? (r.voce || 'Altro') : null, straordinario: false });
}
function boxDaConfermare(c, st, sezione) {
  const ric = ricorrentiDi(st, sezione), mov = movimentiDi(st, sezione);
  const occ = daConfermare(ric, mov, st.oggi);
  if (!occ.length) return;
  const box = h('section', { class: 'scheda-box da-confermare' }, h('h3', null, 'Pagamenti da confermare'),
    h('p', { class: 'tenue' }, 'Secondo il calendario queste spese sono già scadute. Se sono state pagate tocca Conferma; se l\'importo era diverso tocca Modifica.'));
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
      h('span', null, h('strong', null, r.nome), ' ', h('span', { class: 'tenue' }, 'scaduta il ' + formatData(o.data))),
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
// icona per categoria o voce (come nelle app delle banche): un'emoji dentro un cerchio
const ICONE = { Spesa: '🛒', Ristorante: '🍽️', Lavoro: '💼', Svago: '🎟️', Sport: '🏃', Abbigliamento: '👕', 'Cura personale': '💈', Salute: '💊', Regalo: '🎁',
  Vacanza: '✈️', Auto: '🚗', Trasporto: '🚆', 'Abbonamenti e telefono': '📱', Tasse: '🧾', 'Versamento casa': '🏦', Casa: '🏠', Varie: '📦',
  Stipendio: '💶', Rimborso: '↩️', Interessi: '📈', Disinvestimenti: '📤', Investimenti: '📥', Altro: '•',
  Mutuo: '🏦', Condominio: '🏢', Luce: '💡', Internet: '📶', 'Polizza casa': '🛡️', TARI: '🗑️', Arredamento: '🛋️', Elettrodomestici: '🔌',
  Manutenzione: '🔧', Pulizie: '🧹', Lavori: '🧱', 'Notaio e imposte': '📜' };
const icona = nome => h('span', { class: 'icona', 'aria-hidden': 'true' }, ICONE[nome] || (nome || '?').slice(0, 1).toUpperCase());
const NOMI_MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
const nomeMese = k => NOMI_MESI[+k.slice(5, 7) - 1] + ' ' + k.slice(0, 4);
// opz.sezione: se c'è, le righe modificabili (opz.modificabile(m) → true) hanno Modifica ed Elimina
// righe raggruppate per mese (intestazione con il totale delle uscite del mese), le più recenti in alto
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
  const totMese = {};
  tutte.forEach(m => { const k = meseDi(m.data); totMese[k] = (totMese[k] || 0) + ((m.tipo || 'uscita') === 'uscita' && !diPatrimonio(m) ? cent(m.importo) : 0); });
  function riempi() {
    ul.replaceChildren();
    if (!tutte.length) ul.append(h('li', { class: 'tenue vuoto' }, 'Nessun movimento.'));
    let mese = null;
    tutte.slice(0, quante).forEach(m => {
      if (meseDi(m.data) !== mese) {
        mese = meseDi(m.data);
        ul.append(h('li', { class: 'intestazione-mese' }, h('span', null, nomeMese(mese)), h('span', null, formatEuro(euro(totMese[mese])))));
      }
      const nome = m.categoria || m.voce || '', titolo = m.nota || nome;
      const li = h('li', { 'data-id': m.id, class: [m.tipo === 'entrata' ? 'entrata' : '', modificabile(m) ? 'apribile' : ''].join(' ').trim() || null },
        icona(nome),
        h('span', { class: 'testo' }, h('strong', null, titolo),
          h('span', { class: 'tenue' }, (m.nota ? nome + ' · ' : '') + formatData(m.data) + (opz.chi && m.inserita_da ? ' · ' + nomeRuolo(m.inserita_da, st) : ''))),
        h('span', { class: 'destra' }, badgeSoglia(st, m, righe), h('span', { class: 'importo' }, (m.tipo === 'entrata' ? '+' : '') + formatEuro(m.importo)),
          modificabile(m) ? h('span', { class: 'azioni-riga' }, h('button', { class: 'piccolo', 'data-azione': 'modifica-mov', onclick: () => apri(m) }, 'Modifica'),
            h('button', { class: 'piccolo', 'data-azione': 'elimina-mov', onclick: () => elimina(m) }, 'Elimina')) : null));
      // un tocco sulla riga mostra Modifica ed Elimina (nascosti per non affollare l'elenco)
      if (modificabile(m)) li.addEventListener('click', e => { if (!e.target.closest('button')) li.classList.toggle('aperta'); });
      ul.append(li);
    });
    altro.hidden = tutte.length <= quante;
  }
  altro.addEventListener('click', () => { quante += 100; riempi(); });
  riempi();
  const parti = [h('h3', null, opz.titolo || 'Movimenti'), ul, altro];
  c.append(opz.dentro ? h('div', { class: 'blocco-movimenti' }, parti) : h('section', { class: 'scheda-box blocco-movimenti' }, parti));   // dentro: già in un riquadro
}
const nomeRuolo = (r, st) => (st && st.nomi && st.nomi[r]) || (r === 'titolare' ? 'Titolare' : r === 'partner' ? 'Partner' : r || '');

// ---------- filtri (dal/al non si ricordano: ogni apertura parte dal mese corrente)
const primoDelMese = d => d.slice(0, 8) + '01';
function statoFiltri(st, chiave, base) {
  const f = Object.assign({ dal: primoDelMese(st.oggi), al: st.oggi, categorie: [], banca: '', testo: '', casa: '', straordinari: false }, base || {}, leggiLS('filtro:' + chiave) || {});
  if (!Array.isArray(f.categorie)) f.categorie = [];
  if (f.categoria) { if (!f.categorie.length) f.categorie = [f.categoria]; } delete f.categoria;   // filtri salvati prima della scelta multipla
  return f;
}
// scelta di più categorie: nessuna spuntata = tutte. cambia(elenco) a ogni spunta
function sceltaCategorie(lista, scelte, cambia, etichetta) {
  const sel = new Set((scelte || []).filter(c => lista.includes(c)));
  const riassunto = h('span', { class: 'riassunto' });
  const scrivi = () => { riassunto.textContent = !sel.size ? 'tutte' : sel.size === 1 ? [...sel][0] : sel.size + ' scelte'; };
  const caselle = lista.map(c => h('label', { class: 'riga' }, h('input', { type: 'checkbox', 'data-categoria': c, checked: sel.has(c),
    onchange: e => { if (e.target.checked) sel.add(c); else sel.delete(c); scrivi(); cambia([...sel]); } }), c));
  const tutte = h('button', { type: 'button', class: 'piccolo', 'data-azione': 'categorie-tutte',
    onclick: () => { sel.clear(); caselle.forEach(l => { l.querySelector('input').checked = false; }); scrivi(); cambia([]); } }, 'Mostra tutte');
  scrivi();
  return h('details', { class: 'scelta-categorie', 'data-filtro': 'categorie' },
    h('summary', null, (etichetta || 'Categorie') + ': ', riassunto), h('div', { class: 'caselle' }, caselle), tutte);
}
function barraFiltri(st, chiave, f, campi, ridisegna) {
  const salva = () => { const { dal, al, ...resto } = f; scriviLS('filtro:' + chiave, resto); };
  const cambia = (k, v) => { f[k] = v; salva(); ridisegna(); };
  const ctrl = (k, el) => { el.setAttribute('data-filtro', k); const ev = () => cambia(k, el.type === 'checkbox' ? el.checked : el.value);
    el.addEventListener('change', ev); if (k === 'testo') el.addEventListener('input', ev); return el; };
  const anno = st.oggi.slice(0, 4);
  const periodi = [['Mese', primoDelMese(st.oggi)], ['Anno', anno + '-01-01'], ['12 mesi', spostaMese(meseDi(st.oggi), -11) + '-01'], ['Tutto', '2000-01-01']];
  const periodo = ([nome, dal]) => h('button', { type: 'button', class: 'piccolo' + (f.dal === dal && f.al === st.oggi ? ' attiva' : ''), 'data-periodo': nome,
    onclick: () => { f.dal = dal; f.al = st.oggi; ridisegna(true); } }, nome);
  const altri = [f.banca, f.testo, f.casa, f.straordinari].filter(Boolean).length;
  return h('section', { class: 'scheda-box barra-filtri' },
    h('div', { class: 'interruttore pillole' }, periodi.map(periodo)),
    h('div', { class: 'tenue intervallo' }, f.dal <= '2000-01-01' ? 'Tutti i movimenti fino al ' + formatData(f.al) : 'Dal ' + formatData(f.dal) + ' al ' + formatData(f.al)),
    campi.categorie ? sceltaCategorie(campi.categorie, f.categorie, v => cambia('categorie', v)) : null,
    h('details', { class: 'altri-filtri' }, h('summary', null, 'Altri filtri' + (altri ? ' (' + altri + ' attivi)' : '')),
      h('div', { class: 'filtri' },
        h('div', null, h('label', null, 'Dal'), ctrl('dal', h('input', { type: 'date', value: f.dal }))),
        h('div', null, h('label', null, 'Al'), ctrl('al', h('input', { type: 'date', value: f.al }))),
        campi.banche ? h('div', null, h('label', null, 'Banca'), ctrl('banca', h('select', null, h('option', { value: '' }, 'Tutte'), opzioni(LISTE.banche, f.banca)))) : null,
        h('div', null, h('label', null, 'Cerca nelle note'), ctrl('testo', h('input', { value: f.testo, autocomplete: 'off' }))),
        campi.casa ? h('div', null, h('label', null, 'Spese di casa'), ctrl('casa', h('select', null,
          h('option', { value: '', selected: f.casa === '' }, 'Tutte'), h('option', { value: 'si', selected: f.casa === 'si' }, 'Solo casa'), h('option', { value: 'no', selected: f.casa === 'no' }, 'Escludi casa')))) : null,
        h('label', { class: 'riga' }, ctrl('straordinari', h('input', { type: 'checkbox', checked: f.straordinari })), 'Includi straordinari'))));
}
const filtroCalc = (f, conDate) => ({ dal: conDate ? f.dal : null, al: conDate ? f.al : null, categorie: f.categorie || [], banche: f.banca ? [f.banca] : [],
  testo: f.testo, casa: f.casa === 'si' ? true : f.casa === 'no' ? false : null, straordinari: f.straordinari });
const totale = (mov, tipo) => euro(mov.filter(m => (m.tipo || 'uscita') === tipo).reduce((a, m) => a + cent(m.importo), 0));
const boxRiquadro = (nome, etichetta, valore, nota, stato) => h('div', { class: 'riquadro' + (stato ? ' ' + stato : ''), 'data-riquadro': nome },
  h('div', { class: 'etichetta' }, etichetta), h('div', { class: 'valore' }, valore), nota ? h('div', { class: 'tenue' }, nota) : null);
// numero principale della pagina, grande, in testa (come il saldo nelle app delle banche)
const boxHero = (nome, etichetta, valore, nota, extra) => h('section', { class: 'hero', 'data-riquadro': nome },
  h('div', { class: 'etichetta' }, etichetta), h('div', { class: 'valore' }, valore), nota ? h('div', { class: 'nota' }, nota) : null, extra || null);
const graficoBox = (titolo, svg) => h('section', { class: 'scheda-box' }, h('h3', null, titolo), h('div', { class: 'grafico' }, svg));
// barra pagato / previsto del mese
const barraAvanzamento = (fatto, tot) => h('div', { class: 'avanzamento', role: 'img', 'aria-label': 'Pagato ' + formatEuro(fatto) + ' su ' + formatEuro(tot) },
  h('span', { style: 'width:' + Math.min(100, tot > 0 ? Math.round(fatto / tot * 100) : 0) + '%' }));
// riepilogo mese per mese (tabella che si apre: un tocco su un mese mostra le sue spese)
function riepilogoMensile(st, righe, mesi, meseCorrente, daPagare) {
  const box = h('section', { class: 'scheda-box riepilogo' }, h('h3', null, 'Riepilogo mensile'),
    h('div', { class: 'riga-riepilogo intestazione', 'aria-hidden': 'true' }, h('span', null, 'Mese'), h('span', null, 'Ricorrenti'), h('span', null, 'Extra'), h('span', null, 'Totale')));
  mesi.forEach(k => {
    const g = righe.filter(m => meseDi(m.data) === k);
    const ric = totale(g.filter(m => m.tipo_spesa === 'ricorrente'), 'uscita'), ext = totale(g.filter(m => m.tipo_spesa !== 'ricorrente'), 'uscita');
    const corpo = h('div', { class: 'dettaglio-mese' });
    const det = h('details', { 'data-mese': k },
      h('summary', { class: 'riga-riepilogo' }, h('span', null, nomeMese(k)), h('span', null, formatEuro(ric)), h('span', null, formatEuro(ext)),
        h('strong', null, formatEuro(euro(cent(ric) + cent(ext))))),
      k === meseCorrente && daPagare > 0 ? h('p', { class: 'tenue' }, 'Ancora da pagare questo mese: ' + formatEuro(daPagare)) : null, corpo);
    det.addEventListener('toggle', () => { if (det.open && !corpo.childNodes.length) elencoMovimenti(corpo, st, g, { dentro: true, titolo: g.length + (g.length === 1 ? ' spesa' : ' spese') }); });
    box.append(det);
  });
  return box;
}
// totali per categoria di righe già di un solo tipo (perCategoria di calc.js conta solo le uscite)
const totaliPerCategoria = righe => perCategoria(righe.map(m => Object.assign({}, m, { tipo: 'uscita' })));
// barre per categoria (HTML): un tocco su una categoria apre subito sotto l'elenco delle sue spese, un secondo tocco lo chiude
// opz: { tipo: 'uscita'|'entrata', colore, max (per due colonne sulla stessa scala), titolo (se c'è, la funzione restituisce un riquadro) }
function categorieApribili(st, mov, opz) {
  opz = opz || {};
  const tipo = opz.tipo || 'uscita', righe = mov.filter(m => (m.tipo || 'uscita') === tipo), dati = totaliPerCategoria(righe);
  const max = opz.max || Math.max(0, ...dati.map(x => x.totale)) || 1;
  const box = h('div', { class: 'categorie', 'data-tipo': tipo });
  if (!dati.length) box.append(h('p', { class: 'tenue' }, 'Nessuna spesa nel periodo.'));
  dati.forEach(x => {
    const sue = righe.filter(m => m.categoria === x.categoria), dett = h('div', { class: 'dettaglio-categoria' });
    const riga = h('button', { type: 'button', class: 'cat-riga', 'data-voce': x.categoria, 'aria-expanded': 'false' },
      h('span', { class: 'cat-nome' }, x.categoria),
      h('span', { class: 'cat-valore' }, formatEuro(x.totale), h('small', null, String(sue.length))),
      h('span', { class: 'cat-barra', 'aria-hidden': 'true' }, h('span', { style: 'width:' + Math.max(1, x.totale / max * 100).toFixed(1) + '%;background:' + (opz.colore || 'var(--s1)') })));
    riga.addEventListener('click', () => {
      const apri = riga.getAttribute('aria-expanded') !== 'true';
      box.querySelectorAll('.cat-riga').forEach(b => b.setAttribute('aria-expanded', 'false'));
      box.querySelectorAll('.dettaglio-categoria').forEach(d => d.replaceChildren());
      if (!apri) return;
      riga.setAttribute('aria-expanded', 'true');
      elencoMovimenti(dett, st, sue, { dentro: true, max: 20, titolo: sue.length + (tipo === 'entrata' ? (sue.length === 1 ? ' movimento' : ' movimenti') : (sue.length === 1 ? ' spesa' : ' spese')) + ' · ' + formatEuro(x.totale) });
    });
    box.append(riga, dett);
  });
  if (!opz.titolo) return box;
  return h('section', { class: 'scheda-box' }, h('h3', null, opz.titolo), dati.length ? h('p', { class: 'tenue' }, 'Tocca una categoria per vedere le spese.') : null, box);
}
const percentuale = x => x == null ? '—' : (x * 100).toLocaleString('it-IT', { maximumFractionDigits: 1 }) + '%';

function risultatiPersonali(ris, st, tutti, f) {
  const mov = filtra(tutti, filtroCalc(f, true)), senzaDate = filtra(tutti, filtroCalc(f, false));
  // oro e investimenti (Disinvestimenti / Investimenti) restano nell'elenco ma non contano come entrate o spese
  const conti = mov.filter(m => !diPatrimonio(m)), contiSenzaDate = senzaDate.filter(m => !diPatrimonio(m)), patr = mov.filter(diPatrimonio);
  const speso = totale(conti, 'uscita'), entrato = totale(conti, 'entrata'), risparmio = euro(cent(entrato) - cent(speso));
  const venduto = totale(patr, 'entrata'), comprato = totale(patr, 'uscita');
  const fine = meseDi(f.al), media = riepilogoMese(contiSenzaDate, fine).mediaSpeso12;
  // tre numeri in cima: entrate (+), uscite (−), risparmio con la sua percentuale sulle entrate
  ris.append(h('div', { class: 'tre' },
    boxRiquadro('entrato', 'Entrate', h('span', { class: 'su' }, '+' + formatEuro(entrato))),
    boxRiquadro('speso', 'Uscite', h('span', { class: 'giu' }, '−' + formatEuro(speso)), media != null ? 'media 12 mesi ' + formatEuro(media) : null),
    boxRiquadro('risparmio', 'Risparmio', risparmio < 0 ? '−' + formatEuro(euro(-cent(risparmio))) : formatEuro(risparmio),
      entrato ? percentuale(risparmio / entrato) + ' delle entrate' : '—', 'pieno' + (risparmio < 0 ? ' negativo' : ''))));
  if (venduto || comprato) ris.append(h('div', { class: 'riquadri' }, boxRiquadro('patrimonio', 'Oro e investimenti', venduto ? 'venduti ' + formatEuro(venduto) : 'comprati ' + formatEuro(comprato),
    (venduto && comprato ? 'comprati ' + formatEuro(comprato) + ' · ' : '') + 'non contano come entrate o spese')));
  // entrate e uscite affiancate, sulla stessa scala
  const max = Math.max(0, ...totaliPerCategoria(conti.filter(m => m.tipo === 'entrata')).concat(perCategoria(conti)).map(x => x.totale)) || 1;
  ris.append(h('section', { class: 'scheda-box' }, h('h3', null, 'Da dove arrivano, dove vanno'), h('p', { class: 'tenue' }, 'Tocca una categoria per vedere i movimenti.'),
    h('div', { class: 'due-colonne' },
      h('div', null, h('h4', null, 'Entrate'), categorieApribili(st, conti, { tipo: 'entrata', colore: 'var(--s1)', max })),
      h('div', null, h('h4', null, 'Uscite'), categorieApribili(st, conti, { tipo: 'uscita', colore: 'var(--s2)', max })))));
  // ultimi 12 mesi fino alla data "al" (non prima del primo movimento): colonne entrate/uscite affiancate per mese
  const primo = contiSenzaDate.reduce((a, m) => m.data < a ? m.data : a, f.al), inizio = [meseDi(primo), spostaMese(fine, -11)].sort()[1];
  const serie = serieMensile(contiSenzaDate, inizio, fine);
  ris.append(h('section', { class: 'scheda-box' }, h('h3', null, 'Entrate e uscite, mese per mese'),
    h('p', { class: 'tenue' }, (f.straordinari ? 'Compresi i movimenti straordinari' : 'Esclusi i movimenti straordinari') + '; oro e investimenti sono sempre esclusi.'),
    h('div', { class: 'grafico' }, contiSenzaDate.length ? barreAffiancate(serie.map(x => ({ etichetta: meseBreve(x.mese), parti: { Entrate: x.entrate, Uscite: x.uscite } })), ['Entrate', 'Uscite']) : barreOrizzontali([]))));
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
    const cats = [...new Set(lista(st, 'personali', 'uscita').concat(lista(st, 'personali', 'entrata'), tutti.map(m => m.categoria)))];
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
      ris.append(boxHero('totale', 'Totale nel periodo', formatEuro(totale(mov, 'uscita')), mov.length + (mov.length === 1 ? ' spesa' : ' spese')),
        categorieApribili(st, mov.map(m => Object.assign({ tipo: 'uscita' }, m)), { titolo: 'Per categoria' }),
        graficoBox('Per persona', barreOrizzontali(Object.keys(per).sort().map(k => ({ etichetta: nomeRuolo(k, st), valore: euro(per[k]) })))));
      elencoMovimenti(ris, st, mov, { sezione: 'altre', chi: true });
    };
    c.append(barraFiltri(st, 'altre', f, { categorie: principaliPrima(lista(st, 'altre', 'uscita')) }, ridisegna), ris);
    ridisegna();
    pulsantePiu(c, 'altre', st);
  },
  casa(c, st) {
    c.append(h('h2', null, 'Casa'));
    boxDaConfermare(c, st, 'casa');
    const tutte = filtra(st.dati.casa_tutte.map(m => Object.assign({ tipo: 'uscita', categoria: m.voce }, m)), {});
    const mese = meseDi(st.oggi), annoOggi = st.oggi.slice(0, 4), [ya, ma] = mese.split('-').map(Number);
    // anni possibili: dal primo con una spesa fino a quello corrente; l'anno scelto non si ricorda (ogni apertura parte da oggi)
    const primoAnno = tutte.reduce((a, m) => m.data.slice(0, 4) < a ? m.data.slice(0, 4) : a, annoOggi);
    const anno = st.annoCasa = st.annoCasa && st.annoCasa >= primoAnno && st.annoCasa <= annoOggi ? st.annoCasa : annoOggi;
    const ric = (st.dati.ricorrenti || []).filter(r => (r.dove === 'casa' || r.casa) && (!r.fine || r.fine >= st.oggi));
    const fisso = euro(ric.filter(r => r.certezza === 'certa' && r.frequenza === 'mensile').reduce((a, r) => a + cent(importoAl(r, st.oggi) || 0), 0));
    const cambia = n => { st.annoCasa = String(+anno + n); disegna(st); };
    c.append(h('div', { class: 'cambio-anno' },
      h('button', { type: 'button', 'data-azione': 'anno-prima', 'aria-label': 'Anno precedente', disabled: anno <= primoAnno, onclick: () => cambia(-1) }, '◀'),
      h('strong', null, anno),
      h('button', { type: 'button', 'data-azione': 'anno-dopo', 'aria-label': 'Anno successivo', disabled: anno >= annoOggi, onclick: () => cambia(1) }, '▶')));
    const righe = tutte.filter(m => m.data.slice(0, 4) === anno), tot = totale(righe, 'uscita');
    c.append(boxHero('anno', 'Speso per la casa nel ' + anno, formatEuro(tot),
      righe.length ? righe.length + (righe.length === 1 ? ' spesa' : ' spese') : 'Nessuna spesa nel ' + anno),
      categorieApribili(st, righe, { titolo: 'Per categoria' }));
    // riquadri piccoli: il mese in corso (solo nell'anno corrente), costo fisso e mutuo
    const delMese = tutte.filter(m => meseDi(m.data) === mese);
    const daPagare = futureOccorrenze(ric, st.dati.casa_tutte, mese + '-01', dataClamp(ya, ma, 31));
    const totDaPagare = euro(daPagare.reduce((a, o) => a + cent(o.importo || 0), 0)), pagato = totale(delMese, 'uscita');
    c.append(h('div', { class: 'riquadri' },
      anno === annoOggi ? boxRiquadro('mese', 'Pagato a ' + nomeMese(mese), formatEuro(pagato),
        h('span', null, delMese.length + (delMese.length === 1 ? ' spesa pagata' : ' spese pagate') +
          (daPagare.length ? ' · da pagare entro fine mese: ' + formatEuro(totDaPagare) + ' (' + daPagare.map(o => o.nome + ' ' + formatData(o.data).slice(0, 5)).join(', ') + ')' : ''),
          totDaPagare > 0 ? barraAvanzamento(pagato, euro(cent(pagato) + cent(totDaPagare))) : null)) : null,
      boxRiquadro('fisso', 'Costo fisso mensile', formatEuro(fisso), 'ricorrenti certe mensili'),
      boxRiquadro('mutuo', 'Rata mutuo', formatEuro(MUTUO.rata), 'incasso ' + formatEuro(MUTUO.incasso) + ' · debito residuo ' + formatEuro(Math.round(residuoMutuo(st.oggi))) +
        ' · variabile tra ' + mesiAlVariabile(st.oggi) + ' mesi')));
    // mese per mese, solo l'anno scelto (fino al mese corrente se è l'anno in corso; dal primo mese con spese)
    const primoMese = righe.reduce((a, m) => meseDi(m.data) < a ? meseDi(m.data) : a, anno === annoOggi ? mese : anno + '-12');
    const mesi = righe.length ? mesiTra(primoMese, anno === annoOggi ? mese : anno + '-12') : [];
    if (mesi.length) c.append(graficoBox('Ricorrenti ed extra, mese per mese', barreImpilate(mesi.map(k => {
      const g = righe.filter(m => meseDi(m.data) === k);
      return { etichetta: meseBreve(k), parti: { Ricorrenti: totale(g.filter(m => m.tipo_spesa === 'ricorrente'), 'uscita'), Extra: totale(g.filter(m => m.tipo_spesa !== 'ricorrente'), 'uscita') } };
    }), ['Ricorrenti', 'Extra'])), riepilogoMensile(st, righe, mesi.slice().reverse(), mese, totDaPagare));
    const prossime = scadenzario(ric, st.dati.contratti || [], st.dati.casa_tutte, st.oggi, 60);
    c.append(h('section', { class: 'scheda-box' }, h('h3', null, 'Prossime scadenze (60 giorni)'), elencoScadenze(prossime)));
    elencoMovimenti(c, st, righe, { sezione: 'casa', modificabile: m => m.origine === 'casa', titolo: 'Spese di casa nel ' + anno });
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
