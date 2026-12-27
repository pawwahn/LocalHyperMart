package com.hyperlocalmart.order.entity;

import com.hyperlocalmart.order.driverhire.DriverHireInviteStatus;
import jakarta.persistence.*;
import lombok.*;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "driver_hire_invites")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class DriverHireInvite {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "order_id", nullable = false)
    private UUID orderId;

    @Column(name = "driver_user_id", nullable = false)
    private UUID driverUserId;

    @Column(name = "round_no", nullable = false)
    private int roundNo;

    @Enumerated(EnumType.STRING)
    @Column(name = "invite_status", nullable = false, length = 24)
  @Builder.Default
    private DriverHireInviteStatus inviteStatus = DriverHireInviteStatus.PENDING;

    @Column(name = "responded_at")
    private Instant respondedAt;

    @Column(name = "no_show_terms_acknowledged_at")
    private Instant noShowTermsAcknowledgedAt;

    @Column(name = "created_at", nullable = false)
    @Builder.Default
    private Instant createdAt = Instant.now();
}