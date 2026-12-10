/** Browser-owned offline media. Only explicit local file imports; no provider requests. */
export interface OfflineRecord {
  id: string;
  name: string;
  bytes: number;
  createdAt: number;
}
interface StoredAudio extends OfflineRecord { file: Blob }
const DB = 'breezze-offline-audio';
const TABLE = 'audio';

async function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(TABLE, { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function operation<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(TABLE, mode);
      const request = action(tx.objectStore(TABLE));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error ?? request.error ?? new Error('Storage transaction aborted'));
      tx.onerror = () => reject(tx.error ?? request.error);
    });
  } finally { db.close(); }
}

export function supportsLocalAudio(file: File): boolean {
  return file.size > 0 && /\.(mp3|m4a|aac|wav|aiff?|flac|ogg|opus|webm)$/i.test(file.name)
    && (!file.type || file.type.startsWith('audio/') || file.type === 'application/octet-stream');
}

export async function saveOfflineAudio(file: File): Promise<void> {
  if (!supportsLocalAudio(file)) throw new Error('Choose a supported audio file.');
  // The browser's real quota, not an app-level byte or track cap, controls the transaction.
  await operation('readwrite', (store) => store.add({
    id: crypto.randomUUID(), name: file.name, bytes: file.size, createdAt: Date.now(), file,
  } satisfies StoredAudio));
}

export async function listOfflineAudio(): Promise<OfflineRecord[]> {
  const db = await open();
  try {
    return await new Promise<OfflineRecord[]>((resolve, reject) => {
      const tx = db.transaction(TABLE, 'readonly');
      const rows: OfflineRecord[] = [];
      const cursor = tx.objectStore(TABLE).openCursor();
      cursor.onsuccess = () => {
        const item = cursor.result;
        if (!item) return;
        const { id, name, bytes, createdAt } = item.value as StoredAudio;
        rows.push({ id, name, bytes, createdAt });
        item.continue();
      };
      tx.oncomplete = () => resolve(rows.sort((a, b) => b.createdAt - a.createdAt));
      tx.onabort = () => reject(tx.error);
      tx.onerror = () => reject(tx.error);
    });
  } finally { db.close(); }
}

export async function readOfflineAudio(id: string): Promise<Blob | null> {
  const value = await operation<StoredAudio | undefined>('readonly', (store) => store.get(id));
  return value?.file ?? null;
}

export async function removeOfflineAudio(id: string): Promise<void> {
  await operation('readwrite', (store) => store.delete(id));
}
