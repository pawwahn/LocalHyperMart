package com.hyperlocalmart.user.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import lombok.Data;

import java.util.List;
import java.util.UUID;

@Data
public class ServiceTechnicianApplyRequest {

    @NotBlank
    @Pattern(regexp = "^[6-9]\\d{9}$", message = "Enter a valid 10-digit mobile")
    private String phone;

    @NotBlank
    @Size(min = 8, max = 72)
    private String password;

    @NotNull
    private UUID townId;

    @NotBlank
    private String displayName;

    @NotEmpty
    private List<String> skills;

    @NotBlank
    @Pattern(regexp = "^[0-9]{12}$", message = "Aadhaar must be 12 digits")
    private String aadhaarNumber;

    @Pattern(regexp = "^$|^[0-9]{9,18}$", message = "Bank account must be 9 to 18 digits")
    private String bankAccount;

    @Pattern(regexp = "^$|^[A-Za-z]{4}0[A-Za-z0-9]{6}$", message = "Invalid IFSC")
    private String ifsc;

    @Pattern(regexp = "^$|^[6-9]\\d{9}$", message = "UPI phone must be a 10-digit mobile")
    private String upiPhone;

    private List<String> upiApps;

    @Size(max = 500)
    private String addressText;

    /** Set when OTP was verified on an earlier step (see register-otp/verify). */
    private UUID registerChallengeId;

    /** Optional one-step verify when register-otp/verify was not used. */
    private String otp;
}
