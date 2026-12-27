package com.hyperlocalmart.user.dto.response;

import lombok.Builder;
import lombok.Value;

import java.math.BigDecimal;

@Value
@Builder
public class HireDriverNoShowPenaltyResponse {
    BigDecimal penaltyRequested;
    BigDecimal penaltyDeducted;
    BigDecimal securityDepositBalance;
}