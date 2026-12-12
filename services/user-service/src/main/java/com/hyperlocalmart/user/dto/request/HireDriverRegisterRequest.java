package com.hyperlocalmart.user.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import lombok.Data;

import java.time.LocalDate;
import java.util.UUID;

@Data
public class HireDriverRegisterRequest {

    @NotBlank
    @Pattern(regexp = "^[0-9]{10}$", message = "Phone must be 10 digits")
    private String phone;

    @NotBlank
    @Size(min = 8, max = 72)
    private String password;

    @NotNull
    private UUID townId;

    @NotBlank
    private String displayName;

    @NotBlank
    private String emergencyContactName;

    @NotBlank
    @Pattern(regexp = "^[0-9]{10}$")
    private String emergencyContactPhone;

    @NotBlank
    @Pattern(regexp = "^[0-9]{12}$", message = "Aadhaar must be 12 digits")
    private String aadhaarNumber;

    @NotBlank
    @Size(max = 32)
    private String drivingLicenseNumber;

    @NotNull
    private LocalDate drivingLicenseValidUntil;

    private UUID aadhaarMediaId;
    private UUID drivingLicenseMediaId;

    /** MONTHLY or YEARLY */
    @NotBlank
    private String subscriptionPlan;

    /** Set when OTP was verified on an earlier registration step (see register-otp/verify). */
    private UUID registerChallengeId;

    /** Legacy: verify OTP at submit time (may expire during multi-step form). */
    private String otp;
}