SELECT t.name, tc.config_key, tc.config_value
FROM towns t
JOIN town_config tc ON tc.town_id = t.id
WHERE tc.config_key = 'vendorAgentDelivery';