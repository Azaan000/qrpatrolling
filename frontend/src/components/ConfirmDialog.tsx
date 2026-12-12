interface ConfirmDialogProps {
  isOpen: boolean
  onClose: () => void
  onConfirm: () => void
  title: string
  message: string
  confirmText?: string
  cancelText?: string
  type?: 'danger' | 'warning' | 'success' | 'info'
  isLoading?: boolean
}

export default function ConfirmDialog({
  isOpen,
  onClose,
  onConfirm,
  title,
  message,
  confirmText = 'Confirm',
  cancelText = 'Cancel',
  type = 'warning',
  isLoading = false,
}: ConfirmDialogProps) {
  if (!isOpen) return null

  const typeStyles = {
    danger: {
      bgGradient: 'from-rose-500/20 to-red-500/20',
      iconColor: 'text-rose-400',
      buttonClass: 'btn-danger',
      icon: (
        <svg className="w-16 h-16" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
        </svg>
      ),
    },
    warning: {
      bgGradient: 'from-amber-500/20 to-orange-500/20',
      iconColor: 'text-amber-400',
      buttonClass: 'btn-primary',
      icon: (
        <svg className="w-16 h-16" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
        </svg>
      ),
    },
    success: {
      bgGradient: 'from-emerald-500/20 to-green-500/20',
      iconColor: 'text-emerald-400',
      buttonClass: 'btn-success',
      icon: (
        <svg className="w-16 h-16" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
      ),
    },
    info: {
      bgGradient: 'from-cyan-500/20 to-blue-500/20',
      iconColor: 'text-cyan-400',
      buttonClass: 'btn-primary',
      icon: (
        <svg className="w-16 h-16" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
      ),
    },
  }

  const style = typeStyles[type]

  return (
    <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="card-premium max-w-md w-full animate-slide-in">
        <div className="text-center mb-6">
          <div className={`inline-block p-5 rounded-full mb-4 bg-gradient-to-br ${style.bgGradient} ${type === 'success' ? 'icon-glow' : ''}`}>
            <div className={style.iconColor}>
              {style.icon}
            </div>
          </div>
          <h3 className="text-2xl font-bold text-white mb-3">
            {title}
          </h3>
          <p className="text-slate-300 leading-relaxed whitespace-pre-line">
            {message}
          </p>
        </div>

        <div className="flex gap-3">
          <button
            onClick={onClose}
            className="btn btn-secondary flex-1 py-3"
            disabled={isLoading}
          >
            {cancelText}
          </button>
          <button
            onClick={onConfirm}
            disabled={isLoading}
            className={`flex-1 py-3 btn ${style.buttonClass}`}
          >
            {isLoading ? (
              <span className="flex items-center justify-center">
                <div className="spinner rounded-full h-5 w-5 mr-2"></div>
                Processing...
              </span>
            ) : (
              confirmText
            )}
          </button>
        </div>
      </div>
    </div>
  )
}
