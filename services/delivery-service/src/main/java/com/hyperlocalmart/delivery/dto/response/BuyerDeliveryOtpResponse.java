package com.hyperlocalmart.delivery.dto.response;

import lombok.Builder;
import lombok.Value;

@Value
@Builder
public class BuyerDeliveryOtpResponse {
  /** Present when agent has requested delivery OTP and code is available to show the buyer. */
  String otp;
}