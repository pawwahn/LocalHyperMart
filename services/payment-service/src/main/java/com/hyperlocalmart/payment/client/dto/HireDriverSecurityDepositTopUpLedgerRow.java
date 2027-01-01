package com.hyperlocalmart.payment.client.dto;

import lombok.Builder;
import lombok.Data;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

@Data
@Builder
public class HireDriverSecurityDepositTopUpLedgerRow {

    private UUID purchaseId;
    private UUID userId;
    private UUID townId;
    private UUID paymentId;
    private BigDecimal amount;
    private Instant paidAt;
    private String driverPhone;
}