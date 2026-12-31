package com.hyperlocalmart.user.dto.request;

import lombok.Data;

import java.math.BigDecimal;

@Data
public class ApplyHireDriverRatingAggregateRequest {
    private BigDecimal ratingScore;
    private Integer ratingCount;
}