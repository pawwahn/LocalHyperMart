package com.hyperlocalmart.user.dto.response;

import lombok.Builder;
import lombok.Data;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

@Data
@Builder
public class HireDriverTownRequestResponse {

    private UUID id;
    private String requestedTownName;
    private String phone;
    private String displayName;
    private String emergencyContactName;
    private String emergencyContactPhone;
    private String aadhaarMasked;
    private String drivingLicenseNumber;
    private LocalDate drivingLicenseValidUntil;
    private String subscriptionPlan;
    private String status;
    private Instant createdAt;
}