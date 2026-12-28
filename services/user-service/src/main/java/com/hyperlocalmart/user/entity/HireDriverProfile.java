package com.hyperlocalmart.user.entity;

import com.hyperlocalmart.common.domain.BaseAuditEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

@Entity
@Table(name = "hire_driver_profiles")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class HireDriverProfile extends BaseAuditEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "user_id", nullable = false, unique = true)
    private UUID userId;

    @Column(name = "town_id", nullable = false)
    private UUID townId;

    @Column(name = "display_name", nullable = false, length = 150)
    private String displayName;

    @Column(name = "emergency_contact_name", nullable = false, length = 150)
    private String emergencyContactName;

    @Column(name = "emergency_contact_phone", nullable = false, length = 20)
    private String emergencyContactPhone;

    @Column(name = "aadhaar_number", nullable = false, length = 12)
    private String aadhaarNumber;

    @Column(name = "driving_license_number", nullable = false, length = 32)
    private String drivingLicenseNumber;

    @Column(name = "driving_license_valid_until")
    private LocalDate drivingLicenseValidUntil;

    @Column(name = "aadhaar_media_id")
    private UUID aadhaarMediaId;

    @Column(name = "driving_license_media_id")
    private UUID drivingLicenseMediaId;

    @Column(name = "subscription_plan", nullable = false, length = 16)
    @Builder.Default
    private String subscriptionPlan = "MONTHLY";

    @Column(name = "subscription_status", nullable = false, length = 24)
    @Builder.Default
    private String subscriptionStatus = "PENDING_PAYMENT";

    @Column(name = "subscription_valid_until")
    private Instant subscriptionValidUntil;

    /** When the driver accepted per-ride town fee terms before subscription checkout. */
    @Column(name = "per_ride_fee_acknowledged_at")
    private Instant perRideFeeAcknowledgedAt;

    @Column(name = "per_ride_fee_ack_plan", length = 64)
    private String perRideFeeAckPlan;

    @Enumerated(EnumType.STRING)
    @Column(name = "approval_status", nullable = false, length = 24)
    @Builder.Default
    private HireDriverApprovalStatus approvalStatus = HireDriverApprovalStatus.PENDING;

    @Column(name = "rejection_reason", length = 500)
    private String rejectionReason;

    @Column(name = "online_status", nullable = false)
    @Builder.Default
    private boolean onlineStatus = false;

    @Column(name = "display_rating", nullable = false, precision = 3, scale = 2)
    @Builder.Default
    private BigDecimal displayRating = new BigDecimal("4.50");

    @Column(name = "rate_per_day", nullable = false, precision = 12, scale = 2)
    @Builder.Default
    private BigDecimal ratePerDay = BigDecimal.ZERO;

    @Column(name = "rate_per_hour", nullable = false, precision = 12, scale = 2)
    @Builder.Default
    private BigDecimal ratePerHour = BigDecimal.ZERO;

    @Column(name = "rate_per_6_hours", nullable = false, precision = 12, scale = 2)
    @Builder.Default
    private BigDecimal ratePer6Hours = BigDecimal.ZERO;

    @Column(name = "rate_per_12_hours", nullable = false, precision = 12, scale = 2)
    @Builder.Default
    private BigDecimal ratePer12Hours = BigDecimal.ZERO;

    @Column(name = "rate_night_stay_per_day", nullable = false, precision = 12, scale = 2)
    @Builder.Default
    private BigDecimal rateNightStayPerDay = BigDecimal.ZERO;

    @Column(name = "rate_night_per_hour", nullable = false, precision = 12, scale = 2)
    @Builder.Default
    private BigDecimal rateNightPerHour = BigDecimal.ZERO;

    @Column(name = "service_charge", nullable = false, precision = 12, scale = 2)
    @Builder.Default
    private BigDecimal serviceCharge = BigDecimal.ZERO;

    @Column(name = "experience_years", nullable = false, precision = 5, scale = 2)
    @Builder.Default
    private BigDecimal experienceYears = BigDecimal.ZERO;

    @Column(name = "experience_notes", length = 500)
    private String experienceNotes;

    /** Driver can halt / overnight with customer (overnight trips). */
    @Column(name = "halting_available", nullable = false)
    @Builder.Default
    private boolean haltingAvailable = false;

    @Column(name = "security_deposit_balance", nullable = false, precision = 12, scale = 2)
    @Builder.Default
    private BigDecimal securityDepositBalance = BigDecimal.ZERO;
}