package com.hyperlocalmart.user.dto.request;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotNull;
import lombok.Data;

import java.math.BigDecimal;
import java.util.UUID;

@Data
public class HireDriverNoShowPenaltyRequest {

    @NotNull
    private UUID userId;

    @NotNull
    private UUID townId;

    @NotNull
    private UUID orderId;

    @NotNull
    @DecimalMin("0.0")
    private BigDecimal penaltyAmount;

    private String orderNumber;
}