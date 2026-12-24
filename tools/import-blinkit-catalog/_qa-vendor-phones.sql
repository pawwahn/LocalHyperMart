SELECT column_name FROM information_schema.columns WHERE table_name = 'vendors' ORDER BY ordinal_position;
SELECT phone, status FROM vendors ORDER BY created_at LIMIT 30;
