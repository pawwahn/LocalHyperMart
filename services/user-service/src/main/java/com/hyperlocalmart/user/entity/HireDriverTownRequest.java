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

import java.time.LocalDate;
import java.util.UUID;

@Entity
@Table(name = "hire_driver_town_requests")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class HireDriverTownRequest extends BaseAuditEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "requested_town_name", nullable = false, length = 150)
    private String requestedTownName;

    @Column(nullable = false, length = 10)
    private String phone;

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

    @Column(name = "subscription_plan", nullable = false, length = 20)
    private String subscriptionPlan;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    @Builder.Default
    private HireDriverTownRequestStatus status = HireDriverTownRequestStatus.NEW;
}