// Interfaccia del sito spese. avvia(api, radice, {oggi}) disegna tutto dentro radice.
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
  { id: 'personali', nome: 'Personali', solo: 'giovanni' },
  { id: 'altre', nome: 'Altre spese' },
  { id: 'casa', nome: 'Casa' },
  { id: 'scadenzario', nome: 'Scadenzario' },
  { id: 'contratti', nome: 'Contratti' }
];

// ---------- avvio e stati
async function avvia(api, radice, opz) {
  opz = opz || {};
  const st = { api, radice, oggi: opz.oggi || oggiRoma(), ruolo: null, scheda: opz.scheda || null, dati: {} };
  try {
    if (!(await api.sessione())) { schermata(st, 'login'); return st; }
    st.ruolo = await api.ruolo();
    if (!st.ruolo) { schermata(st, 'non_autorizzato'); return st; }
    await carica(st);
    if (!st.scheda) st.scheda = st.ruolo === 'giovanni' ? 'personali' : 'casa';
    disegna(st);
  } catch (e) { schermata(st, e && MESSAGGI[e.codice] ? e.codice : 'errore', e); }
  return st;
}

async function carica(st) {
  const tabelle = ['altre_spese', 'spese_casa', 'casa_tutte', 'ricorrenti', 'contratti', 'categorie'];
  if (st.ruolo === 'giovanni') tabelle.push('movimenti_personali');
  const ris = await Promise.all(tabelle.map(t => st.api.leggi(t)));
  tabelle.forEach((t, i) => { st.dati[t] = ris[i] || []; });
  if (!st.dati.movimenti_personali) st.dati.movimenti_personali = [];
}

function schermata(st, tipo, err) {
  const r = st.radice; r.replaceChildren();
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
  const r = st.radice; r.replaceChildren();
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
  const c = st.radice.querySelector('#corpo') || st.radice;
  const vecchio = c.querySelector('.avviso.errore'); if (vecchio) vecchio.remove();
  c.prepend(h('p', { class: 'avviso errore', role: 'alert' }, messaggioErrore(e)));
}

// ---------- viste (riempite nei task successivi)
const VISTE = {
  personali: (c, st) => c.append(h('h2', null, 'Personali')),
  altre: (c, st) => c.append(h('h2', null, 'Altre spese')),
  casa: (c, st) => c.append(h('h2', null, 'Casa')),
  scadenzario: (c, st) => c.append(h('h2', null, 'Scadenzario')),
  contratti: (c, st) => c.append(h('h2', null, 'Contratti'))
};
