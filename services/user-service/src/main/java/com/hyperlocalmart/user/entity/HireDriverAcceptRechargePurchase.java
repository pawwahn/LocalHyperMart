package com.hyperlocalmart.user.entity;

import jakarta.persistence.*;
import lombok.*;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "hire_driver_accept_recharge_purchases")
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class HireDriverAcceptRechargePurchase {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "user_id", nullable = false)
    private UUID userId;

    @Column(name = "profile_id", nullable = false)
    private UUID profileId;

    @Column(name = "town_id", nullable = false)
    private UUID townId;

    @Column(name = "plan_id", nullable = false)
    private UUID planId;

    @Column(name = "plan_label", length = 64)
    private String planLabel;

    @Column(name = "pack_amount", nullable = false, precision = 12, scale = 2)
    private BigDecimal packAmount;

    @Column(name = "accept_credits", nullable = false)
    private int acceptCredits;

    @Column(name = "security_deposit_amount", nullable = false, precision = 12, scale = 2)
    @Builder.Default
    private BigDecimal securityDepositAmount = BigDecimal.ZERO;

    @Column(nullable = false, precision = 12, scale = 2)
    private BigDecimal amount;

    @Column(nullable = false, length = 24)
    private String status;

    @Column(name = "gateway_order_id", length = 128)
    private String gatewayOrderId;

    @Column(name = "payment_id")
    private UUID paymentId;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "paid_at")
    private Instant paidAt;

    @Column(name = "per_ride_fee_acknowledged_at")
    private Instant perRideFeeAcknowledgedAt;
}