package com.hyperlocalmart.user.dto.request;

import jakarta.validation.constraints.NotNull;
import lombok.Data;

import java.math.BigDecimal;
import java.util.UUID;

@Data
public class ServiceTechnicianSecurityDepositCollectRequest {
    @NotNull
    private UUID userId;
    @NotNull
    private BigDecimal amount;
    private UUID referenceId;
    private String note;
}