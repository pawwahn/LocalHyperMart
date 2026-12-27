package com.hyperlocalmart.order.driverhire;

import lombok.Builder;

import java.math.BigDecimal;

@Builder
public record DriverHireSearchContext(
        double anchorLatitude,
        double anchorLongitude,
        BigDecimal searchRadiusKm,
        BigDecimal ringStepKm,
        BigDecimal maxSearchRadiusKm) {}