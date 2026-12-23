import { Link } from 'react-router-dom'

export default function NotFound() {
  return (
    <div className="min-h-dvh bg-page flex items-center justify-center p-6">
      <div className="card max-w-md w-full text-center space-y-4 py-10">
        <p className="text-5xl font-bold text-accent font-mono">404</p>
        <h1 className="text-2xl font-bold text-slate-50">Page Not Found</h1>
        <p className="text-sm text-slate-400">
          The page you requested does not exist or may have moved.
        </p>
        <div className="pt-2">
          <Link to="/" className="btn btn-primary inline-block">
            Go to Dashboard
          </Link>
        </div>
      </div>
    </div>
  )
}
