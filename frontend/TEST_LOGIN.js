// Test login directly in browser console
// Open browser DevTools (F12) and paste this in Console tab:

fetch('http://localhost:5000/api/auth/login', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
  },
  credentials: 'include',
  body: JSON.stringify({
    email: 'admin@demo.com',
    password: 'Admin1234!'
  })
})
.then(res => res.json())
.then(data => {
  console.log('Login response:', data);
  if (data.access_token) {
    localStorage.setItem('access_token', data.access_token);
    console.log('✅ Login successful! Token saved.');
    console.log('User:', data.user);
  }
})
.catch(err => console.error('❌ Login failed:', err));
