from app import create_app

app = create_app()

print('App created successfully')
print('\nRegistered routes:')
for rule in app.url_map.iter_rules():
    print(f'  {rule.rule} [{rule.methods}]')
