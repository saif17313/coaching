"use client";
/** Question bank kept in the browser (IndexedDB). It stays on this device and browser; only answer keys and the printed PDF go to the server. */
import type { BankItem } from "./types";

const DB = "shifats-tale-question-bank";
const STORE = "items";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: "id" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  return open().then(
    (db) =>
      new Promise((resolve, reject) => {
        const t = db.transaction(STORE, mode);
        const s = t.objectStore(STORE);
        const r = fn(s);
        t.oncomplete = () => resolve(r ? (r as IDBRequest<T>).result : undefined);
        t.onerror = () => reject(t.error);
      }),
  );
}

export async function listItems(): Promise<BankItem[]> {
  const all = (await tx<BankItem[]>("readonly", (s) => s.getAll())) || [];
  return all.sort((a, b) => a.createdAt - b.createdAt);
}

export async function saveItems(items: BankItem[]): Promise<void> {
  await tx("readwrite", (s) => {
    items.forEach((it) => s.put(it));
  });
}

export async function deleteItems(ids: string[]): Promise<void> {
  await tx("readwrite", (s) => {
    ids.forEach((id) => s.delete(id));
  });
}
