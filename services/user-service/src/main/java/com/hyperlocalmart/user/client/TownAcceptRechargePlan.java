package com.hyperlocalmart.user.client;

import lombok.Builder;
import lombok.Value;

import java.math.BigDecimal;
import java.util.UUID;

@Value
@Builder
public class TownAcceptRechargePlan {

    UUID id;
    String label;
    BigDecimal amountInr;
    int acceptCredits;
    int sortOrder;
    boolean active;
}