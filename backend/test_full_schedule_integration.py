"""
Complete end-to-end integration test for Schedule Management
Tests all frontend + backend features together
"""
import requests
from datetime import datetime, timedelta

BASE_URL = 'http://localhost:5000/api'

def run_full_integration_test():
    print("=" * 70)
    print("SCHEDULE MANAGEMENT - FULL INTEGRATION TEST")
    print("=" * 70)

    results = {'passed': 0, 'failed': 0, 'tests': []}

    # Login as admin
    print("\n[AUTHENTICATION]")
    login = requests.post(f'{BASE_URL}/auth/login',
        json={'email': 'admin@demo.com', 'password': 'admin123'})
    admin_cookies = login.cookies
    test_result('Admin login', login.status_code == 200, results)

    # Login as guard
    guard_login = requests.post(f'{BASE_URL}/auth/login',
        json={'email': 'guard1@demo.com', 'password': 'demo123'})
    guard_cookies = guard_login.cookies
    test_result('Guard login', guard_login.status_code == 200, results)

    # Test 1: Create shift templates
    print("\n[SHIFT TEMPLATES - CREATE]")

    templates_to_create = [
        {'name': 'Morning Shift', 'start_time': '06:00', 'end_time': '14:00', 'break_duration': 30, 'color': '#22C55E'},
        {'name': 'Afternoon Shift', 'start_time': '14:00', 'end_time': '22:00', 'break_duration': 30, 'color': '#3B82F6'},
        {'name': 'Night Shift', 'start_time': '22:00', 'end_time': '06:00', 'break_duration': 30, 'color': '#6366F1'},
    ]

    template_ids = []
    for template_data in templates_to_create:
        resp = requests.post(f'{BASE_URL}/shift-templates', json=template_data, cookies=admin_cookies)
        if resp.status_code == 201:
            template_ids.append(resp.json()['id'])
        test_result(f"Create {template_data['name']}", resp.status_code == 201, results)

    # Test 2: List shift templates
    print("\n[SHIFT TEMPLATES - LIST]")
    resp = requests.get(f'{BASE_URL}/shift-templates', cookies=admin_cookies)
    templates = resp.json().get('shift_templates', [])
    test_result('List shift templates', resp.status_code == 200 and len(templates) >= 3, results)
    print(f"  Found {len(templates)} templates")

    # Test 3: Create schedules
    print("\n[SCHEDULES - CREATE]")

    schedules_to_create = [
        {
            'guard_id': 2,
            'scheduled_date': (datetime.now().date() + timedelta(days=1)).isoformat(),
            'shift_template_id': template_ids[0] if template_ids else 1,
            'start_time': '06:00',
            'end_time': '14:00',
            'notes': 'Morning shift test'
        },
        {
            'guard_id': 2,
            'scheduled_date': (datetime.now().date() + timedelta(days=2)).isoformat(),
            'shift_template_id': template_ids[1] if len(template_ids) > 1 else 1,
            'start_time': '14:00',
            'end_time': '22:00',
            'notes': 'Afternoon shift test'
        },
        {
            'guard_id': 2,
            'scheduled_date': (datetime.now().date() + timedelta(days=3)).isoformat(),
            'shift_template_id': template_ids[2] if len(template_ids) > 2 else 1,
            'start_time': '22:00',
            'end_time': '06:00',
            'notes': 'Night shift test (overnight)'
        },
    ]

    schedule_ids = []
    for schedule_data in schedules_to_create:
        resp = requests.post(f'{BASE_URL}/schedules', json=schedule_data, cookies=admin_cookies)
        if resp.status_code == 201:
            schedule_ids.append(resp.json()['id'])
        test_result(f"Create schedule for {schedule_data['scheduled_date']}", resp.status_code == 201, results)

    # Test 4: List schedules with date range
    print("\n[SCHEDULES - LIST WITH FILTERS]")
    start_date = datetime.now().date().isoformat()
    end_date = (datetime.now().date() + timedelta(days=7)).isoformat()
    resp = requests.get(f'{BASE_URL}/schedules',
        params={'start_date': start_date, 'end_date': end_date},
        cookies=admin_cookies)
    schedules = resp.json().get('schedules', [])
    test_result('List schedules with date range', resp.status_code == 200 and len(schedules) >= 3, results)
    print(f"  Found {len(schedules)} schedules in date range")

    # Test 5: Get specific schedule
    print("\n[SCHEDULES - GET DETAIL]")
    if schedule_ids:
        resp = requests.get(f'{BASE_URL}/schedules/{schedule_ids[0]}', cookies=admin_cookies)
        schedule_detail = resp.json()
        test_result('Get schedule detail', resp.status_code == 200 and 'guard_name' in schedule_detail, results)
        print(f"  Schedule: {schedule_detail.get('guard_name')} on {schedule_detail.get('scheduled_date')}")

    # Test 6: Update schedule
    print("\n[SCHEDULES - UPDATE]")
    if schedule_ids:
        resp = requests.put(f'{BASE_URL}/schedules/{schedule_ids[0]}',
            json={'notes': 'Updated via integration test'},
            cookies=admin_cookies)
        test_result('Update schedule notes', resp.status_code == 200, results)

    # Test 7: Conflict detection
    print("\n[SCHEDULES - CONFLICT DETECTION]")
    if schedules_to_create:
        conflict_schedule = {
            'guard_id': 2,
            'scheduled_date': schedules_to_create[0]['scheduled_date'],
            'shift_template_id': template_ids[0] if template_ids else 1,
            'start_time': '08:00',
            'end_time': '16:00'
        }
        resp = requests.post(f'{BASE_URL}/schedules', json=conflict_schedule, cookies=admin_cookies)
        test_result('Detect schedule conflict', resp.status_code == 409, results)

    # Test 8: Bulk create schedules
    print("\n[SCHEDULES - BULK CREATE]")
    bulk_schedules = [
        {
            'guard_id': 2,
            'scheduled_date': (datetime.now().date() + timedelta(days=10)).isoformat(),
            'start_time': '06:00',
            'end_time': '14:00',
            'shift_template_id': template_ids[0] if template_ids else None
        }
    ]
    resp = requests.post(f'{BASE_URL}/schedules/bulk',
        json={'schedules': bulk_schedules},
        cookies=admin_cookies)
    test_result('Bulk create schedules', resp.status_code == 201, results)

    # Test 9: Guard submits leave request
    print("\n[LEAVE REQUESTS - GUARD SUBMIT]")
    leave_start = (datetime.now().date() + timedelta(days=15)).isoformat()
    leave_end = (datetime.now().date() + timedelta(days=17)).isoformat()

    resp = requests.post(f'{BASE_URL}/leave-requests',
        json={'start_date': leave_start, 'end_date': leave_end, 'reason': 'Integration test leave'},
        cookies=guard_cookies)
    test_result('Guard submits leave request', resp.status_code == 201, results)
    leave_id = resp.json()['id'] if resp.status_code == 201 else None

    # Test 10: Admin lists leave requests
    print("\n[LEAVE REQUESTS - ADMIN LIST]")
    resp = requests.get(f'{BASE_URL}/leave-requests', cookies=admin_cookies)
    leave_requests = resp.json().get('leave_requests', [])
    test_result('Admin lists leave requests', resp.status_code == 200 and len(leave_requests) > 0, results)
    print(f"  Found {len(leave_requests)} leave requests")

    # Test 11: Filter leave by status
    print("\n[LEAVE REQUESTS - FILTER BY STATUS]")
    resp = requests.get(f'{BASE_URL}/leave-requests?status=pending', cookies=admin_cookies)
    pending_leaves = resp.json().get('leave_requests', [])
    test_result('Filter pending leave requests', resp.status_code == 200, results)
    print(f"  Found {len(pending_leaves)} pending leave requests")

    # Test 12: Admin approves leave
    print("\n[LEAVE REQUESTS - APPROVE]")
    if leave_id:
        resp = requests.post(f'{BASE_URL}/leave-requests/{leave_id}/review',
            json={'action': 'approve', 'review_notes': 'Approved for testing'},
            cookies=admin_cookies)
        test_result('Admin approves leave request', resp.status_code == 200, results)

    # Test 13: Verify approved leave blocks scheduling
    print("\n[LEAVE REQUESTS - BLOCK SCHEDULING]")
    if leave_id:
        resp = requests.post(f'{BASE_URL}/schedules',
            json={
                'guard_id': 2,
                'scheduled_date': leave_start,
                'start_time': '06:00',
                'end_time': '14:00',
                'shift_template_id': template_ids[0] if template_ids else 1
            },
            cookies=admin_cookies)
        test_result('Leave blocks scheduling', resp.status_code == 400, results)

    # Test 14: Set guard availability
    print("\n[AVAILABILITY - SET]")
    avail_date = (datetime.now().date() + timedelta(days=20)).isoformat()
    resp = requests.post(f'{BASE_URL}/availability',
        json={'guard_id': 2, 'date': avail_date, 'available': False, 'reason': 'Medical appointment'},
        cookies=admin_cookies)
    test_result('Set guard availability', resp.status_code in [200, 201], results)

    # Test 15: List availability by guard
    print("\n[AVAILABILITY - LIST BY GUARD]")
    resp = requests.get(f'{BASE_URL}/availability?guard_id=2', cookies=admin_cookies)
    availability = resp.json().get('availability', [])
    test_result('List availability by guard', resp.status_code == 200, results)
    print(f"  Found {len(availability)} availability records")

    # Test 16: List availability with date range
    print("\n[AVAILABILITY - LIST WITH DATE RANGE]")
    range_start = (datetime.now().date() + timedelta(days=15)).isoformat()
    range_end = (datetime.now().date() + timedelta(days=25)).isoformat()
    resp = requests.get(f'{BASE_URL}/availability',
        params={'start_date': range_start, 'end_date': range_end},
        cookies=admin_cookies)
    test_result('List availability with date range', resp.status_code == 200, results)

    # Test 17: Update shift template
    print("\n[SHIFT TEMPLATES - UPDATE]")
    if template_ids:
        resp = requests.put(f'{BASE_URL}/shift-templates/{template_ids[0]}',
            json={'break_duration': 45},
            cookies=admin_cookies)
        test_result('Update shift template', resp.status_code == 200, results)

    # Test 18: Deactivate shift template
    print("\n[SHIFT TEMPLATES - DEACTIVATE]")
    if len(template_ids) > 1:
        resp = requests.delete(f'{BASE_URL}/shift-templates/{template_ids[1]}', cookies=admin_cookies)
        test_result('Deactivate shift template', resp.status_code == 200, results)

    # Test 19: Delete schedule
    print("\n[SCHEDULES - DELETE]")
    if schedule_ids:
        resp = requests.delete(f'{BASE_URL}/schedules/{schedule_ids[-1]}', cookies=admin_cookies)
        test_result('Delete schedule', resp.status_code == 200, results)

    # Print summary
    print("\n" + "=" * 70)
    print(f"INTEGRATION TEST RESULTS: {results['passed']}/{results['passed'] + results['failed']} PASSED")
    print("=" * 70)

    if results['failed'] == 0:
        print("\n[SUCCESS] ALL INTEGRATION TESTS PASSED!")
        print("Schedule Management is fully functional (backend + API)")
    else:
        print(f"\n[WARNING] {results['failed']} TEST(S) FAILED")
        print("\nFailed tests:")
        for test in results['tests']:
            if not test['passed']:
                print(f"  [X] {test['name']}")

    return results

def test_result(name, passed, results):
    status = "PASS" if passed else "FAIL"
    symbol = "[PASS]" if passed else "[FAIL]"
    print(f"  {symbol} {name}: {status}")

    results['tests'].append({'name': name, 'passed': passed})
    if passed:
        results['passed'] += 1
    else:
        results['failed'] += 1

if __name__ == '__main__':
    run_full_integration_test()
