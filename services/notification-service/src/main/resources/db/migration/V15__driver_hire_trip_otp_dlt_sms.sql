-- DLT-approved content (SMSGatewayHub template variable = OTP digits only).
UPDATE notification_templates
SET body_template = 'Share OTP {{otp}} with Koyakart driver to START your trip - Team Koyakart',
    updated_at = NOW()
WHERE event_code = 'DRIVER_HIRE_TRIP_OTP' AND channel = 'SMS';