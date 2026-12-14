import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'

export default function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const { login } = useAuth()

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setLoading(true)

    try {
      // Generate device ID if not exists
      let deviceId = localStorage.getItem('device_id')
      if (!deviceId) {
        deviceId = `web-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`
        localStorage.setItem('device_id', deviceId)
      }

      await login({ email, password, device_id: deviceId })
    } catch (err: any) {
      console.error('Login error:', err)
      setError(err.response?.data?.error || 'Login failed. Please try again.')
      setLoading(false)
    }
  }

  const handleDemoLogin = async (role: 'admin' | 'guard') => {
    setError('')
    setLoading(true)

    try {
      // Generate device ID if not exists
      let deviceId = localStorage.getItem('device_id')
      if (!deviceId) {
        deviceId = `web-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`
        localStorage.setItem('device_id', deviceId)
      }

      const demoEmail = role === 'admin' ? 'admin@demo.com' : 'guard1@demo.com'
      const demoPassword = role === 'admin' ? 'Admin1234!' : 'Guard1234!'

      await login({ email: demoEmail, password: demoPassword, device_id: deviceId })
    } catch (err: any) {
      console.error('Demo login error:', err)
      setError(err.response?.data?.error || 'Demo login failed. Please ensure demo data is seeded.')
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center px-4 relative overflow-x-hidden overflow-y-auto">
      {/* Animated Background */}
      <div className="absolute inset-0 bg-gradient-to-br from-deep-navy via-slate-dark to-deep-navy"></div>

      {/* Floating Orbs */}
      <div className="absolute top-20 left-20 w-72 h-72 bg-cyber-blue/20 rounded-full blur-3xl animate-float pointer-events-none"></div>
      <div className="absolute bottom-20 right-20 w-96 h-96 bg-electric-purple/20 rounded-full blur-3xl animate-float pointer-events-none" style={{animationDelay: '1s'}}></div>
      <div className="absolute top-1/2 left-1/2 w-64 h-64 bg-neon-green/10 rounded-full blur-3xl animate-float pointer-events-none" style={{animationDelay: '2s'}}></div>

      <div className="max-w-md w-full relative z-50">
        {/* Logo and Title */}
        <div className="text-center mb-8 float-animation">
          <div className="inline-block p-5 bg-gradient-to-br from-cyber-blue/20 to-electric-purple/20 rounded-3xl mb-6 backdrop-blur-sm border border-cyan-500/30">
            <svg className="w-20 h-20 text-cyan-400 icon-glow" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
            </svg>
          </div>
          <h1 className="text-5xl font-bold mb-3">
            <span className="gradient-text">QR Patrol</span>
          </h1>
          <p className="text-cyan-300/80 text-lg font-medium">Premium Security Management</p>
        </div>

        {/* Login Card */}
        <div className="card-premium backdrop-blur-2xl">
          <div className="mb-6">
            <h2 className="text-3xl font-bold gradient-text mb-2">Welcome Back</h2>
            <p className="text-slate-400">Sign in to your account</p>
          </div>

          {error && (
            <div className="mb-6 p-4 bg-rose-500/10 border border-rose-500/50 text-rose-300 rounded-xl flex items-start backdrop-blur-sm animate-slide-in">
              <svg className="w-5 h-5 mr-3 mt-0.5 flex-shrink-0 icon-glow" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
              </svg>
              <span className="text-sm font-medium">{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label htmlFor="email" className="block text-sm font-semibold text-cyan-300 mb-2">
                Email Address
              </label>
              <input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="input"
                placeholder="your.email@example.com"
                required
                autoFocus
              />
            </div>

            <div>
              <label htmlFor="password" className="block text-sm font-semibold text-cyan-300 mb-2">
                Password
              </label>
              <input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="input"
                placeholder="Enter your password"
                required
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full btn btn-primary py-4 text-lg font-bold disabled:opacity-50 disabled:cursor-not-allowed relative overflow-hidden group"
            >
              {loading ? (
                <span className="flex items-center justify-center">
                  <div className="spinner rounded-full h-6 w-6 mr-3"></div>
                  Authenticating...
                </span>
              ) : (
                <>
                  <span className="relative z-10">Sign In</span>
                  <div className="absolute inset-0 bg-gradient-to-r from-cyan-400 to-blue-500 opacity-0 group-hover:opacity-100 transition-opacity duration-300"></div>
                </>
              )}
            </button>
          </form>

          {/* Divider */}
          <div className="relative my-8">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-slate-700"></div>
            </div>
            <div className="relative flex justify-center text-sm">
              <span className="px-4 bg-slate-800/60 text-slate-400 font-medium">New to the platform?</span>
            </div>
          </div>

          {/* Register Links */}
          <div className="space-y-3">
            <Link
              to="/register"
              className="w-full block text-center py-4 px-6 rounded-xl font-semibold text-cyan-400 border-2 border-cyan-500/50 hover:border-cyan-400 hover:bg-cyan-500/10 transition-all duration-300 group"
            >
              <span className="flex items-center justify-center">
                <svg className="w-5 h-5 mr-2 icon-glow" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z" />
                </svg>
                Register as Guard
              </span>
            </Link>
            <Link
              to="/admin/register"
              className="w-full block text-center py-4 px-6 rounded-xl font-semibold text-purple-400 border-2 border-purple-500/50 hover:border-purple-400 hover:bg-purple-500/10 transition-all duration-300 group"
            >
              <span className="flex items-center justify-center">
                <svg className="w-5 h-5 mr-2 icon-glow" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
                </svg>
                Register as Admin (First Time)
              </span>
            </Link>
          </div>

          {/* Demo Credentials */}
          <div className="mt-8 p-5 bg-gradient-to-br from-cyan-500/5 to-purple-500/5 rounded-xl border border-cyan-500/20 backdrop-blur-sm">
            <p className="text-xs font-bold text-cyan-400 mb-3 flex items-center uppercase tracking-wide">
              <svg className="w-4 h-4 mr-2" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z" clipRule="evenodd" />
              </svg>
              Quick Demo Access
            </p>
            <div className="space-y-2.5">
              <button
                onClick={() => handleDemoLogin('admin')}
                disabled={loading}
                className="w-full flex items-center justify-between p-3 bg-gradient-to-r from-cyan-500/20 to-blue-500/20 hover:from-cyan-500/30 hover:to-blue-500/30 border border-cyan-500/50 rounded-lg transition-all duration-300 disabled:opacity-50 disabled:cursor-not-allowed group"
              >
                <span className="text-sm text-cyan-300 font-semibold uppercase">Login as Admin</span>
                <svg className="w-5 h-5 text-cyan-400 group-hover:translate-x-1 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                </svg>
              </button>
              <button
                onClick={() => handleDemoLogin('guard')}
                disabled={loading}
                className="w-full flex items-center justify-between p-3 bg-gradient-to-r from-emerald-500/20 to-green-500/20 hover:from-emerald-500/30 hover:to-green-500/30 border border-emerald-500/50 rounded-lg transition-all duration-300 disabled:opacity-50 disabled:cursor-not-allowed group"
              >
                <span className="text-sm text-emerald-300 font-semibold uppercase">Login as Guard</span>
                <svg className="w-5 h-5 text-emerald-400 group-hover:translate-x-1 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                </svg>
              </button>
            </div>
            <p className="text-xs text-slate-500 mt-3 italic text-center">
              🚀 One-click demo login • Auto-seeds data if needed
            </p>
          </div>
        </div>

        {/* Footer */}
        <div className="text-center mt-8">
          <p className="text-cyan-300/60 text-sm font-medium flex items-center justify-center">
            <svg className="w-4 h-4 mr-2 icon-glow" fill="currentColor" viewBox="0 0 20 20">
              <path fillRule="evenodd" d="M5 9V7a5 5 0 0110 0v2a2 2 0 012 2v5a2 2 0 01-2 2H5a2 2 0 01-2-2v-5a2 2 0 012-2zm8-2v2H7V7a3 3 0 016 0z" clipRule="evenodd" />
            </svg>
            Enterprise-grade security for your organization
          </p>
        </div>
      </div>
    </div>
  )
}
