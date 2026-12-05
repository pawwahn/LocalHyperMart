SELECT a.id AS agent_id, a.agent_type, a.phone, a.status
FROM delivery_agents a WHERE a.phone = '9849023114';

SELECT da.order_number, da.leg_type, da.status, da.vendor_id, da.vendor_sub_order_id,
       da.completed_at AT TIME ZONE 'Asia/Kolkata' AS completed_ist
FROM delivery_assignments da
JOIN delivery_agents ag ON ag.id = da.agent_id
WHERE ag.phone = '9849023114'
ORDER BY da.assigned_at DESC LIMIT 10;