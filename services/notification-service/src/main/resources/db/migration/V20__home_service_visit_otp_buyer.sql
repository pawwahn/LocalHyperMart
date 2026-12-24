INSERT INTO notification_templates (event_code, channel, body_template, status) VALUES
    ('HOME_SERVICE_VISIT_START_OTP', 'SMS',
     'KoyaKart {{orderNumber}}: your visit start code is {{otp}}. Read it aloud for your helper to enter in the app.',
     'ACTIVE'),
    ('HOME_SERVICE_VISIT_START_OTP', 'PUSH',
     '{{orderNumber}}: visit start code {{otp}} — read aloud for your helper.',
     'ACTIVE'),
    ('HOME_SERVICE_VISIT_END_OTP', 'SMS',
     'KoyaKart {{orderNumber}}: your visit end code is {{otp}}. Read it aloud for your helper to enter in the app.',
     'ACTIVE'),
    ('HOME_SERVICE_VISIT_END_OTP', 'PUSH',
     '{{orderNumber}}: visit end code {{otp}} — read aloud for your helper.',
     'ACTIVE')
ON CONFLICT (event_code, channel, language) DO NOTHING;