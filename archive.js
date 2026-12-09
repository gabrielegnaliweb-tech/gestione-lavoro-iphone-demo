function openCache() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('gestione-lavoro-mobile-drive', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('snapshot');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function cache(mode, operation) {
  const db = await openCache();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction('snapshot', mode);
      const request = operation(transaction.objectStore('snapshot'), 'active');
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error ?? request.error);
      transaction.onerror = () => reject(transaction.error ?? request.error);
    });
  } finally {
    db.close();
  }
}

export function validSnapshot(snapshot) {
  return snapshot?.schema === 1 &&
    typeof snapshot.backupAt === 'string' &&
    Number.isFinite(Date.parse(snapshot.backupAt)) &&
    Array.isArray(snapshot.records) &&
    snapshot.records.every(record =>
      record && ['kind', 'title', 'context', 'body'].every(key => typeof record[key] === 'string'));
}

export function dateLabel(raw) {
  return new Intl.DateTimeFormat('it-IT', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Rome'
  }).format(new Date(raw));
}

export function normalized(value) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('it-IT')
    .replace(/\s+/gu, ' ').trim();
}

export function findMatches(index, query, limit = 50) {
  const phrase = normalized(query);
  if (!phrase) return [];
  const words = phrase.split(' ');
  return index.filter(item => words.every(word => item.text.includes(word))).slice(0, limit);
}
