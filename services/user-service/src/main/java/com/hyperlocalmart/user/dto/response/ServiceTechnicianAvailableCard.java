package com.hyperlocalmart.user.dto.response;

import lombok.Builder;
import lombok.Data;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

@Data
@Builder
public class ServiceTechnicianAvailableCard {
    private UUID profileId;
    private UUID userId;
    private UUID townId;
    private String displayName;
    private String phone;
    private List<String> skills;
    private BigDecimal displayRating;
    private Integer ratingCount;
}