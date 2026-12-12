package com.hyperlocalmart.catalog.dto.response;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class CatalogItemResponse {

    private UUID listingId;
    private UUID masterItemId;
    private UUID categoryId;
    private String category;
    private String name;
    private String unit;
    private String shopName;
    /** MALE | FEMALE | UNISEX — who the vendor serves. */
    private String serviceFor;
    private UUID vendorId;
    private BigDecimal mrp;
    private BigDecimal price;
    private BigDecimal discountPrice;
    private BigDecimal specialDiscountPrice;
    private BigDecimal effectivePrice;
    private boolean specialOfferActive;
    private String vendorNote;
    /** Primary image (sort order 0); kept for older clients. */
    private String imageUrl;
    /** Up to 10 master-item images, ordered by sort_order. */
    private List<String> imageUrls;
    private BigDecimal avgRating;
    private int ratingCount;
    /** True when this listing was taken from the buyer's previous orders. */
    @Builder.Default
    private boolean fromPreviousOrder = false;

    /** True when vendor marked the listing visible but not purchasable. */
    @Builder.Default
    private boolean outOfStock = false;

    private String hsnCode;
    private BigDecimal gstPercent;
    private BigDecimal cessPercent;
    private boolean priceIncludesTax;
    private String countryOfOrigin;
}
