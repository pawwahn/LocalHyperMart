package com.hyperlocalmart.delivery.entity;

import com.hyperlocalmart.common.domain.BaseAuditEntity;
import jakarta.persistence.*;
import lombok.*;

import java.util.UUID;

@Entity
@Table(name = "delivery_agents")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class DeliveryAgent extends BaseAuditEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "user_id", nullable = false)
    private UUID userId;

    @Column(nullable = false)
    private String name;

    @Column(nullable = false, length = 15)
    private String phone;

    @Enumerated(EnumType.STRING)
    @Column(name = "agent_type", nullable = false, length = 20)
    @Builder.Default
    private AgentType agentType = AgentType.HUB;

    @Column(name = "vendor_id")
    private UUID vendorId;

    @Column(name = "shop_id")
    private UUID shopId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 30)
    @Builder.Default
    private AgentStatus status = AgentStatus.ACTIVE;

    @Column(name = "disabled_by")
    private UUID disabledBy;

    /** AADHAAR, VOTER_ID, DRIVING_LICENSE, PAN, OTHER */
    @Column(name = "govt_id_type", length = 30)
    private String govtIdType;

    @Column(name = "govt_id_number", length = 40)
    private String govtIdNumber;

    @Column(name = "reference1_name", length = 120)
    private String reference1Name;

    @Column(name = "reference1_phone", length = 15)
    private String reference1Phone;

    @Column(name = "reference2_name", length = 120)
    private String reference2Name;

    @Column(name = "reference2_phone", length = 15)
    private String reference2Phone;

    /** MANAGER, COLLECTION_AGENT, LAB_TECHNICIAN — diagnostics field staff */
    @Column(name = "lab_title", length = 30)
    private String labTitle;

    @Column(name = "collection_capable", nullable = false)
    @Builder.Default
    private boolean collectionCapable = false;

    /** Super admin: allow delivery-portal login while user account is pending phone SMS activation. */
    @Column(name = "login_without_phone_verification", nullable = false)
    @Builder.Default
    private boolean loginWithoutPhoneVerification = false;
}
