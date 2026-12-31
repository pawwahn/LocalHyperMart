package com.hyperlocalmart.payment.dto.response;

import lombok.Builder;
import lombok.Value;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

@Value
@Builder
public class WalletLoadSummaryResponse {
    UUID id;
    String orderNumber;
    BigDecimal amount;
    String status;
    Instant createdAt;
    Instant creditedAt;
}