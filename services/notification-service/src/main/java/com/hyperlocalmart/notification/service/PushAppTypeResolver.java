package com.hyperlocalmart.notification.service;

import java.util.Set;

public final class PushAppTypeResolver {

    private static final Set<String> HUB_OPS = Set.of(
            "VENDOR_SHOP_REJECTED",
            "HUB_SUB_ORDER_READY");

    private PushAppTypeResolver() {
    }

    public static String resolve(String eventCode) {
        if (eventCode == null || eventCode.isBlank()) {
            return "BUYER";
        }
        if (HUB_OPS.contains(eventCode) || eventCode.startsWith("TECHNICIAN_APPLICATION")) {
            return "HUB";
        }
        if (eventCode.startsWith("HOME_SERVICE_")) {
            return "DELIVERY";
        }
        if (eventCode.startsWith("DRIVER_HIRE_REQUEST")
                || eventCode.startsWith("DRIVER_HIRE_ACCEPTED_OTHER")
                || eventCode.startsWith("DRIVER_HIRE_DUTY")
                || "DRIVER_HIRE_NO_SHOW_WARNING".equals(eventCode)
                || "DRIVER_HIRE_DRIVER_NO_SHOW".equals(eventCode)) {
            return "DELIVERY";
        }
        if (eventCode.startsWith("AGENT_") || eventCode.startsWith("DELIVERY_")) {
            return "DELIVERY";
        }
        if (eventCode.startsWith("VENDOR_")) {
            return "VENDOR";
        }
        return "BUYER";
    }
}
