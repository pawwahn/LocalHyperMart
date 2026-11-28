package com.hyperlocalmart.town.dto.request;

import jakarta.validation.constraints.DecimalMin;
import lombok.Data;

import java.math.BigDecimal;

@Data
public class PatchTownDriverHireRequest {

    @DecimalMin("0.0")
    private BigDecimal driverHireBookingFee;

    @DecimalMin("0.0")
    private BigDecimal driverHireDriverBookingFee;

    @DecimalMin("0.0")
    private BigDecimal driverHireMonthlySubscriptionAmount;

    @DecimalMin("0.0")
    private BigDecimal driverHireYearlySubscriptionAmount;
}