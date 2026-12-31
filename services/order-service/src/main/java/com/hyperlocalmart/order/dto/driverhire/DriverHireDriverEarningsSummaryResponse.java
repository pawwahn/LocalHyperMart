package com.hyperlocalmart.order.dto.driverhire;

import lombok.Builder;
import lombok.Value;

import java.math.BigDecimal;

@Value
@Builder
public class DriverHireDriverEarningsSummaryResponse {
    int tripCount;
    BigDecimal totalEstimatedFare;
    BigDecimal totalKoyakartTripFees;
    /** Estimated customer fare minus per-trip Koyakart charges (cash/working estimate, not a payout statement). */
    BigDecimal netEstimatedEarnings;
    String fromDate;
    String toDate;
    boolean truncated;
}