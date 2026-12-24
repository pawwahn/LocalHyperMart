package com.hyperlocalmart.user.dto.response;

import lombok.Builder;
import lombok.Data;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Data
@Builder
public class ServiceTechnicianProfileResponse {
    private UUID id;
    private UUID userId;
    private UUID townId;
    private String phone;
    private String displayName;
    private String aadhaarMasked;
    private String aadhaarNumber;
    private String bankAccountMasked;
    private String bankAccount;
    private String ifsc;
    private String upiPhone;
    private List<String> upiApps;
    private String approvalStatus;
    private String rejectionReason;
    private String appliedVia;
    private String addressText;
    private String lastModeratedByRole;
    private boolean onlineStatus;
    private List<String> skills;
    private Instant updatedAt;
}