ALTER TABLE platform_driver_hire_settings
    ADD COLUMN IF NOT EXISTS accept_recharge_plans_json JSONB NOT NULL DEFAULT '[]'::jsonb;

UPDATE platform_driver_hire_settings
SET accept_recharge_plans_json = '[
  {"id":"00000000-0000-4000-8000-000000000001","label":"Starter","amountInr":300,"acceptCredits":6,"sortOrder":1,"active":true},
  {"id":"00000000-0000-4000-8000-000000000002","label":"Regular","amountInr":500,"acceptCredits":12,"sortOrder":2,"active":true}
]'::jsonb
WHERE accept_recharge_plans_json IS NULL
   OR jsonb_array_length(accept_recharge_plans_json) = 0;