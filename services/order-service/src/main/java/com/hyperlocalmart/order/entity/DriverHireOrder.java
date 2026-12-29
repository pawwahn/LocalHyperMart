package com.hyperlocalmart.order.entity;

import com.hyperlocalmart.common.domain.BaseAuditEntity;
import com.hyperlocalmart.order.driverhire.DriverHireOrderStatus;
import com.hyperlocalmart.order.driverhire.DriverHireTripType;
import jakarta.persistence.*;
import lombok.*;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "driver_hire_orders")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class DriverHireOrder extends BaseAuditEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "order_number", nullable = false, unique = true, length = 24)
    private String orderNumber;

    @Column(name = "town_id", nullable = false)
    private UUID townId;

    @Column(name = "buyer_id", nullable = false)
    private UUID buyerId;

    @Column(name = "buyer_phone", nullable = false, length = 20)
    private String buyerPhone;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 40)
    private DriverHireOrderStatus status;

    @Column(name = "payment_status", nullable = false, length = 24)
    private String paymentStatus;

    @Column(name = "platform_fee_amount", nullable = false, precision = 12, scale = 2)
    private BigDecimal platformFeeAmount;

    @Column(name = "wallet_applied_amount", nullable = false, precision = 12, scale = 2)
    @Builder.Default
    private BigDecimal walletAppliedAmount = BigDecimal.ZERO;

    @Column(name = "assigned_driver_user_id")
    private UUID assignedDriverUserId;

    @Column(name = "pickup_text", nullable = false, length = 500)
    private String pickupText;

    @Column(name = "drop_text", nullable = false, length = 500)
    private String dropText;

    @Column(name = "pickup_latitude", precision = 9, scale = 6)
    private BigDecimal pickupLatitude;

    @Column(name = "pickup_longitude", precision = 9, scale = 6)
    private BigDecimal pickupLongitude;

    @Column(name = "drop_latitude", precision = 9, scale = 6)
    private BigDecimal dropLatitude;

    @Column(name = "drop_longitude", precision = 9, scale = 6)
    private BigDecimal dropLongitude;

    @Column(name = "route_one_way_km", precision = 8, scale = 2)
    private BigDecimal routeOneWayKm;

    @Column(name = "schedule_risk_warning", nullable = false)
    @Builder.Default
    private boolean scheduleRiskWarning = false;

    @Column(name = "schedule_risk_message", length = 500)
    private String scheduleRiskMessage;

    @Enumerated(EnumType.STRING)
    @Column(name = "trip_type", nullable = false, length = 20)
    @Builder.Default
    private DriverHireTripType tripType = DriverHireTripType.ROUND_TRIP;

    @Column(name = "trip_start_at", nullable = false)
    private Instant tripStartAt;

    @Column(name = "trip_end_at")
    private Instant tripEndAt;

    @Column(name = "return_at")
    private Instant returnAt;

    @Column(name = "acceptance_round", nullable = false)
    @Builder.Default
    private int acceptanceRound = 0;

    @Column(name = "acceptance_round_limit", nullable = false)
    @Builder.Default
    private int acceptanceRoundLimit = 5;

    @Column(name = "acceptance_deadline_at")
    private Instant acceptanceDeadlineAt;

    @Column(name = "acceptance_exhausted", nullable = false)
    @Builder.Default
    private boolean acceptanceExhausted = false;

    @Column(name = "refund_credited", nullable = false)
    @Builder.Default
    private boolean refundCredited = false;

    @Column(name = "placed_at", nullable = false)
    private Instant placedAt;

    @Column(name = "trip_started_at")
    private Instant tripStartedAt;

    @Column(name = "completed_at")
    private Instant completedAt;

    @Column(name = "search_latitude", precision = 9, scale = 6)
    private BigDecimal searchLatitude;

    @Column(name = "search_longitude", precision = 9, scale = 6)
    private BigDecimal searchLongitude;

    @Column(name = "search_radius_km", precision = 6, scale = 2)
    private BigDecimal searchRadiusKm;

    @Column(name = "pre_trip_reminder_sent_at")
    private Instant preTripReminderSentAt;

    @Column(name = "trip_start_nudge_sent_at")
    private Instant tripStartNudgeSentAt;

    @Column(name = "no_show_warning_sent_at")
    private Instant noShowWarningSentAt;

    @Column(name = "driver_no_show_at")
    private Instant driverNoShowAt;

    @Column(name = "no_show_penalty_amount", precision = 12, scale = 2)
    private BigDecimal noShowPenaltyAmount;

    @Column(name = "no_show_penalty_deducted", precision = 12, scale = 2)
    private BigDecimal noShowPenaltyDeducted;
}