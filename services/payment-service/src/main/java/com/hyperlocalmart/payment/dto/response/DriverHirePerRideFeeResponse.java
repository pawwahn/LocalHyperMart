package com.hyperlocalmart.payment.dto.response;

import lombok.Builder;
import lombok.Value;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

@Value
@Builder
public class DriverHirePerRideFeeResponse {
    UUID orderId;
    String orderNumber;
    BigDecimal amount;
    Instant recordedAt;
    boolean billedToDriver;
}