/**
 * Offline scan queue for Progressive Web App
 * Stores scans in IndexedDB when offline and syncs when online
 */

// IndexedDB setup
const DB_NAME = 'qr_patrol_offline';
const DB_VERSION = 1;
const STORE_NAME = 'pending_scans';

interface PendingScan {
  id: string;
  checkpoint_id: number;
  token: string;
  nonce: string;
  client_time: string;
  idempotency_key: string;
  created_at: string;
  retry_count: number;
}

class OfflineScanQueue {
  private db: IDBDatabase | null = null;

  async init(): Promise<void> {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        this.db = request.result;
        resolve();
      };

      request.onupgradeneeded = (event) => {
        const db = (event.target as IDBOpenDBRequest).result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
          store.createIndex('created_at', 'created_at', { unique: false });
        }
      };
    });
  }

  async addScan(scan: Omit<PendingScan, 'id' | 'created_at' | 'retry_count'>): Promise<string> {
    if (!this.db) await this.init();

    const pendingScan: PendingScan = {
      ...scan,
      id: `offline_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      created_at: new Date().toISOString(),
      retry_count: 0
    };

    return new Promise((resolve, reject) => {
      const transaction = this.db!.transaction([STORE_NAME], 'readwrite');
      const store = transaction.objectStore(STORE_NAME);
      const request = store.add(pendingScan);

      request.onsuccess = () => resolve(pendingScan.id);
      request.onerror = () => reject(request.error);
    });
  }

  async getPendingScans(): Promise<PendingScan[]> {
    if (!this.db) await this.init();

    return new Promise((resolve, reject) => {
      const transaction = this.db!.transaction([STORE_NAME], 'readonly');
      const store = transaction.objectStore(STORE_NAME);
      const request = store.getAll();

      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async removeScan(id: string): Promise<void> {
    if (!this.db) await this.init();

    return new Promise((resolve, reject) => {
      const transaction = this.db!.transaction([STORE_NAME], 'readwrite');
      const store = transaction.objectStore(STORE_NAME);
      const request = store.delete(id);

      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  }

  async incrementRetryCount(id: string): Promise<void> {
    if (!this.db) await this.init();

    return new Promise((resolve, reject) => {
      const transaction = this.db!.transaction([STORE_NAME], 'readwrite');
      const store = transaction.objectStore(STORE_NAME);
      const getRequest = store.get(id);

      getRequest.onsuccess = () => {
        const scan = getRequest.result;
        if (scan) {
          scan.retry_count += 1;
          const putRequest = store.put(scan);
          putRequest.onsuccess = () => resolve();
          putRequest.onerror = () => reject(putRequest.error);
        } else {
          resolve();
        }
      };
      getRequest.onerror = () => reject(getRequest.error);
    });
  }

  async getCount(): Promise<number> {
    if (!this.db) await this.init();

    return new Promise((resolve, reject) => {
      const transaction = this.db!.transaction([STORE_NAME], 'readonly');
      const store = transaction.objectStore(STORE_NAME);
      const request = store.count();

      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async clearAll(): Promise<void> {
    if (!this.db) await this.init();

    return new Promise((resolve, reject) => {
      const transaction = this.db!.transaction([STORE_NAME], 'readwrite');
      const store = transaction.objectStore(STORE_NAME);
      const request = store.clear();

      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  }
}

export const offlineScanQueue = new OfflineScanQueue();

// Sync manager
export class SyncManager {
  private syncing = false;
  private syncCallbacks: Array<(success: boolean, error?: string) => void> = [];

  constructor(private apiClient: any) {
    this.setupOnlineListener();
  }

  private setupOnlineListener() {
    window.addEventListener('online', () => {
      console.log('Connection restored, syncing offline scans...');
      this.sync();
    });
  }

  async sync(): Promise<{ success: number; failed: number; errors: string[] }> {
    if (this.syncing) {
      console.log('Sync already in progress');
      return { success: 0, failed: 0, errors: ['Sync already in progress'] };
    }

    this.syncing = true;
    const results = { success: 0, failed: 0, errors: [] as string[] };

    try {
      const pendingScans = await offlineScanQueue.getPendingScans();
      console.log(`Syncing ${pendingScans.length} pending scans`);

      // Sort by created_at to maintain order
      pendingScans.sort((a, b) =>
        new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
      );

      for (const scan of pendingScans) {
        try {
          // Attempt to send scan
          await this.apiClient.post('/rounds/scan', {
            checkpoint_id: scan.checkpoint_id,
            token: scan.token,
            nonce: scan.nonce,
            client_time: scan.client_time,
            idempotency_key: scan.idempotency_key,
            synced_late: true
          });

          // Success - remove from queue
          await offlineScanQueue.removeScan(scan.id);
          results.success++;
          console.log(`Synced scan ${scan.id}`);

        } catch (error: any) {
          // Failed - increment retry count
          await offlineScanQueue.incrementRetryCount(scan.id);
          results.failed++;

          const errorMsg = error.response?.data?.error || error.message || 'Unknown error';
          results.errors.push(`Scan ${scan.checkpoint_id}: ${errorMsg}`);

          console.error(`Failed to sync scan ${scan.id}:`, errorMsg);

          // If too many retries, remove it
          if (scan.retry_count >= 5) {
            await offlineScanQueue.removeScan(scan.id);
            console.log(`Removed scan ${scan.id} after ${scan.retry_count} retries`);
          }
        }
      }

    } catch (error: any) {
      console.error('Sync error:', error);
      results.errors.push(error.message || 'Sync failed');
    } finally {
      this.syncing = false;
    }

    // Notify callbacks
    this.syncCallbacks.forEach(cb => cb(results.failed === 0, results.errors[0]));
    this.syncCallbacks = [];

    return results;
  }

  onSyncComplete(callback: (success: boolean, error?: string) => void) {
    this.syncCallbacks.push(callback);
  }

  isSyncing(): boolean {
    return this.syncing;
  }
}

// Hook for React components
import { useState, useEffect } from 'react';

export function useOfflineSync(apiClient: any) {
  const [pendingCount, setPendingCount] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [isOnline, setIsOnline] = useState(navigator.onLine);

  const syncManager = new SyncManager(apiClient);

  useEffect(() => {
    const updateCount = async () => {
      const count = await offlineScanQueue.getCount();
      setPendingCount(count);
    };

    updateCount();
    const interval = setInterval(updateCount, 2000);

    const handleOnline = () => {
      setIsOnline(true);
      updateCount();
    };

    const handleOffline = () => {
      setIsOnline(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      clearInterval(interval);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const manualSync = async () => {
    setSyncing(true);
    const results = await syncManager.sync();
    setSyncing(false);
    const count = await offlineScanQueue.getCount();
    setPendingCount(count);
    return results;
  };

  return {
    pendingCount,
    syncing,
    isOnline,
    manualSync
  };
}
