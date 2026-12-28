package com.hyperlocalmart.catalog.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.Data;

import java.util.UUID;

@Data
public class CreateCategoryRequest {

    @NotBlank
    @Size(max = 100)
    private String name;

    @Size(max = 500)
    private String description;

    /** When set, this row is a sub-category of the given top-level category. */
    private UUID parentId;

    /**
     * On update, parent is applied when this is true or parentId is set.
     * Omit both to keep the current parent (rename-only clients).
     */
    private Boolean applyParent;

    /** Top-level category only — which home aisle line this category belongs to. */
    private UUID categoryLineId;

    /** On update, line is applied when this is true or categoryLineId is set. */
    private Boolean applyCategoryLine;
}
