\c hyperlocalmart_order
SELECT vso.id, vso.sub_order_number, vso.status, vso.vendor_id, vso.shop_rider_pay_amount,
       o.order_number, o.status AS order_status
FROM vendor_sub_orders vso
JOIN orders o ON o.id = vso.order_id
WHERE o.order_number LIKE 'ADK/AP-011226-%';