CREATE TABLE IF NOT EXISTS platform_home_services_settings (
    id                                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    home_services_master_enabled      BOOLEAN NOT NULL DEFAULT FALSE,
    services_cod_enabled              BOOLEAN NOT NULL DEFAULT TRUE,
    services_upi_enabled                BOOLEAN NOT NULL DEFAULT TRUE,
    services_platform_fee_flat          NUMERIC(12, 2) NOT NULL DEFAULT 0,
    services_cod_surcharge_amount       NUMERIC(12, 2) NOT NULL DEFAULT 0,
    services_free_cancel_before_travel  BOOLEAN NOT NULL DEFAULT TRUE,
    hub_walk_in_enabled                 BOOLEAN NOT NULL DEFAULT TRUE,
    female_helper_enabled               BOOLEAN NOT NULL DEFAULT TRUE,
    warranty_days                       INTEGER NOT NULL DEFAULT 30,
    labour_commission_percent           NUMERIC(5, 2) NOT NULL DEFAULT 15,
    catalog_json                        JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at                          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_by                          UUID
);

INSERT INTO platform_home_services_settings (
    id,
    catalog_json
) VALUES (
    gen_random_uuid(),
    '{
  "categories": [
    {
      "code": "INSTA_ASSIST",
      "name": "InstaAssist",
      "skillCode": "INSTA_ASSIST",
      "enabled": false,
      "subJobs": [
        { "code": "INSTA_45", "name": "InstaAssist 45 min", "pricingKind": "FIXED", "defaultPrice": 99, "durationMinutes": 45, "enabled": false },
        { "code": "INSTA_60", "name": "InstaAssist 60 min", "pricingKind": "FIXED", "defaultPrice": 129, "durationMinutes": 60, "enabled": false },
        { "code": "INSTA_90", "name": "InstaAssist 90 min", "pricingKind": "FIXED", "defaultPrice": 179, "durationMinutes": 90, "enabled": false },
        { "code": "INSTA_120", "name": "InstaAssist 2 hours", "pricingKind": "FIXED", "defaultPrice": 229, "durationMinutes": 120, "enabled": false }
      ]
    },
    {
      "code": "AC",
      "name": "AC service & repair",
      "skillCode": "AC",
      "enabled": false,
      "subJobs": [
        { "code": "AC_FOAM_JET_1", "name": "Foam-jet service (1 AC)", "pricingKind": "FIXED", "defaultPrice": 449, "durationMinutes": 60, "enabled": false },
        { "code": "AC_FOAM_JET_2", "name": "Foam-jet service (2 ACs)", "pricingKind": "FIXED", "defaultPrice": 849, "durationMinutes": 120, "enabled": false },
        { "code": "AC_SERVICE_LITE", "name": "AC service lite", "pricingKind": "FIXED", "defaultPrice": 349, "durationMinutes": 45, "enabled": false },
        { "code": "AC_CHECKUP", "name": "AC check-up / repair visit", "pricingKind": "VISIT_THEN_QUOTE", "defaultPrice": 199, "durationMinutes": 60, "enabled": false },
        { "code": "AC_GAS_REFILL", "name": "Gas refill & check-up", "pricingKind": "FIXED", "defaultPrice": 2499, "durationMinutes": 90, "enabled": false },
        { "code": "AC_INSTALL", "name": "AC installation", "pricingKind": "FIXED", "defaultPrice": 999, "durationMinutes": 120, "enabled": false },
        { "code": "AC_UNINSTALL", "name": "AC uninstallation", "pricingKind": "FIXED", "defaultPrice": 599, "durationMinutes": 60, "enabled": false }
      ]
    },
    {
      "code": "REFRIGERATOR",
      "name": "Refrigerator",
      "skillCode": "REFRIGERATOR",
      "enabled": false,
      "subJobs": [
        { "code": "FRIDGE_CHECKUP", "name": "Refrigerator check-up", "pricingKind": "VISIT_THEN_QUOTE", "defaultPrice": 179, "durationMinutes": 60, "enabled": false },
        { "code": "FRIDGE_INSTALL", "name": "Refrigerator installation", "pricingKind": "FIXED", "defaultPrice": 399, "durationMinutes": 60, "enabled": false }
      ]
    },
    {
      "code": "WASHING_MACHINE",
      "name": "Washing machine",
      "skillCode": "WASHING_MACHINE",
      "enabled": false,
      "subJobs": [
        { "code": "WM_CHECKUP", "name": "Washing machine check-up", "pricingKind": "VISIT_THEN_QUOTE", "defaultPrice": 179, "durationMinutes": 60, "enabled": false },
        { "code": "WM_JET", "name": "Washing machine jet service", "pricingKind": "FIXED", "defaultPrice": 799, "durationMinutes": 90, "enabled": false },
        { "code": "WM_INSTALL", "name": "Washing machine installation", "pricingKind": "FIXED", "defaultPrice": 349, "durationMinutes": 60, "enabled": false },
        { "code": "WM_UNINSTALL", "name": "Washing machine uninstallation", "pricingKind": "FIXED", "defaultPrice": 299, "durationMinutes": 45, "enabled": false }
      ]
    },
    {
      "code": "TV",
      "name": "TV",
      "skillCode": "TV",
      "enabled": false,
      "subJobs": [
        { "code": "TV_CHECKUP", "name": "TV check-up", "pricingKind": "VISIT_THEN_QUOTE", "defaultPrice": 199, "durationMinutes": 60, "enabled": false },
        { "code": "TV_INSTALL", "name": "TV installation", "pricingKind": "FIXED", "defaultPrice": 349, "durationMinutes": 60, "enabled": false },
        { "code": "TV_UNINSTALL", "name": "TV uninstallation", "pricingKind": "FIXED", "defaultPrice": 299, "durationMinutes": 45, "enabled": false }
      ]
    }
  ]
}'::jsonb
)
ON CONFLICT DO NOTHING;
