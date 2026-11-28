package com.hyperlocalmart.notification.sms;

import org.springframework.util.StringUtils;

public final class SmsPhoneUtil {

    private SmsPhoneUtil() {}

    /**
     * Normalize to SMSGatewayHub format: 91 + 10-digit Indian mobile (no plus).
     */
    public static String toIndiaGatewayNumber(String raw) {
        if (!StringUtils.hasText(raw)) {
            return "";
        }
        String digits = raw.replaceAll("\\D", "");
        if (digits.startsWith("91") && digits.length() == 12) {
            return digits;
        }
        if (digits.startsWith("0") && digits.length() == 11) {
            digits = digits.substring(1);
        }
        if (digits.length() == 10) {
            return "91" + digits;
        }
        if (digits.startsWith("91") && digits.length() > 12) {
            return digits.substring(0, 12);
        }
        return digits;
    }
}