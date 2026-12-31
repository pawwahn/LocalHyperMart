package com.hyperlocalmart.payment.client.dto;

import lombok.Data;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

@Data
public class ServiceTechnicianSecurityDepositRefundRow {
    private UUID id;
    private UUID userId;
    private UUID townId;
    private String displayName;
    private BigDecimal requestedAmount;
    private BigDecimal grossCollectedAmount;
    private BigDecimal penaltiesDeductedAmount;
    private Integer penaltyTripCount;
    private BigDecimal currentDepositBalance;
    private String status;
    private String workerNote;
    private UUID settlementId;
    private Instant requestedAt;
    private Instant paidAt;
}