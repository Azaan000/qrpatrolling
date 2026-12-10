"""
Comprehensive test suite for Schedule Management APIs
Tests all 19 endpoints after bug fixes
"""
import requests
from datetime import datetime, timedelta

BASE_URL = 'http://localhost:5000/api'

def test_schedule_management():
    print("=" * 60)
    print("SCHEDULE MANAGEMENT - COMPREHENSIVE TEST SUITE")
    print("=" * 60)

    # Login as admin
    login = requests.post(f'{BASE_URL}/auth/login',
        json={'email': 'admin@demo.com', 'password': 'admin123'})
    admin_cookies = login.cookies

    # Login as guard
    guard_login = requests.post(f'{BASE_URL}/auth/login',
        json={'email': 'guard1@demo.com', 'password': 'demo123'})
    guard_cookies = guard_login.cookies

    results = {
        'passed': 0,
        'failed': 0,
        'tests': []
    }

    # Test 1-5: Shift Templates
    print("\n[SHIFT TEMPLATES]")

    # Test 1: Create regular shift
    resp = requests.post(f'{BASE_URL}/shift-templates',
        json={'name': 'Day Shift', 'start_time': '09:00', 'end_time': '17:00',
              'break_duration': 60, 'color': '#22C55E'},
        cookies=admin_cookies)
    test_result('Create regular shift', resp.status_code == 201, results)
    day_shift_id = resp.json()['id'] if resp.status_code == 201 else None

    # Test 2: Create overnight shift (bug fix verification)
    resp = requests.post(f'{BASE_URL}/shift-templates',
        json={'name': 'Graveyard Shift', 'start_time': '22:00', 'end_time': '06:00',
              'break_duration': 30, 'color': '#6366F1'},
        cookies=admin_cookies)
    test_result('Create overnight shift', resp.status_code == 201, results)

    # Test 3: Reject same start/end time
    resp = requests.post(f'{BASE_URL}/shift-templates',
        json={'name': 'Invalid', 'start_time': '12:00', 'end_time': '12:00',
              'break_duration': 0, 'color': '#FF0000'},
        cookies=admin_cookies)
    test_result('Reject same start/end time', resp.status_code == 400, results)

    # Test 4: List shift templates
    resp = requests.get(f'{BASE_URL}/shift-templates', cookies=admin_cookies)
    test_result('List shift templates', resp.status_code == 200 and len(resp.json()['shift_templates']) >= 4, results)

    # Test 5: Update shift template
    if day_shift_id:
        resp = requests.put(f'{BASE_URL}/shift-templates/{day_shift_id}',
            json={'break_duration': 45},
            cookies=admin_cookies)
        test_result('Update shift template', resp.status_code == 200, results)

    # Test 6-11: Schedules
    print("\n[SCHEDULES]")

    tomorrow = (datetime.now().date() + timedelta(days=1)).isoformat()
    day_after = (datetime.now().date() + timedelta(days=2)).isoformat()

    # Test 6: Create schedule
    resp = requests.post(f'{BASE_URL}/schedules',
        json={'guard_id': 2, 'scheduled_date': tomorrow, 'start_time': '08:00',
              'end_time': '16:00', 'shift_template_id': 1, 'notes': 'Test schedule'},
        cookies=admin_cookies)
    test_result('Create schedule', resp.status_code == 201, results)
    schedule_id = resp.json()['id'] if resp.status_code == 201 else None

    # Test 7: Conflict detection
    resp = requests.post(f'{BASE_URL}/schedules',
        json={'guard_id': 2, 'scheduled_date': tomorrow, 'start_time': '10:00',
              'end_time': '18:00', 'shift_template_id': 1},
        cookies=admin_cookies)
    test_result('Detect schedule conflict', resp.status_code == 409, results)

    # Test 8: List schedules
    resp = requests.get(f'{BASE_URL}/schedules', cookies=admin_cookies)
    test_result('List schedules', resp.status_code == 200, results)

    # Test 9: Get specific schedule
    if schedule_id:
        resp = requests.get(f'{BASE_URL}/schedules/{schedule_id}', cookies=admin_cookies)
        test_result('Get specific schedule', resp.status_code == 200, results)

    # Test 10: Update schedule
    if schedule_id:
        resp = requests.put(f'{BASE_URL}/schedules/{schedule_id}',
            json={'notes': 'Updated notes'},
            cookies=admin_cookies)
        test_result('Update schedule', resp.status_code == 200, results)

    # Test 11: Bulk create schedules
    bulk_schedules = [
        {'guard_id': 2, 'scheduled_date': day_after, 'start_time': '08:00',
         'end_time': '16:00', 'shift_template_id': 1}
    ]
    resp = requests.post(f'{BASE_URL}/schedules/bulk',
        json={'schedules': bulk_schedules},
        cookies=admin_cookies)
    test_result('Bulk create schedules', resp.status_code == 201, results)

    # Test 12-16: Leave Requests
    print("\n[LEAVE REQUESTS]")

    leave_start = (datetime.now().date() + timedelta(days=10)).isoformat()
    leave_end = (datetime.now().date() + timedelta(days=12)).isoformat()

    # Test 12: Submit leave request (as guard)
    resp = requests.post(f'{BASE_URL}/leave-requests',
        json={'start_date': leave_start, 'end_date': leave_end,
              'reason': 'Personal time off'},
        cookies=guard_cookies)
    test_result('Guard submits leave request', resp.status_code == 201, results)
    leave_id = resp.json()['id'] if resp.status_code == 201 else None

    # Test 13: List leave requests (as admin)
    resp = requests.get(f'{BASE_URL}/leave-requests', cookies=admin_cookies)
    test_result('List leave requests', resp.status_code == 200, results)

    # Test 14: Get specific leave request
    if leave_id:
        resp = requests.get(f'{BASE_URL}/leave-requests/{leave_id}', cookies=admin_cookies)
        test_result('Get specific leave request', resp.status_code == 200, results)

    # Test 15: Approve leave request
    if leave_id:
        resp = requests.post(f'{BASE_URL}/leave-requests/{leave_id}/review',
            json={'action': 'approve', 'review_notes': 'Approved for testing'},
            cookies=admin_cookies)
        test_result('Approve leave request', resp.status_code == 200, results)

    # Test 16: Block scheduling during approved leave
    resp = requests.post(f'{BASE_URL}/schedules',
        json={'guard_id': 2, 'scheduled_date': leave_start, 'start_time': '08:00',
              'end_time': '16:00', 'shift_template_id': 1},
        cookies=admin_cookies)
    test_result('Block schedule during leave', resp.status_code == 400, results)

    # Test 17-19: Availability (bug fix verification)
    print("\n[AVAILABILITY]")

    avail_date = (datetime.now().date() + timedelta(days=5)).isoformat()

    # Test 17: Set availability
    resp = requests.post(f'{BASE_URL}/availability',
        json={'guard_id': 2, 'date': avail_date, 'available': False,
              'reason': 'Medical appointment'},
        cookies=admin_cookies)
    test_result('Set guard availability', resp.status_code in [200, 201], results)

    # Test 18: List availability with filter (bug fix)
    resp = requests.get(f'{BASE_URL}/availability?guard_id=2', cookies=admin_cookies)
    test_result('List availability with filter', resp.status_code == 200, results)

    # Test 19: List all availability
    resp = requests.get(f'{BASE_URL}/availability', cookies=admin_cookies)
    test_result('List all availability', resp.status_code == 200, results)

    # Print summary
    print("\n" + "=" * 60)
    print(f"TEST RESULTS: {results['passed']}/{results['passed'] + results['failed']} PASSED")
    print("=" * 60)

    if results['failed'] == 0:
        print("\nALL TESTS PASSED - SCHEDULE MANAGEMENT READY!")
    else:
        print(f"\n{results['failed']} TEST(S) FAILED - REVIEW NEEDED")
        print("\nFailed tests:")
        for test in results['tests']:
            if not test['passed']:
                print(f"  - {test['name']}")

    return results

def test_result(name, passed, results):
    status = "PASS" if passed else "FAIL"
    symbol = "✓" if passed else "✗"
    try:
        print(f"  {symbol} {name}: {status}")
    except UnicodeEncodeError:
        print(f"  [{status}] {name}")

    results['tests'].append({'name': name, 'passed': passed})
    if passed:
        results['passed'] += 1
    else:
        results['failed'] += 1

if __name__ == '__main__':
    test_schedule_management()
