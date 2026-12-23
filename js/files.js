/* ==========================================================================
   Mindkeep — IndexedDB File Store
   Stores actual uploaded PDFs and receipt images locally on the device
   so clicking a receipt always opens the real document (even after reload).
   ========================================================================== */

(function (global) {
  const DB_NAME = "mindkeep_files_v1";
  const STORE_NAME = "attachments";
  const DB_VERSION = 1;

  let dbPromise = null;

  function openDb() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if (!global.indexedDB) {
        reject(new Error("IndexedDB unavailable"));
        return;
      }
      const req = global.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: "id" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbPromise;
  }

  async function saveFile(id, fileRecord) {
    if (!id || !fileRecord) return false;
    try {
      const db = await openDb();
      return await new Promise((resolve) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        tx.objectStore(STORE_NAME).put({
          id,
          name: fileRecord.name || "receipt",
          type: fileRecord.type || "application/octet-stream",
          dataUrl: fileRecord.dataUrl || null,
          rawBase64: fileRecord.rawBase64 || null,
          savedAt: Date.now(),
        });
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      });
    } catch {
      return false;
    }
  }

  async function getFile(id) {
    if (!id) return null;
    try {
      const db = await openDb();
      return await new Promise((resolve) => {
        const tx = db.transaction(STORE_NAME, "readonly");
        const req = tx.objectStore(STORE_NAME).get(id);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      });
    } catch {
      return null;
    }
  }

  async function deleteFile(id) {
    if (!id) return false;
    try {
      const db = await openDb();
      return await new Promise((resolve) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        tx.objectStore(STORE_NAME).delete(id);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      });
    } catch {
      return false;
    }
  }

  function base64ToBlobUrl(base64, mimeType) {
    if (!base64) return null;
    try {
      const byteChars = atob(base64);
      const byteNumbers = new Array(byteChars.length);
      for (let i = 0; i < byteChars.length; i++) {
        byteNumbers[i] = byteChars.charCodeAt(i);
      }
      const blob = new Blob([new Uint8Array(byteNumbers)], { type: mimeType || "application/pdf" });
      return URL.createObjectURL(blob);
    } catch {
      return null;
    }
  }

  global.MindkeepFiles = {
    saveFile,
    getFile,
    deleteFile,
    base64ToBlobUrl,
  };
})(window);
