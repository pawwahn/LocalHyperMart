package com.hyperlocalmart.vendor.dto.response;

import lombok.Builder;
import lombok.Value;

import java.util.UUID;

@Value
@Builder
public class VendorNotifyContactResponse {
    UUID vendorId;
    UUID userId;
    String phone;
}