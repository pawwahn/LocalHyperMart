package com.hyperlocalmart.catalog.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.Data;

@Data
public class CreateCategoryLineRequest {

    @NotBlank
    @Size(max = 100)
    private String name;

    @Size(max = 200)
    private String tagline;

    private Integer sortOrder;

    @Size(max = 20)
    private String accentColor;

    @Size(max = 16)
    private String iconEmoji;
}