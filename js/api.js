// Accesso a Supabase. Espone window.API con la stessa interfaccia dell'API finta dei test.
// Errori: la Promise viene rifiutata con {codice: 'offline'|'pausa'|'non_autorizzato'|'conflitto'|'errore', messaggio}.
'use strict';
(function () {
  if (!window.supabase || !window.CONFIG) return;
  const sb = window.supabase.createClient(CONFIG.url, CONFIG.anonKey);

  function errore(e, status) {
    const msg = (e && (e.message || e.error_description)) || String(e || '');
    if (!navigator.onLine) return { codice: 'offline', messaggio: msg };
    // progetto in pausa: la richiesta non arriva (fetch fallita / CORS) oppure codice 540
    if (status === 540 || /Failed to fetch|NetworkError|Load failed|fetch failed/i.test(msg)) return { codice: 'pausa', messaggio: msg };
    if (e && e.code === '23505') return { codice: 'conflitto', messaggio: msg };
    if ((e && e.code === '42501') || status === 401 || status === 403) return { codice: 'non_autorizzato', messaggio: msg };
    return { codice: 'errore', messaggio: msg };
  }
  async function esegui(promessa) {
    let r;
    try { r = await promessa; } catch (e) { throw errore(e); }
    if (r.error) throw errore(r.error, r.status);
    return r.data;
  }

  window.API = {
    async sessione() {
      const d = await esegui(sb.auth.getSession());
      return d && d.session ? d.session.user : null;
    },
    async entra() {
      await esegui(sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname } }));
    },
    async esci() { await sb.auth.signOut(); location.reload(); },
    async ruolo() { return await esegui(sb.rpc('mio_ruolo')); },
    async nomi() { return (await esegui(sb.rpc('nomi_ruoli'))) || {}; },
    // Legge tutta la tabella a pagine da 1000 (limite di PostgREST), in ordine di data se c'è.
    async leggi(tabella, filtro) {
      const ordine = { categorie: 'ordine', ricorrenti: 'nome', contratti: 'tipo' }[tabella] || 'data';
      const out = [];
      for (let da = 0; ; da += 1000) {
        let q = sb.from(tabella).select('*').order(ordine).range(da, da + 999);
        Object.entries(filtro || {}).forEach(([k, v]) => { q = q.eq(k, v); });
        const pag = await esegui(q);
        out.push(...pag);
        if (pag.length < 1000) return out;
      }
    },
    async inserisci(tabella, riga) { return await esegui(sb.from(tabella).insert(riga).select().single()); },
    async aggiorna(tabella, id, campi) { return await esegui(sb.from(tabella).update(campi).eq('id', id).select().single()); },
    async elimina(tabella, id) { await esegui(sb.from(tabella).delete().eq('id', id)); }
  };
})();
