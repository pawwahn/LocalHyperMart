package com.hyperlocalmart.user.dto.request;

import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import lombok.Data;

import java.util.List;
import java.util.UUID;

@Data
public class UpdateServiceTechnicianAdminRequest {

    @Size(max = 150)
    private String displayName;

    /** Login mobile on the user account (10-digit Indian). */
    @Pattern(regexp = "^$|^[6-9]\\d{9}$", message = "Invalid Indian mobile number")
    private String phone;

    private List<String> skills;

    @Pattern(regexp = "^[0-9]{12}$", message = "Aadhaar must be 12 digits")
    private String aadhaarNumber;

    @Pattern(regexp = "^$|^[0-9]{9,18}$", message = "Bank account must be 9 to 18 digits")
    private String bankAccount;

    @Pattern(regexp = "^$|^[A-Za-z]{4}0[A-Za-z0-9]{6}$", message = "Invalid IFSC")
    private String ifsc;

    @Pattern(regexp = "^$|^[6-9]\\d{9}$", message = "UPI phone must be a 10-digit mobile")
    private String upiPhone;

    private List<String> upiApps;

    private UUID townId;

    @Size(max = 500)
    private String addressText;
}
