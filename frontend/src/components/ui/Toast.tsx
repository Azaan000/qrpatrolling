import { useEffect, useState } from 'react'
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react'

type ToastType = 'success' | 'error' | 'info'

interface ToastItem {
  id: number
  message: string
  type: ToastType
}

type Listener = (item: ToastItem) => void
const listeners = new Set<Listener>()
let nextId = 1

function emit(message: string, type: ToastType) {
  const item: ToastItem = { id: nextId++, message, type }
  listeners.forEach((fn) => fn(item))
}

// eslint-disable-next-line react-refresh/only-export-components
export const toast = {
  success: (message: string) => emit(message, 'success'),
  error: (message: string) => emit(message, 'error'),
  info: (message: string) => emit(message, 'info'),
}

export function ToastContainer() {
  const [items, setItems] = useState<ToastItem[]>([])

  useEffect(() => {
    const handler: Listener = (item) => {
      setItems((prev) => [...prev, item])
      setTimeout(() => {
        setItems((prev) => prev.filter((x) => x.id !== item.id))
      }, 4000)
    }
    listeners.add(handler)
    return () => {
      listeners.delete(handler)
    }
  }, [])

  if (items.length === 0) return null

  return (
    <div className="fixed top-4 right-4 z-[100] flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0">
      {items.map((item) => {
        const styles =
          item.type === 'success'
            ? 'bg-emerald-950/95 border-emerald-500/60 text-emerald-100'
            : item.type === 'error'
            ? 'bg-rose-950/95 border-rose-500/60 text-rose-100'
            : 'bg-slate-900/95 border-cyan-500/60 text-slate-100'
        const Icon =
          item.type === 'success'
            ? CheckCircle2
            : item.type === 'error'
            ? AlertCircle
            : Info
        return (
          <div
            key={item.id}
            className={`pointer-events-auto flex items-start gap-3 px-4 py-3 rounded-xl border shadow-2xl backdrop-blur-md ${styles}`}
          >
            <Icon className="w-5 h-5 shrink-0 mt-0.5" />
            <p className="text-sm font-medium flex-1 break-words">{item.message}</p>
            <button
              type="button"
              onClick={() => setItems((prev) => prev.filter((x) => x.id !== item.id))}
              className="opacity-70 hover:opacity-100 shrink-0"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )
      })}
    </div>
  )
}
