package com.hyperlocalmart.payment.entity;

public enum SettlementPayeeType {
    VENDOR,
    HUB,
    AGENT,
  /** Chauffeur trip platform fee billed to the driver after trip OTP start. */
    HIRE_DRIVER,
    SERVICE_TECHNICIAN
}
