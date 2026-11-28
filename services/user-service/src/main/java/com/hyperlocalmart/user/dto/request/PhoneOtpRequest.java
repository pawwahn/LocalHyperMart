package com.hyperlocalmart.user.dto.request;

import com.hyperlocalmart.user.entity.PhoneOtpPurpose;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import lombok.Data;

@Data
public class PhoneOtpRequest {

    @NotBlank
    @Pattern(regexp = "^[6-9]\\d{9}$", message = "Invalid Indian mobile number")
    private String phone;

    @NotNull
    private PhoneOtpPurpose purpose;

  /** Optional for buyer REGISTER invite/referral checks. */
    @Size(max = 16)
    private String referralCode;
}