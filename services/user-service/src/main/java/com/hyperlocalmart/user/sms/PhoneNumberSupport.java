package com.hyperlocalmart.user.sms;

import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;

public final class PhoneNumberSupport {

    private PhoneNumberSupport() {}

    /** Normalizes to 10-digit Indian mobile for DB storage. */
    public static String normalizePhone(String raw) {
        if (raw == null) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Phone is required");
        }
        String digits = raw.trim().replaceAll("\\s+", "");
        if (digits.startsWith("+91")) {
            digits = digits.substring(3);
        } else if (digits.startsWith("91") && digits.length() == 12) {
            digits = digits.substring(2);
        }
        if (!digits.matches("^[6-9]\\d{9}$")) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Invalid Indian mobile number");
        }
        return digits;
    }

    /** API {@code number} param: country code + 10 digits without plus. */
    public static String toSmsGatewayNumber(String normalizedTenDigitPhone) {
        return "91" + normalizedTenDigitPhone;
    }
}