package com.hyperlocalmart.payment.client.dto;

import lombok.Builder;
import lombok.Value;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

@Value
@Builder
public class HireDriverAcceptRechargeLedgerRow {

    UUID purchaseId;
    UUID userId;
    UUID townId;
    UUID paymentId;
    BigDecimal amount;
    BigDecimal packAmount;
    BigDecimal securityDepositAmount;
    String planLabel;
    int acceptCredits;
    Instant paidAt;
    String driverPhone;
}