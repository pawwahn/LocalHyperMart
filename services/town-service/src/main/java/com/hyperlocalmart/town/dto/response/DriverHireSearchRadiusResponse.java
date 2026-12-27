package com.hyperlocalmart.town.dto.response;

import lombok.Builder;
import lombok.Data;

import java.math.BigDecimal;

@Data
@Builder
public class DriverHireSearchRadiusResponse {
    /** Each “widen search” step (km). */
    private BigDecimal ringKm;
    /** Furthest town center distance to include drivers (km). */
    private BigDecimal maxRadiusKm;
}