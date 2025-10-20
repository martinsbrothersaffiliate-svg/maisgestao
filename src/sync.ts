// src/sync.ts
import PouchDB from "pouchdb-browser";

/**
 * === CONFIG REMOTA (preencha quando tiver seu CouchDB/Cloudant) ===
 * Formato: https://USUARIO:SENHA@HOST/NOME_DA_BASE
 * Ex.:    https://admin:123456@meu-couch.example.com/crm-obras
 */
const REMOTE_URL = ""; // deixe vazio por enquanto (funciona local/offline)

type SyncStatus = "idle" | "syncing" | "online" | "offline" | "error";

let status: SyncStatus = "idle";
let listeners: Array<(s: SyncStatus) => void> = [];

export function onSyncStatus(cb: (s: SyncStatus) => void) {
  listeners.push(cb);
  cb(status);
  return () => (listeners = listeners.filter((f) => f !== cb));
}
function setStatus(s: SyncStatus) {
  status = s;
  listeners.forEach((f) => f(s));
}

/** Banco local (IndexedDB via PouchDB). */
const db = new PouchDB("crm-obras");

/** Opcional: banco remoto (quando REMOTE_URL for preenchida). */
const remote = REMOTE_URL ? new PouchDB(REMOTE_URL) : null;

/** Chaves do localStorage que queremos espelhar no DB. */
let mirroredKeys: string[] = [];
export function registerLSKeys(keys: string[]) {
  mirroredKeys = keys;
}

/** Escreve/atualiza um "singleton" (1 doc por chave) no DB local */
async function putSingleton(key: string, value: any) {
  const _id = key; // usamos a própria chave como _id
  try {
    const existing = await db.get(_id);
    await db.put({ ...existing, value, _id, updatedAt: Date.now(), type: "ls" });
  } catch (err: any) {
    if (err?.status === 404) {
      await db.put({ _id, value, updatedAt: Date.now(), type: "ls" });
    } else {
      throw err;
    }
  }
}

/** Carrega do DB local para o localStorage na inicialização. */
export async function hydrateLocalStorageFromDB() {
  const all = await db.allDocs({ include_docs: true });
  for (const r of all.rows) {
    const doc: any = r.doc;
    if (!doc || !doc._id || doc.value === undefined) continue;
    // só hidrata se for uma das chaves registradas (quando houver lista)
    if (mirroredKeys.length && !mirroredKeys.includes(doc._id)) continue;
    localStorage.setItem(doc._id, JSON.stringify(doc.value));
  }
}

/** Fila para não saturar o DB em chamadas rápidas ao save(...) */
type QItem = { key: string; value: any };
const queue: QItem[] = [];
let queueRunning = false;

export function enqueueWrite(key: string, value: any) {
  queue.push({ key, value });
  if (!queueRunning) runQueue();
}
async function runQueue() {
  queueRunning = true;
  while (queue.length) {
    const { key, value } = queue.shift()!;
    try {
      await putSingleton(key, value);
    } catch (e) {
      // mantém offline mesmo com erro
      console.warn("sync write error", e);
    }
    // pequena pausa para respirar
    await new Promise((r) => setTimeout(r, 60));
  }
  queueRunning = false;
}

/** Salva no localStorage e espelha no DB local (e depois ao remoto) */
export function mirrorSave(key: string, value: any) {
  localStorage.setItem(key, JSON.stringify(value));
  enqueueWrite(key, value);
}

/** Inicializa a sincronização contínua local <-> remoto (se houver REMOTE_URL) */
export function initSync() {
  hydrateLocalStorageFromDB().catch(console.error);

  if (!remote) {
    setStatus("offline"); // sem remoto configurado, mas o app continua 100% funcional localmente
    return;
  }

  setStatus("syncing");

  // bidirecional, vivo e com retry
  PouchDB.sync(db, remote, { live: true, retry: true })
    .on("change", (_info: any) => {
      setStatus("online");
      // quando chegar algo novo do servidor, re-hidrata as chaves espelhadas
      hydrateLocalStorageFromDB().catch(console.error);
    })
    .on("paused", (_err: any) => {
      // paused acontece tanto por estar up-to-date quanto por offline
      // não vamos mudar para 'offline' aqui para não oscilar muito
    })
    .on("active", (_info: any) => setStatus("syncing"))
    .on("denied", (_err: any) => setStatus("error"))
    .on("error", (_err: any) => setStatus("offline"));
}

/** Componente simples para mostrar o status (use se quiser). */
export function SyncBadge() {
  const [s, setS] = useState<SyncStatus>("idle");
  // hook inline para não precisar importar React aqui
  // (o StackBlitz lida bem com isso num arquivo .ts)
  // @ts-ignore
  const React = (window as any).React as typeof import("react");
  const { useEffect, useState } = React;
  useEffect(() => onSyncStatus(setS), []);
  const color =
    s === "online" ? "bg-green-500" :
    s === "syncing" ? "bg-yellow-500" :
    s === "offline" ? "bg-gray-400" : "bg-gray-300";
  return React.createElement(
    "span",
    { className: `inline-flex items-center gap-1 text-[11px] px-2 py-[2px] rounded-full text-white ${color}` },
    "Sync:", " ", s
  );
}
