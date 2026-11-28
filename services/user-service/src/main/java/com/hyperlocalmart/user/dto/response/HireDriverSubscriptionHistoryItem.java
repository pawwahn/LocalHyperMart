package com.hyperlocalmart.user.dto.response;

import lombok.Builder;
import lombok.Value;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

@Value
@Builder
public class HireDriverSubscriptionHistoryItem {
    UUID purchaseId;
    String plan;
    BigDecimal amount;
    String status;
    Instant createdAt;
    Instant paidAt;
}