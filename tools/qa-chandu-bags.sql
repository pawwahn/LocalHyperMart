SELECT vso.sub_order_number, vso.status, vso.vendor_agent_delivery_at IS NOT NULL AS shop_agent,
       vso.shop_rider_pay_amount, o.order_number, o.status AS order_status, o.vendor_agent_delivery
FROM vendor_sub_orders vso
JOIN orders o ON o.id = vso.order_id
WHERE o.order_number LIKE 'ADK/AP-011226-%';