package com.hyperlocalmart.payment.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import lombok.Data;

import java.math.BigDecimal;
import java.util.UUID;

@Data
public class RecordDriverHirePerRideFeeRequest {

    @NotNull
    private UUID orderId;

    @NotNull
    private UUID townId;

    @NotNull
    private UUID driverUserId;

    @NotBlank
    private String orderNumber;

    @NotNull
    private BigDecimal amount;
}