INSERT INTO notification_templates (event_code, channel, body_template, status) VALUES
    ('DRIVER_HIRE_DUTY_REMINDER', 'PUSH',
     'Trip {{orderNumber}} starts at {{tripStartLabel}}. Go online and tap Request OTP when you reach the customer.',
     'ACTIVE'),
    ('DRIVER_HIRE_DUTY_START', 'PUSH',
     'Trip {{orderNumber}} starts now. Reach the customer and tap Request OTP on your trip screen.',
     'ACTIVE'),
    ('DRIVER_HIRE_DRIVER_NO_SHOW', 'PUSH',
     'No-show for {{orderNumber}}. ₹{{penaltyAmount}} deducted from your security deposit (balance ₹{{depositBalance}}).',
     'ACTIVE'),
    ('DRIVER_HIRE_DRIVER_NO_SHOW_BUYER', 'PUSH',
     'Driver did not arrive for {{orderNumber}}. Open booking for next steps.',
     'ACTIVE'),
    ('DRIVER_HIRE_DRIVER_NO_SHOW_BUYER', 'SMS',
     'KoyaKart: Driver did not arrive for hire trip {{orderNumber}}. Check the app for next steps.',
     'ACTIVE')
ON CONFLICT (event_code, channel, language) DO NOTHING;