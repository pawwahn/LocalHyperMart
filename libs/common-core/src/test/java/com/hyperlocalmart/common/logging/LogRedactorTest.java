package com.hyperlocalmart.common.logging;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;

class LogRedactorTest {

    @Test
    void redactsSecretsAndCustomerData() {
        String raw = "Phone OTP LOGIN for 9876543210: 123456 apiKey=supersecret "
                + "Bearer abcdefghij.token email buyer@example.com rzp_test_AbCdEf123456 "
                + "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.signaturevalue "
                + "text=Your+OTP+is+999999&number=919876543210 aadhaar 1234 5678 9012";
        String out = LogRedactor.redact(raw);
        assertFalse(out.contains("9876543210"));
        assertFalse(out.contains("123456"));
        assertFalse(out.contains("supersecret"));
        assertFalse(out.contains("buyer@example.com"));
        assertFalse(out.contains("rzp_test_"));
        assertFalse(out.contains("eyJhbGci"));
        assertFalse(out.contains("999999"));
        assertFalse(out.contains("919876543210"));
        assertFalse(out.contains("1234 5678 9012"));
        assertEquals(null, LogRedactor.redact(null));
    }

    @Test
    void leavesOperationalIds() {
        String raw = "order 44f6a35 paymentId=3fa85f64-5717-4562-b3fc-2c963f66afa6 amount=199";
        assertEquals(raw, LogRedactor.redact(raw));
    }
}
