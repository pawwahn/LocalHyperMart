INSERT INTO notification_templates (event_code, channel, body_template, status) VALUES
    ('DRIVER_HIRE_NO_SHOW_WARNING', 'PUSH',
     'Trip {{orderNumber}}: start OTP within {{minutesRemaining}} min or ₹{{penaltyAmount}} is deducted from your security deposit.',
     'ACTIVE'),
    ('DRIVER_HIRE_DUTY_ACCEPTED', 'PUSH',
     'You accepted {{orderNumber}} (starts {{tripStartLabel}}). Reach on time and tap Request OTP. No-show: ₹{{penaltyAmount}} from deposit.',
     'ACTIVE')
ON CONFLICT (event_code, channel, language) DO NOTHING;