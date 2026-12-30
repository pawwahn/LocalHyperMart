package com.hyperlocalmart.user.dto.response;

import lombok.Builder;
import lombok.Data;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

@Data
@Builder
public class HireDriverProfileResponse {
    private UUID id;
    private UUID userId;
    private UUID townId;
    private String phone;
    private String displayName;
    private String emergencyContactName;
    private String emergencyContactPhone;
    private String aadhaarMasked;
    private String drivingLicenseNumber;
    private LocalDate drivingLicenseValidUntil;
    private UUID aadhaarMediaId;
    private UUID drivingLicenseMediaId;
    private String subscriptionPlan;
    private String subscriptionStatus;
    private Instant subscriptionValidUntil;
    /** Latest per-ride fee acceptance before subscription payment. */
    private Instant perRideFeeAcknowledgedAt;
    private String perRideFeeAckPlan;
    /** Effective monthly subscription for this driver’s town (₹). */
    private BigDecimal subscriptionMonthlyAmount;
    /** Effective yearly subscription for this driver’s town (₹). */
    private BigDecimal subscriptionYearlyAmount;
    /** When false, driver uses accept top-up packs — no monthly/yearly paywall. */
    private boolean subscriptionModeEnabled;
    /** Accept credits for top-up billing (1 credit per trip accept when enabled). */
    private int acceptCreditsBalance;
    private String approvalStatus;
    /** Login account: ACTIVE, DISABLED, or DELETED (admin-removed). */
    private String accountStatus;
    private String rejectionReason;
    /** Last profile change — KYC upload and moderation both update this. */
    private Instant updatedAt;
    private boolean onlineStatus;
    private BigDecimal displayRating;
    private BigDecimal ratePerDay;
    private BigDecimal ratePerHour;
    private BigDecimal ratePer6Hours;
    private BigDecimal ratePer12Hours;
    private BigDecimal rateNightStayPerDay;
    private BigDecimal rateNightPerHour;
    private BigDecimal serviceCharge;
    private BigDecimal experienceYears;
    private String experienceNotes;
    private List<LocalDate> blockedDates;
    private List<HireDriverBlockedDateView> blockedDateDetails;
    private boolean haltingAvailable;

    private BigDecimal securityDepositBalance;
    private BigDecimal securityDepositRequired;
    /** REQUESTED when driver asked to deregister / refund deposit; PAID after admin payout. */
    private String securityDepositRefundStatus;
    private Instant securityDepositRefundRequestedAt;
    private BigDecimal securityDepositRefundRequestedAmount;
    private BigDecimal securityDepositRefundPenaltiesDeducted;
    private Integer securityDepositRefundPenaltyTripCount;
    private BigDecimal noShowPenaltyAmount;
    private int noShowGraceMinutes;
    private int dutyReminderMinutesBefore;
}