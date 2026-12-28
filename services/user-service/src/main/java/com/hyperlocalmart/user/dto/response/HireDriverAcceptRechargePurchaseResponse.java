package com.hyperlocalmart.user.dto.response;

import com.hyperlocalmart.user.client.PaymentInitiateClient;
import lombok.Builder;
import lombok.Value;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

@Value
@Builder
public class HireDriverAcceptRechargePurchaseResponse {

    UUID purchaseId;
    UUID planId;
    String planLabel;
    int acceptCredits;
    BigDecimal packAmount;
    BigDecimal securityDepositAmount;
    BigDecimal amount;
    String status;
    Instant createdAt;
    PaymentInitiateClient.InitiateResult payment;
}