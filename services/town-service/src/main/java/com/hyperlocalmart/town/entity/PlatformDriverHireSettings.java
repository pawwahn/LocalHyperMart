package com.hyperlocalmart.town.entity;

import com.hyperlocalmart.town.dto.DriverHireAcceptRechargePlan;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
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

    /** When true, drivers must pay subscription to go online; when false, accept top-up packs apply. */
    @Column(name = "subscription_mode_enabled", nullable = false)
    private boolean subscriptionModeEnabled;

    /** When true, trip start/end OTP may also be sent via SMS (push + in-app UI always). */
    @Column(name = "trip_otp_sms_enabled", nullable = false)
    private boolean tripOtpSmsEnabled;

    /** Default driver search ring step (km) for hire-a-driver. */
    @Column(name = "search_ring_km", nullable = false, precision = 6, scale = 2)
    private BigDecimal searchRingKm;

    /** Default max cumulative search radius (km) from buyer anchor. */
    @Column(name = "search_max_radius_km", nullable = false, precision = 6, scale = 2)
    private BigDecimal searchMaxRadiusKm;

    /** Refundable security collected with subscription; used for no-show deductions. */
    @Column(name = "security_deposit_amount", nullable = false, precision = 12, scale = 2)
    private BigDecimal securityDepositAmount;

    /** Deducted from security deposit when driver accepts but does not start the trip. */
    @Column(name = "no_show_penalty_amount", nullable = false, precision = 12, scale = 2)
    private BigDecimal noShowPenaltyAmount;

    /** Minutes after trip start before marking driver no-show if OTP start never happened. */
    @Column(name = "no_show_grace_minutes", nullable = false)
    private int noShowGraceMinutes;

    /** Push reminder this many minutes before trip_start_at. */
    @Column(name = "duty_reminder_minutes_before", nullable = false)
    private int dutyReminderMinutesBefore;

    /** Assumed road speed (km/h) for schedule-risk hints. */
    @Column(name = "route_avg_speed_kmh", nullable = false, precision = 6, scale = 2)
    private BigDecimal routeAvgSpeedKmh;

    /** Added to computed drive hours before flagging tight schedules. */
    @Column(name = "route_feasibility_buffer_hours", nullable = false, precision = 6, scale = 2)
    private BigDecimal routeFeasibilityBufferHours;

    /** Default driver top-up catalog (pay → accept credits). Towns may override. */
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "accept_recharge_plans_json", nullable = false, columnDefinition = "jsonb")
    private List<DriverHireAcceptRechargePlan> acceptRechargePlans = new ArrayList<>();

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @Column(name = "updated_by")
    private UUID updatedBy;
}