package com.hyperlocalmart.town.dto.request;

import com.hyperlocalmart.town.dto.DriverHireAcceptRechargePlan;
import jakarta.validation.constraints.DecimalMin;
import lombok.Data;

import java.math.BigDecimal;
import java.util.List;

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

    /** When &gt; 0, overrides platform driver search ring (km). */
    @DecimalMin("0.0")
    private BigDecimal driverHireSearchRingKm;

    /** When &gt; 0, overrides platform max search radius (km). */
    @DecimalMin("0.0")
    private BigDecimal driverHireSearchMaxRadiusKm;

    @DecimalMin("0.0")
    private BigDecimal driverHireSecurityDepositAmount;

    @DecimalMin("0.0")
    private BigDecimal driverHireNoShowPenaltyAmount;

    private Integer driverHireNoShowGraceMinutes;

    private Integer driverHireDutyReminderMinutesBefore;

    private BigDecimal driverHireRouteAvgSpeedKmh;

    private BigDecimal driverHireRouteFeasibilityBufferHours;

    /** When true (default), drivers see platform top-up plans. */
    private Boolean driverHireAcceptRechargePlansUsePlatformDefault;

    /** Town-only catalog when usePlatformDefault is false. */
    private List<DriverHireAcceptRechargePlan> driverHireAcceptRechargePlans;

    /** When false, town uses platform flag for subscription mode. */
    private Boolean driverHireSubscriptionModeUsePlatformDefault;

    /** Town override when usePlatformDefault is false. */
    private Boolean driverHireSubscriptionModeEnabled;
}