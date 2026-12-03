/**
 * Local JSON Proof-of-Concept storage provider for My Files.
 * Persists library JSON in IndexedDB and optionally links directly to a real .json file on disk
 * via the browser File System Access API (with JSON import/export fallback for all browsers).
 */

import type { MyFileLibraryDocument, MyFileRecord, MyFileShareScope, MyFilesStorageProvider } from "../types/myFiles";

const DB_NAME = "etsa_addlayer_myfiles_poc";
const STORE_KV = "kv";
const KEY_DOC = "library_doc";
const KEY_HANDLE = "linked_json_handle";
const KEY_USER = "etsa_myfiles_active_user";

function openDb(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(STORE_KV)) req.result.createObjectStore(STORE_KV); };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
}

async function idbGet<T>(key: string): Promise<T | null> {
    try {
        const db = await openDb();
        return await new Promise((resolve, reject) => {
            const tx = db.transaction(STORE_KV, "readonly");
            const req = tx.objectStore(STORE_KV).get(key);
            req.onsuccess = () => resolve((req.result as T) ?? null);
            req.onerror = () => reject(req.error);
        });
    } catch { return null; }
}

async function idbSet<T>(key: string, val: T): Promise<void> {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_KV, "readwrite");
        tx.objectStore(STORE_KV).put(val, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
    });
}

let linkedFileHandle: any = null;

async function getLinkedHandle(): Promise<any> {
    if (!linkedFileHandle) linkedFileHandle = await idbGet<any>(KEY_HANDLE);
    return linkedFileHandle;
}

export async function getLinkedJsonFileName(): Promise<string | null> {
    const h = await getLinkedHandle();
    return h?.name || null;
}

export async function readLibraryDocument(): Promise<MyFileLibraryDocument> {
    const doc = await idbGet<MyFileLibraryDocument>(KEY_DOC);
    if (doc?.records && Array.isArray(doc.records)) return doc;
    return { version: 1, records: [] };
}

async function syncHandleIfPermitted(doc: MyFileLibraryDocument): Promise<boolean> {
    const handle = await getLinkedHandle();
    if (!handle?.createWritable) return false;
    try {
        const perm = await handle.queryPermission?.({ mode: "readwrite" });
        if (perm !== "granted") return false;
        const writable = await handle.createWritable();
        await writable.write(JSON.stringify(doc, null, 2));
        await writable.close();
        return true;
    } catch { return false; }
}

async function writeLibraryDocument(doc: MyFileLibraryDocument): Promise<boolean> {
    await idbSet(KEY_DOC, doc);
    return syncHandleIfPermitted(doc);
}

export async function linkSaveJsonFileOnComputer(): Promise<{ fileName: string; synced: boolean }> {
    const picker = (window as any).showSaveFilePicker;
    if (typeof picker !== "function") throw new Error("Direct disk JSON linking requires Chrome or Edge. Use Export / Load JSON instead.");
    const handle = await picker({
        suggestedName: "my-files-library.json",
        types: [{ description: "My Files JSON Library", accept: { "application/json": [".json"] } }],
    });
    linkedFileHandle = handle;
    await idbSet(KEY_HANDLE, handle);
    const doc = await readLibraryDocument();
    const synced = await syncHandleIfPermitted(doc);
    return { fileName: handle.name || "my-files-library.json", synced };
}

export async function loadAndLinkJsonFileFromComputer(): Promise<{ fileName: string; importedCount: number }> {
    const picker = (window as any).showOpenFilePicker;
    if (typeof picker !== "function") throw new Error("Direct disk picker requires Chrome or Edge. Use the JSON file button instead.");
    const [handle] = await picker({ multiple: false, types: [{ description: "JSON Files", accept: { "application/json": [".json"] } }] });
    if (!handle) throw new Error("No JSON file selected.");
    const file: File = await handle.getFile();
    const count = await mergeLibraryFromJsonFile(file);
    linkedFileHandle = handle;
    await idbSet(KEY_HANDLE, handle);
    return { fileName: file.name, importedCount: count };
}

export async function mergeLibraryFromJsonFile(file: File): Promise<number> {
    const raw = JSON.parse(await file.text()) as Partial<MyFileLibraryDocument>;
    const incoming = Array.isArray(raw?.records) ? raw.records : [];
    const current = await readLibraryDocument();
    const map = new Map<string, MyFileRecord>();
    for (const r of current.records) map.set(r.id, r);
    for (const r of incoming) if (r?.id && r?.fileName && r?.payload) map.set(r.id, r);
    const merged: MyFileLibraryDocument = { version: 1, records: Array.from(map.values()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)) };
    await writeLibraryDocument(merged);
    return incoming.length;
}

export async function exportLibraryToJsonDownload(): Promise<void> {
    const doc = await readLibraryDocument();
    const blob = new Blob([JSON.stringify(doc, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "my-files-library.json";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
}

export function getActiveMyFilesUser(fallback = "dmolaei"): string {
    try { return window.localStorage.getItem(KEY_USER)?.trim() || fallback; } catch { return fallback; }
}

export function setActiveMyFilesUser(username: string): void {
    try { window.localStorage.setItem(KEY_USER, username.trim() || "dmolaei"); } catch { /* Ignore */ }
}

export const localJsonMyFilesProvider: MyFilesStorageProvider = {
    async listAccessibleRecords(currentUser: string): Promise<MyFileRecord[]> {
        const doc = await readLibraryDocument();
        const me = currentUser.trim().toLowerCase();
        return doc.records.filter(r => {
            if (r.owner.trim().toLowerCase() === me) return true;
            if (r.shareScope === "project") return true;
            if (r.shareScope === "colleagues") return r.sharedWith.some(u => u.trim().toLowerCase() === me);
            return false;
        });
    },
    async saveRecord(record: MyFileRecord): Promise<void> {
        const doc = await readLibraryDocument();
        const next = [record, ...doc.records.filter(r => r.id !== record.id)];
        await writeLibraryDocument({ version: 1, records: next });
    },
    async updateSharing(recordId: string, shareScope: MyFileShareScope, sharedWith: string[]): Promise<MyFileRecord | null> {
        const doc = await readLibraryDocument();
        let updated: MyFileRecord | null = null;
        const next = doc.records.map(r => {
            if (r.id !== recordId) return r;
            updated = { ...r, shareScope, sharedWith, updatedAt: new Date().toISOString() };
            return updated;
        });
        await writeLibraryDocument({ version: 1, records: next });
        return updated;
    },
    async deleteRecord(recordId: string): Promise<void> {
        const doc = await readLibraryDocument();
        await writeLibraryDocument({ version: 1, records: doc.records.filter(r => r.id !== recordId) });
    },
};
