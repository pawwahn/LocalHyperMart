INSERT INTO notification_templates (event_code, channel, body_template, status) VALUES
    ('HOME_SERVICE_OTP_REQUEST', 'SMS',
     'KoyaKart {{orderNumber}}: customer asked for {{purposeLabel}} OTP. Open technician desk and share the 4-digit code.',
     'ACTIVE'),
    ('HOME_SERVICE_OTP_REQUEST', 'PUSH',
     '{{orderNumber}}: customer asked for {{purposeLabel}} OTP. Open Jobs and share the 4-digit code.',
     'ACTIVE')
ON CONFLICT (event_code, channel, language) DO NOTHING;
