package com.hyperlocalmart.payment.client.dto;

import lombok.Data;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

@Data
public class HireDriverSubscriptionLedgerRow {
    private UUID purchaseId;
    private UUID userId;
    private UUID townId;
    private UUID paymentId;
    private BigDecimal amount;
    private String plan;
    private Instant paidAt;
    private String driverPhone;
}