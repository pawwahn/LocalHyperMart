package com.hyperlocalmart.user.dto.request;

import jakarta.validation.constraints.NotNull;
import lombok.Data;

import java.util.UUID;

@Data
public class ServiceTechnicianSecurityDepositRefundPaidRequest {
    @NotNull
    private UUID refundRequestId;
    @NotNull
    private UUID settlementId;
}