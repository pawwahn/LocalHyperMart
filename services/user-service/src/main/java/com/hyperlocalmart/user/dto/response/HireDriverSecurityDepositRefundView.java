package com.hyperlocalmart.user.dto.response;

import lombok.Builder;
import lombok.Data;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

@Data
@Builder
public class HireDriverSecurityDepositRefundView {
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
    private String driverNote;
    private UUID settlementId;
    private Instant requestedAt;
    private Instant paidAt;
}