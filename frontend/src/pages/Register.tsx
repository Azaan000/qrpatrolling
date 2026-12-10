import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { apiClient } from '../api/client'

export default function Register() {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [inviteCode, setInviteCode] = useState('')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState(false)
  const [loading, setLoading] = useState(false)
  const navigate = useNavigate()

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    console.log('Register form submitted')
    setError('')
    setLoading(true)

    // Validation
    if (password !== confirmPassword) {
      setError('Passwords do not match')
      setLoading(false)
      return
    }

    if (password.length < 8) {
      setError('Password must be at least 8 characters')
      setLoading(false)
      return
    }

    try {
      const response = await apiClient.post('/auth/register', {
        name,
        email,
        phone,
        password,
        invite_code: inviteCode || undefined,
      })

      const data = response.data

      // If user is approved (first user becomes admin), redirect to login
      if (data.user?.status === 'approved') {
        setSuccess(true)
        setTimeout(() => {
          navigate('/login')
        }, 2000)
      } else {
        // Account pending approval
        setSuccess(true)
      }
    } catch (err: any) {
      setError(err.response?.data?.error || 'Registration failed. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  if (success) {
    return (
      <div className="min-h-screen flex items-center justify-center px-4 relative overflow-hidden">
        {/* Animated Background */}
        <div className="absolute inset-0 bg-gradient-to-br from-deep-navy via-slate-dark to-deep-navy"></div>

        {/* Floating Orbs */}
        <div className="absolute top-20 left-20 w-72 h-72 bg-neon-green/20 rounded-full blur-3xl animate-float"></div>
        <div className="absolute bottom-20 right-20 w-96 h-96 bg-electric-purple/20 rounded-full blur-3xl animate-float" style={{animationDelay: '1s'}}></div>

        <div className="max-w-md w-full relative z-50">
          <div className="card-premium text-center backdrop-blur-2xl animate-slide-in">
            <div className="mb-6">
              <div className="inline-block p-5 bg-gradient-to-br from-neon-green/20 to-emerald-500/20 rounded-full mb-4 icon-glow">
                <svg className="w-20 h-20 text-neon-green" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
            </div>
            <h2 className="text-3xl font-bold gradient-text mb-4">
              Registration Submitted!
            </h2>
            <p className="text-slate-300 mb-8 leading-relaxed">
              Your account has been created and is pending admin approval.
              You will be able to login once an administrator approves your account.
            </p>
            <Link to="/login" className="btn btn-success w-full py-4 text-lg font-bold">
              <svg className="w-5 h-5 mr-2 inline-block" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 16l-4-4m0 0l4-4m-4 4h14m-5 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h7a3 3 0 013 3v1" />
              </svg>
              Back to Login
            </Link>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-8 relative overflow-hidden">
      {/* Animated Background */}
      <div className="absolute inset-0 bg-gradient-to-br from-deep-navy via-slate-dark to-deep-navy"></div>

      {/* Floating Orbs */}
      <div className="absolute top-20 left-20 w-72 h-72 bg-cyber-blue/20 rounded-full blur-3xl animate-float pointer-events-none"></div>
      <div className="absolute bottom-20 right-20 w-96 h-96 bg-electric-purple/20 rounded-full blur-3xl animate-float pointer-events-none" style={{animationDelay: '1s'}}></div>
      <div className="absolute top-1/2 left-1/2 w-64 h-64 bg-neon-green/10 rounded-full blur-3xl animate-float pointer-events-none" style={{animationDelay: '2s'}}></div>

      <div className="max-w-md w-full relative z-50">
        {/* Debug Test Button */}
        <button
          onClick={() => alert('TEST BUTTON WORKS!')}
          style={{
            position: 'fixed',
            top: '10px',
            right: '10px',
            zIndex: 9999,
            padding: '10px 20px',
            background: 'red',
            color: 'white',
            border: 'none',
            cursor: 'pointer',
            pointerEvents: 'auto'
          }}
        >
          TEST CLICK
        </button>

        {/* Logo and Title */}
        <div className="text-center mb-8 float-animation">
          <div className="inline-block p-5 bg-gradient-to-br from-cyber-blue/20 to-electric-purple/20 rounded-3xl mb-6 backdrop-blur-sm border border-cyan-500/30">
            <svg className="w-20 h-20 text-cyan-400 icon-glow" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z" />
            </svg>
          </div>
          <h1 className="text-5xl font-bold mb-3">
            <span className="gradient-text">QR Patrol</span>
          </h1>
          <p className="text-cyan-300/80 text-lg font-medium">Register as Security Guard</p>
        </div>

        {/* Register Card */}
        <div className="card-premium backdrop-blur-2xl">
          <div className="mb-6">
            <h2 className="text-3xl font-bold gradient-text mb-2">Create Account</h2>
            <p className="text-slate-400">Join the security team</p>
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
              <label htmlFor="name" className="block text-sm font-semibold text-cyan-300 mb-2">
                Full Name *
              </label>
              <input
                id="name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="input"
                placeholder="Enter your full name"
                required
                autoFocus
              />
            </div>

            <div>
              <label htmlFor="email" className="block text-sm font-semibold text-cyan-300 mb-2">
                Email Address *
              </label>
              <input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="input"
                placeholder="your.email@example.com"
                required
              />
            </div>

            <div>
              <label htmlFor="phone" className="block text-sm font-semibold text-cyan-300 mb-2">
                Phone Number
              </label>
              <input
                id="phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="input"
                placeholder="+92 300 1234567"
              />
            </div>

            <div>
              <label htmlFor="password" className="block text-sm font-semibold text-cyan-300 mb-2">
                Password *
              </label>
              <input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="input"
                placeholder="At least 8 characters"
                required
              />
            </div>

            <div>
              <label htmlFor="confirmPassword" className="block text-sm font-semibold text-cyan-300 mb-2">
                Confirm Password *
              </label>
              <input
                id="confirmPassword"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="input"
                placeholder="Re-enter your password"
                required
              />
            </div>

            <div>
              <label htmlFor="inviteCode" className="block text-sm font-semibold text-cyan-300 mb-2">
                Invite Code (Optional)
              </label>
              <input
                id="inviteCode"
                type="text"
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value)}
                className="input"
                placeholder="Enter invite code if you have one"
              />
              <p className="text-xs text-slate-500 mt-2 italic">
                If you have an invite code from an admin, enter it here
              </p>
            </div>

            <button
              type="submit"
              disabled={loading}
              onClick={(e) => {
                console.log('Button clicked!', e)
                e.stopPropagation()
              }}
              className="w-full btn btn-primary py-4 text-lg font-bold disabled:opacity-50 disabled:cursor-not-allowed relative overflow-hidden group z-50"
              style={{ pointerEvents: 'auto', cursor: 'pointer', position: 'relative' }}
            >
              {loading ? (
                <span className="flex items-center justify-center">
                  <div className="spinner rounded-full h-6 w-6 mr-3"></div>
                  Creating Account...
                </span>
              ) : (
                <>
                  <span className="relative z-10">Register</span>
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
              <span className="px-4 bg-slate-800/60 text-slate-400 font-medium">Already have an account?</span>
            </div>
          </div>

          {/* Login Link */}
          <Link
            to="/login"
            className="w-full block text-center py-4 px-6 rounded-xl font-semibold text-cyan-400 border-2 border-cyan-500/50 hover:border-cyan-400 hover:bg-cyan-500/10 transition-all duration-300 group"
          >
            <span className="flex items-center justify-center">
              <svg className="w-5 h-5 mr-2 icon-glow" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 16l-4-4m0 0l4-4m-4 4h14m-5 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h7a3 3 0 013 3v1" />
              </svg>
              Back to Login
            </span>
          </Link>

          {/* Info Note */}
          <div className="mt-8 p-5 bg-gradient-to-br from-amber-500/5 to-orange-500/5 rounded-xl border border-amber-500/20 backdrop-blur-sm">
            <p className="text-xs font-bold text-amber-400 mb-2 flex items-center uppercase tracking-wide">
              <svg className="w-4 h-4 mr-2" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z" clipRule="evenodd" />
              </svg>
              Important Note
            </p>
            <p className="text-xs text-slate-400 leading-relaxed">
              Guard accounts require admin approval before you can login. You will be notified once your account is approved.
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
