package com.hyperlocalmart.town.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;
import java.util.UUID;

/** Catalog row: pay amountInr once → grant acceptCredits (snapshot stored on purchase). */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class DriverHireAcceptRechargePlan {

    private UUID id;
    private String label;
    private BigDecimal amountInr;
    private Integer acceptCredits;
    private Integer sortOrder;
    private Boolean active;
}