package com.hyperlocalmart.payment.entity;

import jakarta.persistence.*;
import lombok.*;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "driver_hire_per_ride_fees")
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class DriverHirePerRideFee {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "order_id", nullable = false, unique = true)
    private UUID orderId;

    @Column(name = "town_id", nullable = false)
    private UUID townId;

    @Column(name = "driver_user_id", nullable = false)
    private UUID driverUserId;

    @Column(name = "order_number", nullable = false, length = 32)
    private String orderNumber;

    @Column(nullable = false, precision = 12, scale = 2)
    private BigDecimal amount;

    @Column(name = "recorded_at", nullable = false)
    private Instant recordedAt;

    @Column(name = "settlement_id")
    private UUID settlementId;
}