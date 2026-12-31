package com.hyperlocalmart.town.entity;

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
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

@Entity
@Table(name = "platform_home_services_settings")
@Getter
@Setter
public class PlatformHomeServicesSettings {

    @Id
    private UUID id;

    @Column(name = "home_services_master_enabled", nullable = false)
    private boolean homeServicesMasterEnabled;

    @Column(name = "services_cod_enabled", nullable = false)
    private boolean servicesCodEnabled;

    @Column(name = "services_upi_enabled", nullable = false)
    private boolean servicesUpiEnabled;

    @Column(name = "services_platform_fee_flat", nullable = false, precision = 12, scale = 2)
    private BigDecimal servicesPlatformFeeFlat;

    /** Fixed booking fee for repair categories (not InstaAssist booker %). */
    @Column(name = "services_booking_fee_flat", nullable = false, precision = 12, scale = 2)
    private BigDecimal servicesBookingFeeFlat = BigDecimal.ZERO;

    @Column(name = "services_cod_surcharge_amount", nullable = false, precision = 12, scale = 2)
    private BigDecimal servicesCodSurchargeAmount;

    @Column(name = "services_free_cancel_before_travel", nullable = false)
    private boolean servicesFreeCancelBeforeTravel;

    @Column(name = "hub_walk_in_enabled", nullable = false)
    private boolean hubWalkInEnabled;

    @Column(name = "female_helper_enabled", nullable = false)
    private boolean femaleHelperEnabled;

    @Column(name = "warranty_days", nullable = false)
    private int warrantyDays;

    @Column(name = "labour_commission_percent", nullable = false, precision = 5, scale = 2)
    private BigDecimal labourCommissionPercent;

    @Column(name = "insta_assist_buyer_commission_percent", nullable = false, precision = 5, scale = 2)
    private BigDecimal instaAssistBuyerCommissionPercent;

    @Column(name = "insta_assist_labour_commission_percent", nullable = false, precision = 5, scale = 2)
    private BigDecimal instaAssistLabourCommissionPercent;

    /** When true, town hub admins can approve or reject technician applications with a comment. */
    @Column(name = "hub_technician_approval_enabled", nullable = false)
    private boolean hubTechnicianApprovalEnabled;

    /** Minutes an HSP invite stays open before remaining technicians are re-rung. */
    @Column(name = "invite_ring_minutes", nullable = false)
    private int inviteRingMinutes = 2;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "catalog_json", nullable = false, columnDefinition = "jsonb")
    private Map<String, Object> catalogJson = new LinkedHashMap<>();

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @Column(name = "updated_by")
    private UUID updatedBy;
}