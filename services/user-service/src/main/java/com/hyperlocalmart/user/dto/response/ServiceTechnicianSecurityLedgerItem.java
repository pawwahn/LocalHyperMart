package com.hyperlocalmart.user.dto.response;

import lombok.Builder;
import lombok.Data;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

@Data
@Builder
public class ServiceTechnicianSecurityLedgerItem {
    private UUID id;
    private String entryType;
    private BigDecimal amount;
    private BigDecimal balanceAfter;
    private UUID orderId;
    private String note;
    private Instant createdAt;
}