import { useEffect, useRef, useState } from 'react'
import { apiClient, refreshAccessToken } from '../api/client'

interface SSEEvent {
  type: string
  data: any
}

interface UseSSEOptions {
  onEvent?: (event: SSEEvent) => void
  onConnected?: () => void
  onError?: (error: Event) => void
  autoReconnect?: boolean
  reconnectDelay?: number
}

export function useSSE(options: UseSSEOptions = {}) {
  const {
    onEvent,
    onConnected,
    onError,
    autoReconnect = true,
    reconnectDelay = 3000
  } = options

  const [isConnected, setIsConnected] = useState(false)
  const [clientId, setClientId] = useState<string | null>(null)
  const eventSourceRef = useRef<EventSource | null>(null)
  const reconnectTimeoutRef = useRef<number | null>(null)
  const shouldConnectRef = useRef(true)

  const connect = async () => {
    if (!shouldConnectRef.current) return

    try {
      // Get the JWT token (matches the key used in api/client.ts)
      const token = localStorage.getItem('access_token')
      if (!token) {
        console.warn('No auth token available for SSE')
        return
      }

      // Parse the base URL
      const baseURL = (apiClient.defaults.baseURL || '/api').replace(/\/$/, '')
      const sseUrl = `${baseURL}/events?token=${encodeURIComponent(token)}`

      // Close existing connection
      if (eventSourceRef.current) {
        eventSourceRef.current.close()
      }

      const eventSource = new EventSource(sseUrl)
      eventSourceRef.current = eventSource

      // Handle connection
      eventSource.addEventListener('connected', (e) => {
        const data = JSON.parse(e.data)
        setClientId(data.client_id)
        setIsConnected(true)
        onConnected?.()
        console.log('SSE connected:', data.client_id)
      })

      // Handle scan events
      eventSource.addEventListener('scan', (e) => {
        const data = JSON.parse(e.data)
        onEvent?.({ type: 'scan', data })
      })

      eventSource.addEventListener('scan_recorded', (e) => {
        const data = JSON.parse(e.data)
        onEvent?.({ type: 'scan_recorded', data })
      })

      // Handle round events
      eventSource.addEventListener('round_started', (e) => {
        const data = JSON.parse(e.data)
        onEvent?.({ type: 'round_started', data })
      })

      eventSource.addEventListener('round_ended', (e) => {
        const data = JSON.parse(e.data)
        onEvent?.({ type: 'round_ended', data })
      })

      eventSource.addEventListener('incident_reported', (e) => {
        const data = JSON.parse(e.data)
        onEvent?.({ type: 'incident_reported', data })
      })

      eventSource.addEventListener('incident_updated', (e) => {
        const data = JSON.parse(e.data)
        onEvent?.({ type: 'incident_updated', data })
      })

      // Handle errors
      eventSource.onerror = (error) => {
        console.error('SSE error:', error)
        setIsConnected(false)
        onError?.(error)
        eventSource.close()

        // Auto-reconnect (refresh token first in case access_token expired)
        if (autoReconnect && shouldConnectRef.current) {
          if (reconnectTimeoutRef.current) {
            window.clearTimeout(reconnectTimeoutRef.current)
          }
          reconnectTimeoutRef.current = window.setTimeout(async () => {
            console.log('SSE reconnecting...')
            try {
              await refreshAccessToken()
            } catch {
              // Keep existing token if refresh unavailable
            }
            connect()
          }, reconnectDelay)
        }
      }

      // Handle close
      eventSource.addEventListener('error', () => {
        if (eventSource.readyState === EventSource.CLOSED) {
          console.log('SSE connection closed')
          setIsConnected(false)
        }
      })

    } catch (error) {
      console.error('Failed to connect to SSE:', error)
      setIsConnected(false)

      // Auto-reconnect
      if (autoReconnect && shouldConnectRef.current) {
        if (reconnectTimeoutRef.current) {
          window.clearTimeout(reconnectTimeoutRef.current)
        }
        reconnectTimeoutRef.current = window.setTimeout(() => {
          connect()
        }, reconnectDelay)
      }
    }
  }

  const disconnect = () => {
    shouldConnectRef.current = false

    if (reconnectTimeoutRef.current) {
      clearTimeout(reconnectTimeoutRef.current)
      reconnectTimeoutRef.current = null
    }

    if (eventSourceRef.current) {
      eventSourceRef.current.close()
      eventSourceRef.current = null
    }

    setIsConnected(false)
    setClientId(null)
  }

  useEffect(() => {
    shouldConnectRef.current = true
    connect()

    return () => {
      disconnect()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return {
    isConnected,
    clientId,
    reconnect: connect,
    disconnect
  }
}
