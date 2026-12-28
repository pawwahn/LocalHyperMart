package com.hyperlocalmart.user.entity;

public enum PhoneOtpPurpose {
    REGISTER,
    /** Hire-driver self-registration on delivery portal (DLT template KYKDRG). */
    HIRE_DRIVER_REGISTER,
    /** Technician / InstaAssist self-registration on delivery portal (DLT template KYKSVC). */
    SERVICE_TECHNICIAN_REGISTER,
    LOGIN,
    PASSWORD_RESET,
    ACTIVATE
}