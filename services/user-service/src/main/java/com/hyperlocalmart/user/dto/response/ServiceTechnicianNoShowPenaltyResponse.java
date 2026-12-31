package com.hyperlocalmart.user.dto.response;

import lombok.Builder;
import lombok.Data;

import java.math.BigDecimal;

@Data
@Builder
public class ServiceTechnicianNoShowPenaltyResponse {
    private BigDecimal penaltyRequested;
    private BigDecimal penaltyDeducted;
    private BigDecimal securityDepositBalance;
}