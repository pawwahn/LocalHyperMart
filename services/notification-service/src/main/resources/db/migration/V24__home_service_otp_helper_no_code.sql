-- Helper must not receive the visit OTP; customer reads it from their booking only.
UPDATE notification_templates
SET body_template = 'KoyaKart {{orderNumber}}: customer asked for a visit {{purposeLabel}} code. Open Jobs — ask them to read it from their booking and type what you hear.'
WHERE event_code = 'HOME_SERVICE_OTP_REQUEST' AND channel = 'SMS';

UPDATE notification_templates
SET body_template = '{{orderNumber}}: customer asked for visit {{purposeLabel}} code. Ask them to read it from their booking; type it in Jobs.'
WHERE event_code = 'HOME_SERVICE_OTP_REQUEST' AND channel = 'PUSH';