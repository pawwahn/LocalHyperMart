package com.hyperlocalmart.user.entity;

public enum UserStatus {
    ACTIVE,
    LOCKED,
    DISABLED,
    /** Admin-provisioned login; must complete SMS OTP activation before sign-in. */
    PENDING_PHONE
}
