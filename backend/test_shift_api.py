import requests
import json

# Login
login_resp = requests.post(
    'http://localhost:5000/api/auth/login',
    json={'email': 'admin@demo.com', 'password': 'admin123'}
)
print(f"Login status: {login_resp.status_code}")
print(f"Cookies: {login_resp.cookies}")

# Try to create shift template
shift_resp = requests.post(
    'http://localhost:5000/api/shift-templates',
    json={
        'name': 'Morning Shift',
        'start_time': '08:00',
        'end_time': '16:00',
        'break_duration': 30,
        'color': '#10B981'
    },
    cookies=login_resp.cookies
)

print(f"\nShift template status: {shift_resp.status_code}")
print(f"Response: {shift_resp.text[:200]}")

# Try listing shift templates
list_resp = requests.get(
    'http://localhost:5000/api/shift-templates',
    cookies=login_resp.cookies
)
print(f"\nList shift templates status: {list_resp.status_code}")
print(f"Response: {list_resp.text[:200]}")
