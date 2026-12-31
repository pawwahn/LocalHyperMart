package com.hyperlocalmart.user.dto.request;

import jakarta.validation.constraints.NotNull;
import lombok.Data;

import java.math.BigDecimal;
import java.util.UUID;

@Data
public class ServiceTechnicianNoShowPenaltyRequest {
    @NotNull
    private UUID userId;
    @NotNull
    private UUID townId;
    private UUID orderId;
    private String orderNumber;
    @NotNull
    private BigDecimal penaltyAmount;
}