package com.hyperlocalmart.common.logging;

import java.util.regex.Pattern;

/**
 * Strips secrets and customer identifiers from log lines before they are written.
 */
public final class LogRedactor {

    private static final Pattern JWT = Pattern.compile(
            "eyJ[A-Za-z0-9_-]{8,}\\.[A-Za-z0-9_-]{8,}\\.[A-Za-z0-9_-]{8,}");
    private static final Pattern BEARER = Pattern.compile("(?i)bearer\\s+[A-Za-z0-9\\-._~+/]+=*");
    private static final Pattern BASIC = Pattern.compile("(?i)basic\\s+[A-Za-z0-9+/=]{8,}");
    private static final Pattern SECRET_FIELD = Pattern.compile(
            "(?i)(api[_-]?key|password|passwd|client[_-]?secret|webhook[_-]?secret|access[_-]?token|refresh[_-]?token|authorization|signature|razorpay[_-]?signature)"
                    + "(\\s*[:=]\\s*[\"']?)([^\"'&\\s,]{4,})");
    private static final Pattern RAZORPAY_KEY = Pattern.compile("rzp_(?:test|live)_[A-Za-z0-9]+");
    private static final Pattern QUERY_TEXT = Pattern.compile("(?i)(text=)[^&\\s]+");
    private static final Pattern QUERY_NUMBER = Pattern.compile("(?i)(number=)\\d{6,}");
    private static final Pattern EMAIL = Pattern.compile("[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}");
    private static final Pattern PHONE = Pattern.compile("(?<![\\d])(?:\\+91[\\s-]?)?[6-9]\\d{9}(?!\\d)");
    private static final Pattern OTP = Pattern.compile("(?i)(\\botp\\b[^0-9\\n]{0,80}?)(\\d{4,8}\\b)");
    private static final Pattern AADHAAR = Pattern.compile(
            "(?i)(aadhaar[^0-9\\n]{0,20})(\\d{4}\\s?\\d{4}\\s?\\d{4})");

    private LogRedactor() {
    }

    public static String redact(String message) {
        if (message == null || message.isEmpty()) {
            return message;
        }
        String out = JWT.matcher(message).replaceAll("[redacted]");
        out = BEARER.matcher(out).replaceAll("Bearer [redacted]");
        out = BASIC.matcher(out).replaceAll("Basic [redacted]");
        out = SECRET_FIELD.matcher(out).replaceAll("$1$2[redacted]");
        out = RAZORPAY_KEY.matcher(out).replaceAll("[redacted]");
        out = QUERY_TEXT.matcher(out).replaceAll("$1[redacted]");
        out = QUERY_NUMBER.matcher(out).replaceAll("$1[redacted]");
        out = EMAIL.matcher(out).replaceAll("[email]");
        out = PHONE.matcher(out).replaceAll("[phone]");
        out = OTP.matcher(out).replaceAll("$1[redacted]");
        out = AADHAAR.matcher(out).replaceAll("$1[redacted]");
        return out;
    }
}
