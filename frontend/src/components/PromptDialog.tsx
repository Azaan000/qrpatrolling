import { useState, useEffect } from 'react'

interface PromptDialogProps {
  isOpen: boolean
  title: string
  message?: string
  placeholder?: string
  defaultValue?: string
  required?: boolean
  confirmText?: string
  cancelText?: string
  onConfirm: (value: string) => void
  onClose: () => void
}

export default function PromptDialog({
  isOpen,
  title,
  message,
  placeholder = '',
  defaultValue = '',
  required = false,
  confirmText = 'Confirm',
  cancelText = 'Cancel',
  onConfirm,
  onClose,
}: PromptDialogProps) {
  const [value, setValue] = useState(defaultValue)

  useEffect(() => {
    if (isOpen) setValue(defaultValue)
  }, [isOpen, defaultValue])

  if (!isOpen) return null

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (required && !value.trim()) return
    onConfirm(value.trim())
  }

  return (
    <div className="fixed inset-0 bg-black/75 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="bg-card border border-border rounded-xl p-6 max-w-md w-full shadow-2xl">
        <h3 className="text-lg font-bold text-slate-50 mb-1">{title}</h3>
        {message && <p className="text-sm text-slate-400 mb-4">{message}</p>}
        <form onSubmit={handleSubmit} className="space-y-4">
          <input
            type="text"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder={placeholder}
            className="input w-full"
            autoFocus
            required={required}
          />
          <div className="flex gap-3 justify-end">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-slate-700 hover:bg-slate-600 text-slate-200 rounded-lg text-sm font-medium"
            >
              {cancelText}
            </button>
            <button
              type="submit"
              className="px-4 py-2 bg-accent hover:bg-accent/90 text-page rounded-lg text-sm font-semibold"
            >
              {confirmText}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
