import { Link } from 'react-router-dom'

export default function RosterManagement() {
  return (
    <div className="min-h-dvh bg-page">
      <header className="bg-card/80 backdrop-blur-sm border-b border-border sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 py-4 sm:px-6 lg:px-8">
          <div className="flex items-center">
            <Link to="/admin" className="text-slate-300 hover:text-accent transition-colors mr-4 font-medium">
              ← Back
            </Link>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-50">
              Roster Management
            </h1>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 py-8 sm:px-6 lg:px-8">
        <div className="card text-center py-12">
          <svg
            className="w-16 h-16 mx-auto text-slate-500 mb-4"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"
            />
          </svg>
          <h2 className="text-2xl font-bold text-slate-50 mb-2">
            Roster Management Coming Soon
          </h2>
          <p className="text-slate-400 mb-6">
            Schedule shifts and assign guards to patrol rounds
          </p>
          <Link to="/admin" className="btn btn-primary">
            Back to Dashboard
          </Link>
        </div>
      </main>
    </div>
  )
}
