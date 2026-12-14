import { Loader2 } from 'lucide-react'
import { Icon } from './Icon'

interface LoadingScreenProps {
  message?: string
}

export function LoadingScreen({ message = 'Loading...' }: LoadingScreenProps) {
  return (
    <div className="min-h-dvh bg-page flex items-center justify-center p-4">
      <div className="text-center">
        <Icon
          icon={Loader2}
          className="w-12 h-12 text-accent animate-spin mx-auto mb-4"
          aria-hidden={true}
        />
        <p className="text-slate-300 text-lg">{message}</p>
      </div>
    </div>
  )
}
