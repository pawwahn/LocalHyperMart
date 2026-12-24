INSERT INTO notification_templates (event_code, channel, body_template, status) VALUES
    ('HOME_SERVICE_INVITE', 'SMS',
     'KoyaKart job {{jobName}} {{orderNumber}}. Work Rs {{labourGross}}. You get Rs {{technicianNet}} after commission. Open technician desk to accept.',
     'ACTIVE'),
    ('HOME_SERVICE_INVITE', 'PUSH',
     '{{jobName}} · {{orderNumber}}: work ₹{{labourGross}}, you get ₹{{technicianNet}} after {{commissionPercent}}% commission. {{slotLabel}}',
     'ACTIVE'),
    ('TECHNICIAN_APPLICATION', 'SMS',
     'KoyaKart: {{displayName}} applied as technician ({{skills}}) for {{townName}}. Review in Home services.',
     'ACTIVE'),
    ('TECHNICIAN_APPLICATION', 'PUSH',
     '{{displayName}} applied ({{skills}}) in {{townName}}. Approve or reject with a comment.',
     'ACTIVE')
ON CONFLICT (event_code, channel, language) DO NOTHING;
