INSERT INTO notification_templates (event_code, channel, body_template, status) VALUES
    ('DRIVER_HIRE_SUBSCRIPTION_ACTIVE', 'SMS',
     'KoyaKart: Your driver subscription ({{plan}}) is active until {{validUntil}}. Open the Driver app and go online to accept trips.',
     'ACTIVE')
ON CONFLICT (event_code, channel, language) DO NOTHING;