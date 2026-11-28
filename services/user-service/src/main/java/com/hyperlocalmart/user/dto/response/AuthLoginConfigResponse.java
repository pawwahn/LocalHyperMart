package com.hyperlocalmart.user.dto.response;

import lombok.Builder;
import lombok.Data;

@Data
@Builder
public class AuthLoginConfigResponse {

    /** Phone + SMS OTP only (no password on sign-in). Register / forgot-password still use passwords. */
    private boolean passwordlessLogin;

    /** When passwordless is off, password login may still require SMS OTP after password. */
    private boolean loginRequiresOtp;
}