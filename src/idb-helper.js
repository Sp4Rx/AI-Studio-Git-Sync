// AI Studio Git Sync — IndexedDB Helper for FileSystemDirectoryHandle persistence

const DB_NAME = 'AIStudioGitSyncDB';
const DB_VERSION = 1;
const STORE_NAME = 'handles';

/**
 * Opens (or upgrades) the AIStudioGitSyncDB IndexedDB database.
 * @returns {Promise<IDBDatabase>}
 */
export function openSyncDB() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable in this context.'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = /** @type {IDBOpenDBRequest} */ (event.target).result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error || new Error('Failed to open AIStudioGitSyncDB'));
  });
}

/**
 * Saves a FileSystemDirectoryHandle keyed by AI Studio project ID.
 * @param {string} projectKey
 * @param {FileSystemDirectoryHandle} handle
 * @returns {Promise<void>}
 */
export async function saveDirectoryHandle(projectKey, handle) {
  const db = await openSyncDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    store.put(handle, projectKey);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Failed to store directory handle'));
    };
  });
}

/**
 * Retrieves a stored FileSystemDirectoryHandle for a project ID.
 * @param {string} projectKey
 * @returns {Promise<FileSystemDirectoryHandle | null>}
 */
export async function getDirectoryHandle(projectKey) {
  try {
    const db = await openSyncDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(projectKey);
      req.onsuccess = () => {
        db.close();
        resolve(req.result ?? null);
      };
      req.onerror = () => {
        db.close();
        reject(req.error || new Error('Failed to retrieve directory handle'));
      };
    });
  } catch {
    return null;
  }
}

/**
 * Deletes a stored FileSystemDirectoryHandle for a project ID.
 * @param {string} projectKey
 * @returns {Promise<void>}
 */
export async function deleteDirectoryHandle(projectKey) {
  try {
    const db = await openSyncDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(projectKey);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error || new Error('Failed to delete directory handle'));
      };
    });
  } catch {
    // Ignore when IndexedDB is unavailable
  }
}
