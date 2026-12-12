package com.hyperlocalmart.user.dto.response;

import lombok.Builder;
import lombok.Value;

import java.util.UUID;

@Value
@Builder
public class HireDriverRegisterOtpVerifyResponse {
    UUID registerChallengeId;
    long validForMinutes;
}