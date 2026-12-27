package com.hyperlocalmart.user.dto.response;

import lombok.Builder;
import lombok.Value;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

@Value
@Builder
public class HireDriverSecurityLedgerItem {
    UUID id;
    String entryType;
    BigDecimal amount;
    BigDecimal balanceAfter;
    UUID orderId;
    String note;
    Instant createdAt;
}