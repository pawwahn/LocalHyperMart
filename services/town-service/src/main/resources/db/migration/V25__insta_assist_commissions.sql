ALTER TABLE platform_home_services_settings
    ADD COLUMN IF NOT EXISTS insta_assist_buyer_commission_percent NUMERIC(5, 2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS insta_assist_labour_commission_percent NUMERIC(5, 2) NOT NULL DEFAULT 15;
