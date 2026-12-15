export interface QueuedScan {
  id: string
  roundId: number
  qrCode: string
  idempotencyKey: string
  latitude?: number
  longitude?: number
  notes?: string
  timestamp: string
  retries: number
}

const QUEUE_KEY = 'patrol_scan_queue'
const MAX_RETRIES = 3

export class OfflineScanQueue {
  private queue: QueuedScan[] = []

  constructor() {
    this.loadQueue()
  }

  private loadQueue() {
    try {
      const stored = localStorage.getItem(QUEUE_KEY)
      if (stored) {
        this.queue = JSON.parse(stored)
      }
    } catch (error) {
      console.error('Failed to load scan queue:', error)
      this.queue = []
    }
  }

  private saveQueue() {
    try {
      localStorage.setItem(QUEUE_KEY, JSON.stringify(this.queue))
    } catch (error) {
      console.error('Failed to save scan queue:', error)
    }
  }

  addScan(roundId: number, qrCode: string, location?: { latitude: number; longitude: number }, notes?: string, idempotencyKey?: string): string {
    const scan: QueuedScan = {
      id: `scan_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      roundId,
      qrCode,
      idempotencyKey: idempotencyKey || `${Date.now()}_${Math.random().toString(36).slice(2, 11)}`,
      latitude: location?.latitude,
      longitude: location?.longitude,
      notes,
      timestamp: new Date().toISOString(),
      retries: 0
    }

    this.queue.push(scan)
    this.saveQueue()

    return scan.id
  }

  getQueue(): QueuedScan[] {
    return [...this.queue]
  }

  getQueueCount(): number {
    return this.queue.length
  }

  removeScan(id: string) {
    this.queue = this.queue.filter(s => s.id !== id)
    this.saveQueue()
  }

  incrementRetry(id: string): boolean {
    const scan = this.queue.find(s => s.id === id)
    if (!scan) return false

    scan.retries++

    if (scan.retries >= MAX_RETRIES) {
      // Remove from queue after max retries
      this.removeScan(id)
      return false
    }

    this.saveQueue()
    return true
  }

  clearQueue() {
    this.queue = []
    this.saveQueue()
  }

  isEmpty(): boolean {
    return this.queue.length === 0
  }
}

export const scanQueue = new OfflineScanQueue()
