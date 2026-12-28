package com.hyperlocalmart.catalog.dto.response;

import lombok.Builder;
import lombok.Data;

import java.util.UUID;

@Data
@Builder
public class CategoryLineResponse {

    private UUID id;
    private String name;
    private String tagline;
    private int sortOrder;
    private String accentColor;
    private String iconEmoji;
    private String status;
    /** Top-level categories in this line. */
    private long categoryCount;
}