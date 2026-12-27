UPDATE notification_templates
SET body_template = 'KoyaKart: {{tripTypeLabel}} — {{routeSummary}} ({{orderNumber}}). {{scheduleRiskNote}} Open the Driver app to accept or decline.'
WHERE event_code = 'DRIVER_HIRE_REQUEST' AND channel = 'SMS';

UPDATE notification_templates
SET body_template = '{{tripTypeLabel}}: {{routeSummary}} ({{orderNumber}}). {{scheduleRiskNote}}'
WHERE event_code = 'DRIVER_HIRE_REQUEST' AND channel = 'PUSH';