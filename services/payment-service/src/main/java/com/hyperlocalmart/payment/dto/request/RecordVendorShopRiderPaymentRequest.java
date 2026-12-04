package com.hyperlocalmart.payment.dto.request;

import jakarta.validation.constraints.NotNull;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;

@Data
public class RecordVendorShopRiderPaymentRequest {
    @NotNull
    private UUID agentId;
    @NotNull
    private UUID orderId;
    private BigDecimal amount;
    private String paymentMethod;
    private String note;
    /** Bank/UPI date (IST). Defaults to today when omitted. */
    private LocalDate paidOn;
}