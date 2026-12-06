import type { ExtraType, WicketType } from "../scoring/engine";
import type { MatchScorecardSnapshot } from "../scoring/service";

export interface QueuedDeliveryItem {
  idempotencyKey: string;
  matchId: string;
  inningsId: string;
  expectedSequenceNumber: number;
  strikerId: string;
  nonStrikerId: string;
  bowlerId: string;
  runsBatter: number;
  extraType: ExtraType;
  runsExtras: number;
  isWicket: boolean;
  wicketType: WicketType;
  dismissedPlayerId: string | null;
  fielderId: string | null;
  nextBatterId: string | null;
  shotZone?: string | null;
  noBallReason?: string | null;
  clientRecordedAt: string;
}

export interface OfflineOutboxAdapter {
  enqueueDelivery(item: QueuedDeliveryItem): Promise<void>;
  listPendingDeliveries(matchId: string): Promise<QueuedDeliveryItem[]>;
  removeDelivery(idempotencyKey: string): Promise<void>;
  replaceDeliveriesForMatch(matchId: string, items: QueuedDeliveryItem[]): Promise<void>;
  saveSnapshot(matchId: string, snapshot: MatchScorecardSnapshot): Promise<void>;
  loadSnapshot(matchId: string): Promise<MatchScorecardSnapshot | null>;
}

const DB_NAME = "cricintel_offline_db";
const DB_VERSION = 1;
const STORE_OUTBOX = "pending_deliveries";
const STORE_SNAPSHOTS = "cached_snapshots";

function openOfflineDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB is not available in this environment"));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_OUTBOX)) {
        const outbox = db.createObjectStore(STORE_OUTBOX, { keyPath: "idempotencyKey" });
        outbox.createIndex("by_match", "matchId", { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_SNAPSHOTS)) {
        db.createObjectStore(STORE_SNAPSHOTS, { keyPath: "matchId" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Failed to open IndexedDB"));
  });
}

export function createIndexedDbOutbox(): OfflineOutboxAdapter {
  return {
    async enqueueDelivery(item) {
      const db = await openOfflineDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_OUTBOX, "readwrite");
        tx.objectStore(STORE_OUTBOX).put(item);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error("Failed to enqueue ball"));
      });
      db.close();
    },

    async listPendingDeliveries(matchId) {
      const db = await openOfflineDb();
      const rows = await new Promise<QueuedDeliveryItem[]>((resolve, reject) => {
        const tx = db.transaction(STORE_OUTBOX, "readonly");
        const index = tx.objectStore(STORE_OUTBOX).index("by_match");
        const req = index.getAll(matchId);
        req.onsuccess = () => resolve((req.result as QueuedDeliveryItem[]) ?? []);
        req.onerror = () => reject(req.error ?? new Error("Failed to read outbox"));
      });
      db.close();
      return rows.sort((a, b) => a.expectedSequenceNumber - b.expectedSequenceNumber);
    },

    async removeDelivery(idempotencyKey) {
      const db = await openOfflineDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_OUTBOX, "readwrite");
        tx.objectStore(STORE_OUTBOX).delete(idempotencyKey);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error("Failed to delete queued ball"));
      });
      db.close();
    },

    async replaceDeliveriesForMatch(matchId, items) {
      const db = await openOfflineDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_OUTBOX, "readwrite");
        const store = tx.objectStore(STORE_OUTBOX);
        const index = store.index("by_match");
        const cursorReq = index.openCursor(matchId);
        cursorReq.onsuccess = () => {
          const cursor = cursorReq.result;
          if (cursor) {
            cursor.delete();
            cursor.continue();
          } else {
            for (const item of items) {
              store.put(item);
            }
          }
        };
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error("Failed to replace match outbox"));
      });
      db.close();
    },

    async saveSnapshot(matchId, snapshot) {
      const db = await openOfflineDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_SNAPSHOTS, "readwrite");
        tx.objectStore(STORE_SNAPSHOTS).put({
          matchId,
          snapshot,
          savedAt: new Date().toISOString(),
        });
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error("Failed to cache snapshot"));
      });
      db.close();
    },

    async loadSnapshot(matchId) {
      const db = await openOfflineDb();
      const record = await new Promise<{ snapshot: MatchScorecardSnapshot } | undefined>(
        (resolve, reject) => {
          const tx = db.transaction(STORE_SNAPSHOTS, "readonly");
          const req = tx.objectStore(STORE_SNAPSHOTS).get(matchId);
          req.onsuccess = () =>
            resolve(req.result as { snapshot: MatchScorecardSnapshot } | undefined);
          req.onerror = () => reject(req.error ?? new Error("Failed to load snapshot"));
        },
      );
      db.close();
      return record?.snapshot ?? null;
    },
  };
}

export function createMemoryOutbox(): OfflineOutboxAdapter {
  const queue = new Map<string, QueuedDeliveryItem>();
  const snapshots = new Map<string, MatchScorecardSnapshot>();

  return {
    async enqueueDelivery(item) {
      queue.set(item.idempotencyKey, item);
    },
    async listPendingDeliveries(matchId) {
      return Array.from(queue.values())
        .filter((i) => i.matchId === matchId)
        .sort((a, b) => a.expectedSequenceNumber - b.expectedSequenceNumber);
    },
    async removeDelivery(idempotencyKey) {
      queue.delete(idempotencyKey);
    },
    async replaceDeliveriesForMatch(matchId, items) {
      for (const [k, v] of queue.entries()) {
        if (v.matchId === matchId) queue.delete(k);
      }
      for (const item of items) {
        queue.set(item.idempotencyKey, item);
      }
    },
    async saveSnapshot(matchId, snapshot) {
      snapshots.set(matchId, snapshot);
    },
    async loadSnapshot(matchId) {
      return snapshots.get(matchId) ?? null;
    },
  };
}
