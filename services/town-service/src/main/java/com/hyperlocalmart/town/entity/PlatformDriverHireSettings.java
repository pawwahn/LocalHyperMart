package com.hyperlocalmart.town.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "platform_driver_hire_settings")
@Getter
@Setter
public class PlatformDriverHireSettings {

    @Id
    private UUID id;

    @Column(name = "monthly_subscription_amount", nullable = false, precision = 12, scale = 2)
    private BigDecimal monthlySubscriptionAmount;

    @Column(name = "yearly_subscription_amount", nullable = false, precision = 12, scale = 2)
    private BigDecimal yearlySubscriptionAmount;

    @Column(name = "per_ride_platform_fee", nullable = false, precision = 12, scale = 2)
    private BigDecimal perRidePlatformFee;

    /** When true, trip start/end OTP may also be sent via SMS (push + in-app UI always). */
    @Column(name = "trip_otp_sms_enabled", nullable = false)
    private boolean tripOtpSmsEnabled;

    /** Default driver search ring step (km) for hire-a-driver. */
    @Column(name = "search_ring_km", nullable = false, precision = 6, scale = 2)
    private BigDecimal searchRingKm;

    /** Default max cumulative search radius (km) from buyer anchor. */
    @Column(name = "search_max_radius_km", nullable = false, precision = 6, scale = 2)
    private BigDecimal searchMaxRadiusKm;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @Column(name = "updated_by")
    private UUID updatedBy;
}