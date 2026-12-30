package com.hyperlocalmart.user.entity;

import com.hyperlocalmart.common.domain.BaseAuditEntity;
import jakarta.persistence.*;
import lombok.*;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "hire_driver_security_deposit_refund_requests")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class HireDriverSecurityDepositRefundRequest extends BaseAuditEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "user_id", nullable = false)
    private UUID userId;

    @Column(name = "profile_id", nullable = false)
    private UUID profileId;

    @Column(name = "town_id", nullable = false)
    private UUID townId;

    @Column(name = "requested_amount", nullable = false, precision = 12, scale = 2)
    private BigDecimal requestedAmount;

    @Column(name = "gross_collected_amount", precision = 12, scale = 2)
    private BigDecimal grossCollectedAmount;

    @Column(name = "penalties_deducted_amount", precision = 12, scale = 2)
    private BigDecimal penaltiesDeductedAmount;

    @Column(name = "penalty_trip_count")
    private Integer penaltyTripCount;

    @Column(name = "payout_amount", precision = 12, scale = 2)
    private BigDecimal payoutAmount;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 24)
    private HireDriverSecurityDepositRefundStatus status;

    @Column(name = "driver_note", length = 500)
    private String driverNote;

    @Column(name = "settlement_id")
    private UUID settlementId;

    @Column(name = "requested_at", nullable = false)
    private Instant requestedAt;

    @Column(name = "paid_at")
    private Instant paidAt;

    @Column(name = "cancelled_at")
    private Instant cancelledAt;
}