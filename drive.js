import { googleClientId } from './config.js?v=drive-1';

const scope = 'https://www.googleapis.com/auth/drive.appdata';
const fileName = 'gestione-lavoro-mobile.json';
const filesEndpoint = 'https://www.googleapis.com/drive/v3/files';
const uploadEndpoint = 'https://www.googleapis.com/upload/drive/v3/files';

export function initGoogle(callback, onError) {
  return globalThis.google?.accounts.oauth2.initTokenClient({
    client_id: googleClientId,
    scope,
    callback,
    error_callback: onError
  });
}

export function configured() {
  return Boolean(googleClientId.trim());
}

async function request(url, token, options = {}) {
  const headers = new Headers(options.headers);
  headers.set('Authorization', 'Bearer ' + token);
  const response = await fetch(url, { ...options, headers, cache: 'no-store' });
  if (response.status === 401 || response.status === 403) {
    const message = response.status === 401
      ? 'Sessione Google scaduta. Collega di nuovo Google Drive.'
      : 'Google non ha concesso accesso ai dati di questa app.';
    throw Object.assign(new Error(message), { status: response.status });
  }
  if (!response.ok) throw new Error('Google Drive non disponibile (' + response.status + ').');
  return response.json();
}

export async function locateBackup(token) {
  const params = new URLSearchParams({
    spaces: 'appDataFolder',
    q: "name = '" + fileName + "'",
    fields: 'files(id,version),nextPageToken',
    pageSize: '100'
  });
  const result = await request(filesEndpoint + '?' + params, token);
  if (result.files.length > 1 || result.nextPageToken) {
    throw new Error('Trovate più copie dell’archivio. Verifica la pubblicazione dal Mac.');
  }
  return result.files[0] ?? null;
}

export function downloadBackup(fileId, token) {
  return request(filesEndpoint + '/' + encodeURIComponent(fileId) + '?alt=media', token);
}

export async function publishBackup(snapshot, token) {
  const file = await locateBackup(token);
  const data = JSON.stringify(snapshot);
  if (file) {
    const current = await downloadBackup(file.id, token);
    if (Date.parse(current.backupAt) > Date.parse(snapshot.backupAt)) {
      throw new Error('Drive contiene già una copia più recente.');
    }
    return request(uploadEndpoint + '/' + encodeURIComponent(file.id) + '?uploadType=media', token, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: data
    });
  }
  const boundary = 'lavoro-' + crypto.randomUUID();
  const metadata = { name: fileName, parents: ['appDataFolder'], mimeType: 'application/json' };
  const body = [
    '--' + boundary, 'Content-Type: application/json; charset=UTF-8', '',
    JSON.stringify(metadata), '--' + boundary, 'Content-Type: application/json; charset=UTF-8', '',
    data, '--' + boundary + '--', ''
  ].join('\r\n');
  return request(uploadEndpoint + '?uploadType=multipart', token, {
    method: 'POST',
    headers: { 'Content-Type': 'multipart/related; boundary=' + boundary },
    body
  });
}
