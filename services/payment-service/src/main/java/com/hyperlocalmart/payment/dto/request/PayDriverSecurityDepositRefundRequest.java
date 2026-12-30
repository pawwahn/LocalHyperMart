package com.hyperlocalmart.payment.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import lombok.Data;

import java.util.UUID;

@Data
public class PayDriverSecurityDepositRefundRequest {
    @NotNull
    private UUID refundRequestId;
    @NotBlank
    private String payoutMethod;
    @NotBlank
    private String transactionReference;
    private String transactionNotes;
}