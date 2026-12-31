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
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

@Entity
@Table(name = "service_technician_profiles")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ServiceTechnicianProfile extends BaseAuditEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "user_id", nullable = false, unique = true)
    private UUID userId;

    @Column(name = "town_id", nullable = false)
    private UUID townId;

    @Column(name = "display_name", nullable = false, length = 150)
    private String displayName;

    @Column(name = "phone_snapshot", length = 20)
    private String phoneSnapshot;

    @Column(name = "aadhaar_number", length = 12)
    private String aadhaarNumber;

    @Column(name = "bank_account", length = 32)
    private String bankAccount;

    @Column(name = "ifsc", length = 11)
    private String ifsc;

    @Column(name = "upi_phone", length = 10)
    private String upiPhone;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "upi_apps", nullable = false, columnDefinition = "jsonb")
    @Builder.Default
    private List<String> upiApps = new ArrayList<>();

    @Enumerated(EnumType.STRING)
    @Column(name = "approval_status", nullable = false, length = 24)
    @Builder.Default
    private ServiceTechnicianApprovalStatus approvalStatus = ServiceTechnicianApprovalStatus.PENDING;

    @Column(name = "rejection_reason", length = 500)
    private String rejectionReason;

    @Column(name = "applied_via", nullable = false, length = 16)
    @Builder.Default
    private String appliedVia = "ADMIN";

    @Column(name = "address_text", length = 500)
    private String addressText;

    @Column(name = "last_moderated_by_role", length = 32)
    private String lastModeratedByRole;

    @Column(name = "online_status", nullable = false)
    @Builder.Default
    private boolean onlineStatus = false;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "skills", nullable = false, columnDefinition = "jsonb")
    @Builder.Default
    private List<String> skills = new ArrayList<>();

    @Column(name = "display_rating", nullable = false, precision = 3, scale = 2)
    @Builder.Default
    private BigDecimal displayRating = new BigDecimal("4.50");

    @Column(name = "rating_count", nullable = false)
    @Builder.Default
    private int ratingCount = 0;

    @Column(name = "security_deposit_balance", nullable = false, precision = 12, scale = 2)
    @Builder.Default
    private BigDecimal securityDepositBalance = BigDecimal.ZERO;
}