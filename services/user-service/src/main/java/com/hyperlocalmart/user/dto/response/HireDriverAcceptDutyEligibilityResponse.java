package com.hyperlocalmart.user.dto.response;

import lombok.Builder;
import lombok.Value;

import java.math.BigDecimal;

@Value
@Builder
public class HireDriverAcceptDutyEligibilityResponse {
    boolean eligible;
    String message;
    BigDecimal securityDepositBalance;
    BigDecimal securityDepositRequired;
    BigDecimal topUpDue;
    BigDecimal noShowPenaltyAmount;
}