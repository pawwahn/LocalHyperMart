package com.hyperlocalmart.user.dto.response;

import com.hyperlocalmart.user.client.PaymentInitiateClient;
import lombok.Builder;
import lombok.Data;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

@Data
@Builder
public class HireDriverSecurityDepositTopUpPurchaseResponse {

    private UUID purchaseId;
    private BigDecimal amount;
    private BigDecimal topUpDue;
    private String status;
    private Instant createdAt;
    private PaymentInitiateClient.InitiateResult payment;
}