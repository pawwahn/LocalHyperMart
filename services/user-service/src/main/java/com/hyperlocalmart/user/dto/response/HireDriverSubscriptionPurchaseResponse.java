package com.hyperlocalmart.user.dto.response;

import com.hyperlocalmart.user.client.PaymentInitiateClient;
import lombok.Builder;
import lombok.Value;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

@Value
@Builder
public class HireDriverSubscriptionPurchaseResponse {

    UUID purchaseId;
    String plan;
    BigDecimal amount;
    BigDecimal subscriptionAmount;
    BigDecimal securityDepositAmount;
    String status;
    Instant createdAt;
    PaymentInitiateClient.InitiateResult payment;
}