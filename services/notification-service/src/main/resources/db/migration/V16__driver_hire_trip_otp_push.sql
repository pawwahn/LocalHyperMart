-- In-app / FCM copy while DLT SMS template is pending approval.
INSERT INTO notification_templates (event_code, channel, body_template, status) VALUES
    ('DRIVER_HIRE_TRIP_OTP', 'PUSH',
     'Share OTP {{otp}} with your Koyakart driver to start trip {{orderNumber}}.',
     'ACTIVE')
ON CONFLICT (event_code, channel, language) DO NOTHING;