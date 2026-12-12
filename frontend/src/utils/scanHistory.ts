interface ScanHistory {
  id: string
  checkpointId: number
  checkpointName: string
  qrCode: string
  timestamp: string
  roundId: number
}

const HISTORY_KEY = 'patrol_scan_history'
const MAX_HISTORY_SIZE = 50

export class ScanHistoryManager {
  private history: ScanHistory[] = []

  constructor() {
    this.loadHistory()
  }

  private loadHistory() {
    try {
      const stored = localStorage.getItem(HISTORY_KEY)
      if (stored) {
        this.history = JSON.parse(stored)
      }
    } catch (error) {
      console.error('Failed to load scan history:', error)
      this.history = []
    }
  }

  private saveHistory() {
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(this.history))
    } catch (error) {
      console.error('Failed to save scan history:', error)
    }
  }

  addScan(checkpointId: number, checkpointName: string, qrCode: string, roundId: number) {
    const scan: ScanHistory = {
      id: `history_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      checkpointId,
      checkpointName,
      qrCode,
      timestamp: new Date().toISOString(),
      roundId
    }

    // Add to beginning of array
    this.history.unshift(scan)

    // Keep only last MAX_HISTORY_SIZE entries
    if (this.history.length > MAX_HISTORY_SIZE) {
      this.history = this.history.slice(0, MAX_HISTORY_SIZE)
    }

    this.saveHistory()
  }

  getHistory(limit: number = 10): ScanHistory[] {
    return this.history.slice(0, limit)
  }

  getRecentForRound(roundId: number, limit: number = 5): ScanHistory[] {
    return this.history
      .filter(s => s.roundId === roundId)
      .slice(0, limit)
  }

  clearHistory() {
    this.history = []
    this.saveHistory()
  }

  isEmpty(): boolean {
    return this.history.length === 0
  }
}

export const scanHistory = new ScanHistoryManager()
