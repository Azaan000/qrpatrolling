import { AlertCircle } from 'lucide-react'
import { Icon } from './Icon'

interface ErrorStateProps {
  title?: string
  message?: string
  onRetry?: () => void
}

export function ErrorState({
  title = 'Something went wrong',
  message = 'An error occurred while loading the data.',
  onRetry
}: ErrorStateProps) {
  return (
    <div className="min-h-dvh bg-page flex items-center justify-center p-4">
      <div className="text-center max-w-md">
        <Icon
          icon={AlertCircle}
          className="w-16 h-16 text-danger mx-auto mb-4"
          aria-hidden={true}
        />
        <h2 className="text-2xl font-bold text-slate-50 mb-2">{title}</h2>
        <p className="text-slate-400 mb-6">{message}</p>
        {onRetry && (
          <button onClick={onRetry} className="btn btn-primary">
            Try Again
          </button>
        )}
      </div>
    </div>
  )
}
