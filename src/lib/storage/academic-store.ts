export type AcademicSnapshotCollection =
  | "notifications"
  | "agenda"
  | "course-content"
  | "notifications-seen"
  | "updates"
  | "pending"
  | "search-index"
  | "summaries"
  | "flashcards"
  | "practice"
  | "study-plan"
  | "chat-history"
  | "ai-preferences"
  | "courses"
  | "pdf-text"
  | "offline-files"
  | "global-sync-status"
  | "hidden-courses";

type AcademicSnapshot = {
  key: string;
  userId: number;
  collection: AcademicSnapshotCollection;
  scope?: string;
  value: unknown;
  updatedAt: number;
};

const DATABASE_NAME = "ucasal-academic-v1";
const STORE_NAME = "snapshots";
const FILE_STORE_NAME = "files";

export const OFFLINE_CACHE_TARGET_BYTES = 50 * 1024 * 1024; // 50 MB
export const OFFLINE_CACHE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

export type AcademicOfflineFile = {
  key: string;
  userId: number;
  courseId: number;
  moduleId: number;
  contentIndex: number;
  filename: string;
  mimeType?: string;
  size: number;
  savedAt: number;
  lastAccessedAt?: number;
  contentHash?: string;
  isUserSaved?: boolean;
  blob: Blob;
};

// Set of currently active in-flight file key locks
const activeOfflineFileLocks = new Set<string>();

export function lockAcademicOfflineFile(key: string): () => void {
  activeOfflineFileLocks.add(key);
  return () => {
    activeOfflineFileLocks.delete(key);
  };
}

export function academicSnapshotKey(
  userId: number,
  collection: AcademicSnapshotCollection,
  scope?: string,
): string {
  const base = `ucasal:user:${userId}:${collection}`;
  return scope ? `${base}:${encodeURIComponent(scope)}` : base;
}

export function academicOfflineFileKey(
  userId: number,
  courseId: number,
  moduleId: number,
  contentIndex: number,
): string {
  return `ucasal:user:${userId}:offline-file:${courseId}:${moduleId}:${contentIndex}`;
}

function openDatabase(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") {
    return Promise.resolve(null);
  }

  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, 2);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME, { keyPath: "key" });
      }
      if (!request.result.objectStoreNames.contains(FILE_STORE_NAME)) {
        request.result.createObjectStore(FILE_STORE_NAME, { keyPath: "key" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function completeTransaction(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}

export async function checkStorageEstimate(): Promise<{
  quota?: number;
  usage?: number;
}> {
  if (typeof navigator !== "undefined" && navigator.storage?.estimate) {
    try {
      const estimate = await navigator.storage.estimate();
      return { quota: estimate.quota, usage: estimate.usage };
    } catch {
      return {};
    }
  }
  return {};
}

export async function pruneAcademicOfflineFiles(
  userId: number,
  targetBytes = OFFLINE_CACHE_TARGET_BYTES,
  maxAgeMs = OFFLINE_CACHE_MAX_AGE_MS,
  now = Date.now(),
): Promise<number> {
  const database = await openDatabase();
  if (!database) return 0;

  const prefix = `ucasal:user:${userId}:`;
  const userFiles: AcademicOfflineFile[] = [];

  try {
    const transaction = database.transaction(FILE_STORE_NAME, "readonly");
    const store = transaction.objectStore(FILE_STORE_NAME);
    const request = store.openCursor();

    await new Promise<void>((resolve, reject) => {
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) {
          resolve();
          return;
        }
        const val = cursor.value as AcademicOfflineFile;
        if (val.key && val.key.startsWith(prefix)) {
          userFiles.push(val);
        }
        cursor.continue();
      };
      request.onerror = () => reject(request.error);
    });

    if (userFiles.length === 0) {
      database.close();
      return 0;
    }

    let evictedCount = 0;
    const toDeleteKeys = new Set<string>();

    // 1. Evict expired entries by maxAgeMs (unless locked or explicit user saved)
    for (const f of userFiles) {
      if (activeOfflineFileLocks.has(f.key)) continue;
      const lastAccess = f.lastAccessedAt ?? f.savedAt;
      if (now - lastAccess > maxAgeMs && !f.isUserSaved) {
        toDeleteKeys.add(f.key);
      }
    }

    // 2. Check total size of remaining user files
    const remaining = userFiles.filter((f) => !toDeleteKeys.has(f.key));
    let totalSize = remaining.reduce(
      (sum, f) => sum + (f.size || f.blob?.size || 0),
      0,
    );

    if (totalSize > targetBytes) {
      // Sort remaining candidates for eviction:
      // Candidate priority:
      // a) Non user-saved before user-saved
      // b) Oldest lastAccessedAt / savedAt (LRU)
      remaining.sort((a, b) => {
        if (a.isUserSaved !== b.isUserSaved) {
          return a.isUserSaved ? 1 : -1;
        }
        const aTime = a.lastAccessedAt ?? a.savedAt;
        const bTime = b.lastAccessedAt ?? b.savedAt;
        return aTime - bTime;
      });

      for (const f of remaining) {
        if (totalSize <= targetBytes) break;
        if (activeOfflineFileLocks.has(f.key)) continue;

        toDeleteKeys.add(f.key);
        totalSize -= f.size || f.blob?.size || 0;
      }
    }

    if (toDeleteKeys.size > 0) {
      const deleteTx = database.transaction(FILE_STORE_NAME, "readwrite");
      const deleteStore = deleteTx.objectStore(FILE_STORE_NAME);
      for (const key of toDeleteKeys) {
        deleteStore.delete(key);
        evictedCount += 1;
      }
      await completeTransaction(deleteTx);
    }

    database.close();
    return evictedCount;
  } catch {
    database.close();
    return 0;
  }
}

export async function saveAcademicOfflineFile(
  file: Omit<AcademicOfflineFile, "key">,
): Promise<void> {
  const database = await openDatabase();
  if (!database) return;
  const now = Date.now();
  const fileKey = academicOfflineFileKey(
    file.userId,
    file.courseId,
    file.moduleId,
    file.contentIndex,
  );
  const transaction = database.transaction(FILE_STORE_NAME, "readwrite");
  transaction.objectStore(FILE_STORE_NAME).put({
    ...file,
    key: fileKey,
    lastAccessedAt: file.lastAccessedAt ?? now,
    savedAt: file.savedAt ?? now,
    size: file.size ?? file.blob?.size ?? 0,
  } satisfies AcademicOfflineFile);
  await completeTransaction(transaction);
  database.close();

  // Asynchronous cleanup trigger after save completes
  void pruneAcademicOfflineFiles(file.userId).catch(() => undefined);
}

async function updateFileAccessTime(
  key: string,
  lastAccessedAt: number,
): Promise<void> {
  const database = await openDatabase();
  if (!database) return;
  const tx = database.transaction(FILE_STORE_NAME, "readwrite");
  const store = tx.objectStore(FILE_STORE_NAME);
  const req = store.get(key);
  req.onsuccess = () => {
    const val = req.result as AcademicOfflineFile | undefined;
    if (val) {
      val.lastAccessedAt = lastAccessedAt;
      store.put(val);
    }
  };
  await completeTransaction(tx).catch(() => undefined);
  database.close();
}

export async function getAcademicOfflineFile(
  userId: number,
  courseId: number,
  moduleId: number,
  contentIndex: number,
): Promise<AcademicOfflineFile | null> {
  try {
    const database = await openDatabase();
    if (!database) return null;
    const fileKey = academicOfflineFileKey(
      userId,
      courseId,
      moduleId,
      contentIndex,
    );
    const transaction = database.transaction(FILE_STORE_NAME, "readonly");
    const request = transaction.objectStore(FILE_STORE_NAME).get(fileKey);
    const file = await new Promise<AcademicOfflineFile | undefined>(
      (resolve, reject) => {
        request.onsuccess = () =>
          resolve(request.result as AcademicOfflineFile | undefined);
        request.onerror = () => reject(request.error);
      },
    );
    database.close();

    if (file) {
      file.lastAccessedAt = Date.now();
      void updateFileAccessTime(fileKey, file.lastAccessedAt).catch(
        () => undefined,
      );
      return file;
    }
    return null;
  } catch {
    return null;
  }
}

export async function putAcademicSnapshot(
  userId: number,
  collection: AcademicSnapshotCollection,
  value: unknown,
  scope?: string,
): Promise<void> {
  try {
    const database = await openDatabase();
    if (!database) return;
    const transaction = database.transaction(STORE_NAME, "readwrite");
    transaction.objectStore(STORE_NAME).put({
      key: academicSnapshotKey(userId, collection, scope),
      userId,
      collection,
      ...(scope ? { scope } : {}),
      value,
      updatedAt: Date.now(),
    } satisfies AcademicSnapshot);
    await completeTransaction(transaction);
    database.close();
  } catch {
    // Academic snapshots are an optimization, never a source of truth.
  }
}

export async function getAcademicSnapshot<T>(
  userId: number,
  collection: AcademicSnapshotCollection,
  scope?: string,
): Promise<T | null> {
  try {
    const database = await openDatabase();
    if (!database) return null;
    const transaction = database.transaction(STORE_NAME, "readonly");
    const request = transaction
      .objectStore(STORE_NAME)
      .get(academicSnapshotKey(userId, collection, scope));
    const snapshot = await new Promise<AcademicSnapshot | undefined>(
      (resolve, reject) => {
        request.onsuccess = () =>
          resolve(request.result as AcademicSnapshot | undefined);
        request.onerror = () => reject(request.error);
      },
    );
    database.close();
    return (snapshot?.value as T | undefined) ?? null;
  } catch {
    return null;
  }
}

export async function clearAcademicUserData(userId: number): Promise<void> {
  const prefix = `ucasal:user:${userId}:`;
  try {
    if (typeof localStorage !== "undefined") {
      for (let index = localStorage.length - 1; index >= 0; index -= 1) {
        const key = localStorage.key(index);
        if (key?.startsWith(prefix)) localStorage.removeItem(key);
      }
    }

    const database = await openDatabase();
    if (database) {
      const transaction = database.transaction(
        [STORE_NAME, FILE_STORE_NAME],
        "readwrite",
      );
      for (const storeName of [STORE_NAME, FILE_STORE_NAME]) {
        const request = transaction.objectStore(storeName).openCursor();
        request.onsuccess = () => {
          const cursor = request.result;
          if (!cursor) return;
          const value = cursor.value as { key: string };
          if (value.key.startsWith(prefix)) cursor.delete();
          cursor.continue();
        };
      }
      await new Promise<void>((resolve) => {
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => resolve();
        transaction.onabort = () => resolve();
      });
      database.close();
    }

    if (typeof BroadcastChannel !== "undefined") {
      const channel = new BroadcastChannel(`ucasal:user:${userId}:sync`);
      channel.postMessage({ type: "logout" });
      channel.close();
    }
  } catch {
    // Logout continues even if optional local storage is unavailable.
  }
}
