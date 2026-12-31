package com.hyperlocalmart.town.dto.response;

import com.hyperlocalmart.town.dto.DriverHireAcceptRechargePlan;
import lombok.Builder;
import lombok.Data;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;

@Data
@Builder
public class TownShopSettingsResponse {

    @Builder.Default
    private String themeColor = "#009111";

    @Builder.Default
    private boolean bestDealsEnabled = true;

    @Builder.Default
    private List<Integer> dealPrices = new ArrayList<>(List.of(19, 29, 49, 99));

    @Builder.Default
    private BigDecimal platformFee = BigDecimal.ZERO;

    @Builder.Default
    private boolean codEnabled = true;

    @Builder.Default
    private boolean upiEnabled = true;

    @Builder.Default
    private BigDecimal codCharge = BigDecimal.ZERO;

    @Builder.Default
    private String deliveryWindowStart = "17:00";

    @Builder.Default
    private String deliveryWindowEnd = "19:00";

    @Builder.Default
    private boolean laundryEnabled = false;

    @Builder.Default
    private boolean beautyEnabled = false;

    @Builder.Default
    private boolean diagnosticsEnabled = false;

    @Builder.Default
    private boolean foodDeliveryEnabled = false;

    @Builder.Default
    private boolean driverHireEnabled = false;

    @Builder.Default
    private BigDecimal driverHireBookingFee = BigDecimal.ZERO;

    @Builder.Default
    private BigDecimal driverHireDriverBookingFee = BigDecimal.ZERO;

    /** Resolved per-trip fee (₹) shown to drivers (town override or platform default). */
    @Builder.Default
    private BigDecimal driverHireDriverPerTripFee = BigDecimal.ZERO;

    /** Resolved monthly driver subscription (₹) for this town. */
    @Builder.Default
    private BigDecimal driverHireMonthlySubscriptionAmount = BigDecimal.ZERO;

    /** Resolved yearly driver subscription (₹) for this town. */
    @Builder.Default
    private BigDecimal driverHireYearlySubscriptionAmount = BigDecimal.ZERO;

    /**
     * When true, drivers choose monthly/yearly subscription after approval. When false, accept top-up packs apply.
     */
    @Builder.Default
    private boolean driverHireSubscriptionModeEnabled = false;

    /** Active accept top-up packs for this town (resolved; for driver register / buyer transparency). */
    @Builder.Default
    private List<DriverHireAcceptRechargePlan> driverHireAcceptRechargePlans = new ArrayList<>();

    /** Driver search ring step (km); town override or platform default. */
    @Builder.Default
    private BigDecimal driverHireSearchRingKm = new BigDecimal("5");

    /** Max driver search radius (km) from buyer anchor. */
    @Builder.Default
    private BigDecimal driverHireSearchMaxRadiusKm = new BigDecimal("50");

    @Builder.Default
    private BigDecimal driverHireSecurityDepositAmount = new BigDecimal("1000");

    @Builder.Default
    private BigDecimal driverHireNoShowPenaltyAmount = new BigDecimal("500");

    @Builder.Default
    private int driverHireNoShowGraceMinutes = 90;

    @Builder.Default
    private int driverHireDutyReminderMinutesBefore = 60;

    @Builder.Default
    private BigDecimal driverHireRouteAvgSpeedKmh = new BigDecimal("65");

    @Builder.Default
    private BigDecimal driverHireRouteFeasibilityBufferHours = new BigDecimal("3");

    @Builder.Default
    private boolean groceryEnabled = true;

    /** Hotel may fulfil via own staff (vendor portal); buyers default to hub delivery at checkout. */
    @Builder.Default
    private boolean vendorAgentDeliveryEnabled = false;

    @Builder.Default
    private BigDecimal diagnosticsPlatformFeeFlat = BigDecimal.ZERO;

    @Builder.Default
    private boolean diagnosticsCodEnabled = true;

    @Builder.Default
    private BigDecimal diagnosticsCodSurchargeAmount = BigDecimal.ZERO;

    @Builder.Default
    private boolean homeServicesEnabled = false;

    @Builder.Default
    private boolean homeServicesCodEnabled = true;

    @Builder.Default
    private boolean homeServicesUpiEnabled = true;

    @Builder.Default
    private BigDecimal homeServicesPlatformFeeFlat = BigDecimal.ZERO;

    @Builder.Default
    private BigDecimal homeServicesBookingFeeFlat = BigDecimal.ZERO;

    @Builder.Default
    private BigDecimal homeServicesCodSurchargeAmount = BigDecimal.ZERO;

    @Builder.Default
    private boolean servicesFreeCancelBeforeTravel = true;

    @Builder.Default
    private BigDecimal homeServicesLabourCommissionPercent = new BigDecimal("15.00");

    @Builder.Default
    private BigDecimal instaAssistBuyerCommissionPercent = BigDecimal.ZERO;

    @Builder.Default
    private BigDecimal instaAssistLabourCommissionPercent = new BigDecimal("15.00");

    @Builder.Default
    private boolean hubTechnicianApprovalEnabled = false;

    @Builder.Default
    private boolean hubTechnicianRosterEnabled = false;

    @Builder.Default
    private int inviteRingMinutes = 2;

    @Builder.Default
    private BigDecimal beautyMinPrepayAmount = BigDecimal.ZERO;

    @Builder.Default
    private BigDecimal beautyParlourPaymentFee = BigDecimal.ZERO;

    /** Glam scratch card (buyer checkout promo). */
    @Builder.Default
    private boolean beautyScratchEnabled = false;

    @Builder.Default
    private String beautyScratchPrepayFilter = "BOTH";

    @Builder.Default
    private BigDecimal beautyScratchRewardMax = BigDecimal.ZERO;

    @Builder.Default
    private BigDecimal beautyScratchRewardMin = BigDecimal.ZERO;

    @Builder.Default
    private BigDecimal beautyScratchMinOrderAmount = BigDecimal.ZERO;

    @Builder.Default
    private boolean beautyScratchPartialEnabled = false;

    @Builder.Default
    private BigDecimal beautyScratchPartialRewardMax = BigDecimal.ZERO;

    @Builder.Default
    private BigDecimal beautyScratchPartialRewardMin = BigDecimal.ZERO;

    @Builder.Default
    private BigDecimal beautyScratchPartialMinPrepayAmount = BigDecimal.ZERO;

    /** Buyer checkout promo (may differ from actual scratch rewardMax). */
    @Builder.Default
    private BigDecimal beautyScratchRewardDisplayMax = BigDecimal.ZERO;

    @Builder.Default
    private BigDecimal beautyScratchPartialRewardDisplayMax = BigDecimal.ZERO;
}
