package com.hyperlocalmart.notification.sms;

public record SmsDeliveryResult(boolean sent, String providerRef, String failureReason) {

    private static final String STUB_PREFIX = "dev-stub-";

    public static SmsDeliveryResult stub(String ref) {
        return new SmsDeliveryResult(true, ref, null);
    }

    public static SmsDeliveryResult sent(String providerRef) {
        return new SmsDeliveryResult(true, providerRef, null);
    }

    public static SmsDeliveryResult failed(String reason) {
        return new SmsDeliveryResult(false, null, reason);
    }

    public static boolean isStubRef(String ref) {
        return ref != null && ref.startsWith(STUB_PREFIX);
    }
}