package com.hyperlocalmart.user.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "hire_driver_accept_wallet")
@Getter
@Setter
public class HireDriverAcceptWallet {

    @Id
    @Column(name = "user_id", nullable = false)
    private UUID userId;

    @Column(nullable = false)
    private int balance;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;
}