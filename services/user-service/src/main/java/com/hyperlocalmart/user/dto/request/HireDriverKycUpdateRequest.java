package com.hyperlocalmart.user.dto.request;

import jakarta.validation.constraints.NotNull;
import lombok.Data;

import java.util.UUID;

@Data
public class HireDriverKycUpdateRequest {

    @NotNull
    private UUID aadhaarMediaId;

    @NotNull
    private UUID drivingLicenseMediaId;
}