package com.hyperlocalmart.catalog.dto.response;

import lombok.Builder;
import lombok.Data;

import java.util.UUID;

@Data
@Builder
public class CategoryResponse {

    private UUID id;
    private String name;
    private String description;
    private UUID parentId;
    private String parentName;
    private UUID categoryLineId;
    private String categoryLineName;
    private String categoryLineTagline;
    private Integer categoryLineSortOrder;
    private UUID imageMediaId;
    private String imageUrl;
    private String status;
    /** Hide-overrides while globally ACTIVE. */
    private long hiddenTownCount;
    /** Show-overrides while globally INACTIVE. */
    private long liveTownCount;
    /** Master items assigned to this category. */
    private long itemCount;
}
