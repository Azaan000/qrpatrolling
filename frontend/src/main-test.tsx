import React from 'react'
import ReactDOM from 'react-dom/client'
import './index.css'

console.log('=== MINIMAL TEST START ===')
console.log('React version:', React.version)

try {
  const root = document.getElementById('root')
  console.log('Root element found:', !!root)

  if (root) {
    ReactDOM.createRoot(root).render(
      <div style={{ padding: '20px', background: '#1E293B', color: 'white', minHeight: '100vh' }}>
        <h1>✓ React is working!</h1>
        <p>If you see this, React is rendering correctly.</p>
        <p>Backend status: <span id="api-status">Checking...</span></p>
      </div>
    )
    console.log('✓ React rendered successfully')

    // Test API
    fetch('/api/health')
      .then(r => r.json())
      .then(data => {
        console.log('✓ Backend API working:', data)
        const el = document.getElementById('api-status')
        if (el) el.textContent = '✓ Connected'
      })
      .catch(err => {
        console.error('✗ Backend API error:', err)
        const el = document.getElementById('api-status')
        if (el) el.textContent = '✗ Error: ' + err.message
      })
  } else {
    console.error('✗ Root element not found!')
  }
} catch (error) {
  console.error('✗ Rendering error:', error)
  document.body.innerHTML = `<div style="padding: 20px; color: red;"><h1>Error</h1><pre>${error}</pre></div>`
}
