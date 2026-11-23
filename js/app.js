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

// ---------- liste fisse (le stesse di db/010_categorie.sql; si usano quelle dell'archivio se ci sono)
const LISTE = {
  uscita: ['Spesa', 'Ristorante', 'Lavoro', 'Svago', 'Sport', 'Abbigliamento', 'Cura personale', 'Salute', 'Regalo', 'Vacanza', 'Auto', 'Trasporto', 'Abbonamenti e telefono', 'Tasse', 'Versamento casa', 'Casa', 'Varie'],
  entrata: ['Stipendio', 'Rimborso', 'Interessi', 'Altro'],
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
      await st.api.inserisci(tab, riga);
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
function elencoMovimenti(c, st, righe, opz) {
  opz = opz || {};
  const ord = righe.slice().sort((a, b) => a.data < b.data ? 1 : a.data > b.data ? -1 : 0).slice(0, opz.max || 50);
  const ul = h('ul', { class: 'elenco movimenti' });
  if (!ord.length) ul.append(h('li', { class: 'tenue' }, 'Nessun movimento.'));
  ord.forEach(m => ul.append(h('li', { 'data-id': m.id },
    h('span', null, h('strong', null, m.categoria || m.voce || ''), ' ', h('span', { class: 'tenue' }, formatData(m.data) + (m.nota ? ' · ' + m.nota : ''))),
    h('span', null, badgeSoglia(st, m, righe), ' ', h('span', { class: 'importo' }, (m.tipo === 'entrata' ? '+' : '') + formatEuro(m.importo))))));
  c.append(ul);
}

// ---------- viste
const VISTE = {
  personali(c, st) {
    c.append(h('h2', null, 'Personali'));
    boxDaConfermare(c, st, 'personali');
    elencoMovimenti(c, st, st.dati.movimenti_personali);
    pulsantePiu(c, 'personali', st);
  },
  altre(c, st) {
    c.append(h('h2', null, 'Altre spese'));
    elencoMovimenti(c, st, st.dati.altre_spese);
    pulsantePiu(c, 'altre', st);
  },
  casa(c, st) {
    c.append(h('h2', null, 'Casa'));
    boxDaConfermare(c, st, 'casa');
    elencoMovimenti(c, st, st.dati.casa_tutte);
    pulsantePiu(c, 'casa', st);
  },
  scadenzario: (c, st) => c.append(h('h2', null, 'Scadenzario')),
  contratti: (c, st) => c.append(h('h2', null, 'Contratti'))
};
