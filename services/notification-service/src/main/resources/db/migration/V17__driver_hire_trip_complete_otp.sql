INSERT INTO notification_templates (event_code, channel, body_template, status) VALUES
    ('DRIVER_HIRE_TRIP_COMPLETE_OTP', 'SMS',
     'Share OTP {{otp}} with Koyakart driver to END your trip - Team Koyakart',
     'ACTIVE'),
    ('DRIVER_HIRE_TRIP_COMPLETE_OTP', 'PUSH',
     'Share OTP {{otp}} with your driver to end trip {{orderNumber}}.',
     'ACTIVE')
ON CONFLICT (event_code, channel, language) DO NOTHING;