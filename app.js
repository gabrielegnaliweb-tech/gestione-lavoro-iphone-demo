import { configured, initGoogle, locateBackup, downloadBackup } from './drive.js?v=drive-1';
import { cache, validSnapshot, dateLabel, normalized, findMatches } from './archive.js';

const elements = Object.fromEntries(
  ['connect', 'backup-date', 'status', 'search-panel', 'query', 'summary', 'results', 'forget']
    .map(id => [id, document.getElementById(id)])
);
let active = null;
let index = [];
let client;
let token;
let expiresAt = 0;
let working = false;
let searchTimer;

function showBackup(entry) {
  active = entry;
  index = (entry?.snapshot.records ?? []).map(record => ({
    record,
    text: normalized([record.title, record.context, record.body].join(' '))
  }));
  elements['backup-date'].textContent = entry
    ? 'Dati del ' + dateLabel(entry.snapshot.backupAt)
    : 'Nessun backup importato';
  elements['search-panel'].hidden = !entry;
  renderResults();
}

function renderResults() {
  const query = elements.query.value;
  const matches = findMatches(index, query);
  elements.results.replaceChildren();
  elements.summary.textContent = !query.trim() ? '' : matches.length === 0
    ? 'Nessun risultato' : matches.length === 50 ? 'Primi 50 risultati' : matches.length + ' risultati';
  for (const { record } of matches) {
    const item = document.createElement('li');
    const details = document.createElement('details');
    const summary = document.createElement('summary');
    const metadata = document.createElement('p');
    const body = document.createElement('p');
    summary.textContent = record.title || record.kind;
    metadata.className = 'muted';
    metadata.textContent = [record.kind, record.context].filter(Boolean).join(' · ');
    body.textContent = record.body;
    details.append(summary, metadata, body);
    item.append(details);
    elements.results.append(item);
  }
}

function finish() {
  working = false;
  elements.connect.disabled = !client;
  elements.forget.disabled = false;
}

function oauthFailed() {
  elements.status.textContent = 'Collegamento Google interrotto. Puoi riprovare.';
  finish();
}

async function refresh() {
  if (working || !token || Date.now() >= expiresAt) return;
  working = true;
  elements.connect.disabled = true;
  elements.forget.disabled = true;
  elements.status.textContent = 'Verifica del backup su Drive…';
  try {
    const remote = await locateBackup(token);
    if (!remote) {
      elements.status.textContent = 'Nessun backup pubblicato su Drive per questo account.';
      return;
    }
    if (active?.fileId === remote.id && active.version === remote.version) {
      elements.status.textContent = 'Copia aggiornata.';
      return;
    }
    elements.status.textContent = 'Importazione del backup…';
    const snapshot = await downloadBackup(remote.id, token);
    if (!validSnapshot(snapshot)) throw new Error('Il backup scaricato ha un formato non valido.');
    const entry = { fileId: remote.id, version: remote.version, snapshot };
    await cache('readwrite', (store, key) => store.put(entry, key));
    showBackup(entry);
    elements.status.textContent = 'Backup importato. Puoi cercare anche offline.';
  } catch (error) {
    if (error.status === 401 || error.status === 403) {
      token = null;
      expiresAt = 0;
      elements.connect.textContent = 'Collega Google Drive';
    }
    elements.status.textContent = error instanceof TypeError
      ? 'Drive non raggiungibile. Riprova quando torna la connessione.'
      : error.message;
  } finally {
    finish();
  }
}

function acceptToken(response) {
  if (response.error || !response.access_token) {
    oauthFailed();
    return;
  }
  token = response.access_token;
  expiresAt = Date.now() + Math.max(0, Number(response.expires_in) - 30) * 1000;
  working = false;
  elements.connect.textContent = 'Aggiorna da Google Drive';
  refresh();
}

elements.query.addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(renderResults, 100);
});

elements.connect.addEventListener('click', () => {
  if (!client || working) return;
  if (token && Date.now() < expiresAt) {
    refresh();
    return;
  }
  working = true;
  elements.connect.disabled = true;
  elements.forget.disabled = true;
  elements.status.textContent = 'Attendo la conferma di Google…';
  try {
    client.requestAccessToken({ prompt: 'select_account' });
  } catch {
    oauthFailed();
  }
});

elements.forget.addEventListener('click', async () => {
  try {
    await cache('readwrite', (store, key) => store.delete(key));
    token = null;
    expiresAt = 0;
    elements.query.value = '';
    elements.connect.textContent = 'Collega Google Drive';
    showBackup(null);
    elements.status.textContent = 'Copia rimossa dal dispositivo.';
  } catch {
    elements.status.textContent = 'Non è stato possibile rimuovere la copia dal dispositivo.';
  }
});

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) refresh();
});

async function start() {
  try {
    const saved = await cache('readonly', (store, key) => store.get(key));
    if (validSnapshot(saved?.snapshot)) showBackup(saved);
  } catch {
    elements.status.textContent = 'La copia locale non è disponibile.';
  }
  if (!configured()) {
    elements.status.textContent = 'Collegamento Google da configurare.';
    return;
  }
  const enableGoogle = () => {
    client = initGoogle(acceptToken, oauthFailed);
    if (client) elements.connect.disabled = false;
    else elements.status.textContent = 'Google Drive non raggiungibile. Riapri l’app quando sei online.';
  };
  if (document.readyState === 'complete' || globalThis.google?.accounts) enableGoogle();
  else window.addEventListener('load', enableGoogle, { once: true });
}

start();
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js?v=drive-1').catch(() => {
    elements.status.textContent = 'Disponibilità offline dell’interfaccia da verificare.';
  });
}
