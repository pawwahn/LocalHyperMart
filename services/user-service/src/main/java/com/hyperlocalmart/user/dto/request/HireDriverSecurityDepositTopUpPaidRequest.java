package com.hyperlocalmart.user.dto.request;

import jakarta.validation.constraints.NotNull;
import lombok.Data;

import java.math.BigDecimal;
import java.util.UUID;

@Data
public class HireDriverSecurityDepositTopUpPaidRequest {

    @NotNull
    private UUID purchaseId;

    @NotNull
    private UUID userId;

    private UUID paymentId;
    private BigDecimal amount;
    private String gatewayPaymentId;
    private String gatewayOrderId;
}