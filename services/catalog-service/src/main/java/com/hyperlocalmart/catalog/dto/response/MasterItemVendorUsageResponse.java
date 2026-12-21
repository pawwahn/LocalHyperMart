package com.hyperlocalmart.catalog.dto.response;

import lombok.Builder;
import lombok.Data;

import java.util.UUID;

@Data
@Builder
public class MasterItemVendorUsageResponse {

    private UUID listingId;
    private UUID vendorId;
    private UUID shopId;
    private String shopName;
    private UUID townId;
    private boolean active;
}
