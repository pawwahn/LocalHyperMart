package com.hyperlocalmart.notification.service;

import java.util.Set;

final class DriverHireTripOtpEvents {

    static final String SKIP_REASON_SMS_DISABLED = "DRIVER_HIRE_TRIP_OTP_SMS_DISABLED";

    private static final Set<String> TRIP_OTP_EVENT_CODES = Set.of(
            "DRIVER_HIRE_TRIP_OTP",
            "DRIVER_HIRE_TRIP_COMPLETE_OTP");

    private DriverHireTripOtpEvents() {}

    static boolean isTripOtpEvent(String eventCode) {
        return eventCode != null && TRIP_OTP_EVENT_CODES.contains(eventCode);
    }
}