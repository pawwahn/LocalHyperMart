package com.hyperlocalmart.order.driverhire;

public final class DriverHireRouteUtil {

    private DriverHireRouteUtil() {}

    public static String formatRoute(String pickup, String drop, DriverHireTripType tripType) {
        String p = pickup == null ? "" : pickup.trim();
        String d = drop == null ? "" : drop.trim();
        if (tripType == DriverHireTripType.ROUND_TRIP && !p.isEmpty() && !d.isEmpty()) {
            return p + " → " + d + " → " + p;
        }
        if (!p.isEmpty() && !d.isEmpty()) {
            return p + " → " + d;
        }
        return !p.isEmpty() ? p : d;
    }
}