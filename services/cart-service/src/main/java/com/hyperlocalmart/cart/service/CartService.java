package com.hyperlocalmart.cart.service;

import com.hyperlocalmart.cart.client.CatalogListingClient;
import com.hyperlocalmart.cart.client.CatalogSuggestionClient;
import com.hyperlocalmart.cart.client.OrderHistoryClient;
import com.hyperlocalmart.cart.client.TownConfigClient;
import com.hyperlocalmart.cart.client.VendorShopClient;
import com.hyperlocalmart.cart.dto.request.AddCartItemRequest;
import com.hyperlocalmart.cart.dto.request.ApplyPromoRequest;
import com.hyperlocalmart.cart.dto.request.AttachCartMembershipRequest;
import com.hyperlocalmart.cart.dto.request.ChangeTownRequest;
import com.hyperlocalmart.cart.dto.request.ReorderLineRequest;
import com.hyperlocalmart.cart.dto.request.UpdateCartItemRequest;
import com.hyperlocalmart.cart.dto.response.CartInternalItemResponse;
import com.hyperlocalmart.cart.dto.response.CartInternalResponse;
import com.hyperlocalmart.cart.dto.response.CartItemResponse;
import com.hyperlocalmart.cart.dto.response.CartMembershipAddonResponse;
import com.hyperlocalmart.cart.dto.response.CartReorderResponse;
import com.hyperlocalmart.cart.dto.response.CartResponse;
import com.hyperlocalmart.cart.dto.response.CartSuggestionsResponse;
import com.hyperlocalmart.cart.entity.Cart;
import com.hyperlocalmart.cart.entity.CartItem;
import com.hyperlocalmart.cart.entity.CartStatus;
import com.hyperlocalmart.cart.entity.DiscountType;
import com.hyperlocalmart.cart.entity.PromoCode;
import com.hyperlocalmart.cart.repository.CartItemRepository;
import com.hyperlocalmart.cart.repository.CartRepository;
import com.hyperlocalmart.cart.repository.PromoCodeRepository;
import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class CartService {

    private final CartRepository cartRepository;
    private final CartItemRepository cartItemRepository;
    private final PromoCodeRepository promoCodeRepository;
    private final CatalogListingClient catalogListingClient;
    private final CatalogSuggestionClient catalogSuggestionClient;
    private final OrderHistoryClient orderHistoryClient;
    private final VendorShopClient vendorShopClient;
    private final TownConfigClient townConfigClient;

    @Transactional(readOnly = true)
    public CartSuggestionsResponse getSuggestions(UUID userId, UUID townId, int limit) {
        int capped = Math.min(Math.max(limit, 10), 20);
        Cart cart = cartRepository.findByUserIdAndTownIdAndStatus(userId, townId, CartStatus.ACTIVE)
                .orElse(null);
        List<CartItem> lines = cart == null || cart.getItems() == null ? List.of() : cart.getItems();
        List<UUID> excludeListingIds = lines.stream().map(CartItem::getListingId).toList();
        List<UUID> seedMasterItemIds = lines.stream().map(CartItem::getMasterItemId).distinct().toList();
        List<String> seedNames = lines.stream().map(CartItem::getItemName).distinct().limit(4).toList();
        List<UUID> previousListingIds = orderHistoryClient.recentListingIds(userId, townId, capped);
        return CartSuggestionsResponse.builder()
                .items(catalogSuggestionClient.suggest(
                        townId, excludeListingIds, seedMasterItemIds, seedNames, previousListingIds, capped))
                .build();
    }

    @Transactional(readOnly = true)
    public CartResponse getCart(UUID userId, UUID townId) {
        Cart cart = cartRepository.findByUserIdAndTownIdAndStatus(userId, townId, CartStatus.ACTIVE)
                .orElse(null);
        if (cart == null) {
            return emptyCartResponse(townId);
        }
        return toResponse(cart);
    }

    @Transactional
    public CartResponse addItem(UUID userId, AddCartItemRequest request) {
        ensureNoConflictingTownCart(userId, request.getTownId());
        CatalogListingClient.ListingSnapshot listing =
                catalogListingClient.getListing(request.getListingId(), request.getTownId());

        Cart cart = getOrCreateCart(userId, request.getTownId());
        ensureFoodCartCompatibility(cart, listing);
        CartItem existing = cart.getItems().stream()
                .filter(item -> item.getListingId().equals(listing.listingId()))
                .findFirst()
                .orElse(null);

        if (existing != null) {
            existing.setQuantity(existing.getQuantity() + request.getQuantity());
            if (existing.getUnitCode() == null || existing.getUnitCode().isBlank()) {
                existing.setUnitCode(listing.unit());
            }
            existing.setLineTotal(calculateLineTotal(existing.getQuantity(), existing.getUnitPrice(), existing.getDiscountPrice()));
        } else {
            BigDecimal cartDiscount = resolveCartDiscountPrice(listing.price(), listing.effectivePrice());
            CartItem item = CartItem.builder()
                    .cart(cart)
                    .listingId(listing.listingId())
                    .vendorId(listing.vendorId())
                    .masterItemId(listing.masterItemId())
                    .itemName(listing.name())
                    .unitCode(listing.unit())
                    .shopId(listing.shopId())
                    .listingKind(normalizeListingKind(listing.listingKind()))
                    .quantity(request.getQuantity())
                    .unitPrice(listing.price())
                    .discountPrice(cartDiscount)
                    .lineTotal(calculateLineTotal(request.getQuantity(), listing.price(), cartDiscount))
                    .build();
            cart.getItems().add(item);
        }

        refreshPromo(cart);
        return toResponse(cartRepository.save(cart));
    }

    @Transactional
    public CartResponse updateItem(UUID userId, UUID itemId, UpdateCartItemRequest request) {
        CartItem item = findUserItem(userId, itemId);
        item.setQuantity(request.getQuantity());
        item.setLineTotal(calculateLineTotal(item.getQuantity(), item.getUnitPrice(), item.getDiscountPrice()));
        refreshPromo(item.getCart());
        return toResponse(item.getCart());
    }

    @Transactional
    public CartResponse switchUnavailableLine(UUID userId, UUID itemId, UUID alternateListingId) {
        CartItem item = findUserItem(userId, itemId);
        Cart cart = item.getCart();
        if (cart.getStatus() != CartStatus.ACTIVE) {
            throw new BusinessException(ErrorCode.CONFLICT, "Cart item not found");
        }
        CatalogListingClient.ListingProbe probe =
                catalogListingClient.probe(item.getListingId(), cart.getTownId());
        if (probe == CatalogListingClient.ListingProbe.UNKNOWN) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Couldn't check this item. Try again.");
        }
        if (probe != CatalogListingClient.ListingProbe.GONE) {
            throw new BusinessException(ErrorCode.CONFLICT, "This item is still available from the current shop");
        }
        CatalogListingClient.ListingSnapshot alternate =
                catalogListingClient.cheapestAlternate(item.getListingId(), cart.getTownId());
        if (alternate == null || alternate.listingId() == null || !alternate.listingId().equals(alternateListingId)) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "That shop is no longer selling this item");
        }
        int quantity = item.getQuantity();
        UUID townId = cart.getTownId();
        cart.getItems().remove(item);
        cartItemRepository.delete(item);
        cartItemRepository.flush();
        AddCartItemRequest request = new AddCartItemRequest();
        request.setTownId(townId);
        request.setListingId(alternateListingId);
        request.setQuantity(quantity);
        return addItem(userId, request);
    }

    @Transactional
    public CartResponse removeItem(UUID userId, UUID itemId) {
        CartItem item = findUserItem(userId, itemId);
        Cart cart = item.getCart();
        cart.getItems().remove(item);
        cartItemRepository.delete(item);
        refreshPromo(cart);
        return toResponse(cart);
    }

    @Transactional
    public CartResponse applyPromo(UUID userId, UUID townId, ApplyPromoRequest request) {
        Cart cart = cartRepository.findByUserIdAndTownIdAndStatus(userId, townId, CartStatus.ACTIVE)
                .orElseThrow(() -> new BusinessException(ErrorCode.VALIDATION_ERROR, "Add items to cart before applying a coupon"));
        if (cart.getItems().isEmpty()) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Add items to cart before applying a coupon");
        }

        PromoCode promo = findValidPromo(request.getCode(), itemsSubtotal(cart));
        cart.setPromoCode(promo.getCode());
        cart.setPromoDiscount(computeDiscount(itemsSubtotal(cart), promo));
        return toResponse(cartRepository.save(cart));
    }

    @Transactional
    public CartResponse removePromo(UUID userId, UUID townId) {
        Cart cart = cartRepository.findByUserIdAndTownIdAndStatus(userId, townId, CartStatus.ACTIVE)
                .orElse(null);
        if (cart == null) {
            return emptyCartResponse(townId);
        }
        clearPromo(cart);
        return toResponse(cartRepository.save(cart));
    }

    @Transactional
    public CartResponse changeTown(UUID userId, ChangeTownRequest request) {
        List<Cart> activeCarts = cartRepository.findByUserIdAndStatus(userId, CartStatus.ACTIVE);
        boolean hasItemsInOtherTown = activeCarts.stream()
                .anyMatch(c -> !c.getTownId().equals(request.getNewTownId()) && !c.getItems().isEmpty());

        if (hasItemsInOtherTown && !request.isConfirmClear()) {
            throw new BusinessException(ErrorCode.CONFLICT, "Cart has items in another town. Set confirmClear=true to proceed.");
        }

        for (Cart cart : activeCarts) {
            if (cart.getTownId().equals(request.getNewTownId())) {
                continue;
            }
            try {
                // Bulk SQL — do not clear() the EAGER collection (orphanRemoval races
                // with a concurrent change-town and throws StaleObjectStateException).
                cartItemRepository.deleteByCartId(cart.getId());
                cartRepository.abandonIfActive(cart.getId(), CartStatus.ABANDONED, CartStatus.ACTIVE);
            } catch (OptimisticLockingFailureException ignored) {
                // Concurrent switch already abandoned this cart.
            }
        }

        return getCart(userId, request.getNewTownId());
    }

    @Transactional
    public CartResponse attachMembership(UUID userId, AttachCartMembershipRequest request) {
        Cart cart = getOrCreateCart(userId, request.getTownId());
        if (cart.getItems().isEmpty()) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Add groceries to your cart first");
        }
        TownConfigClient.MembershipConfig config = townConfigClient.getMembershipConfig();
        if (config == null || !config.enabled()) {
            throw new BusinessException(ErrorCode.CONFLICT, "Membership is not on sale right now");
        }
        TownConfigClient.OperationalConfig townOps = townConfigClient.getOperationalConfig(request.getTownId());
        if (townOps != null && !townOps.sellsMembership()) {
            throw new BusinessException(ErrorCode.CONFLICT, "Membership is not sold in this town");
        }
        TownConfigClient.MembershipSlabOffer offer = config.slab(request.getSlab());
        if (offer == null || offer.price() == null || offer.price().compareTo(BigDecimal.ZERO) <= 0
                || offer.credits() <= 0) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "This plan is not available");
        }
        cart.setMembershipSlab(offer.code());
        cart.setMembershipPriceSnapshot(offer.price().setScale(2, RoundingMode.HALF_UP));
        return toResponse(cartRepository.save(cart));
    }

    @Transactional
    public CartResponse removeMembership(UUID userId, UUID townId) {
        Cart cart = cartRepository.findByUserIdAndTownIdAndStatus(userId, townId, CartStatus.ACTIVE)
                .orElse(null);
        if (cart == null) {
            return emptyCartResponse(townId);
        }
        cart.setMembershipSlab(null);
        cart.setMembershipPriceSnapshot(null);
        return toResponse(cartRepository.save(cart));
    }

    @Transactional
    public CartInternalResponse getCartForCheckout(UUID userId, UUID cartId, UUID townId) {
        Cart cart = cartRepository.findById(cartId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Cart not found"));
        if (!cart.getUserId().equals(userId) || !cart.getTownId().equals(townId)) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "Cart not found");
        }
        if (cart.getStatus() != CartStatus.ACTIVE) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Cart is not active");
        }
        refreshPromo(cart);
        CartResponse response = toResponse(cart);
        return toInternalResponse(cart, response);
    }

    @Transactional
    public void convertCart(UUID userId, UUID cartId, UUID townId) {
        Cart cart = cartRepository.findById(cartId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Cart not found"));
        if (!cart.getUserId().equals(userId) || !cart.getTownId().equals(townId)) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "Cart not found");
        }
        if (cart.getPromoCode() != null) {
            promoCodeRepository.findByCodeIgnoreCase(cart.getPromoCode()).ifPresent(promo -> {
                promo.setUsedCount(promo.getUsedCount() + 1);
                promoCodeRepository.save(promo);
            });
        }
        cart.setStatus(CartStatus.CONVERTED);
        cartRepository.save(cart);
    }

    @Transactional
    public CartReorderResponse replaceCartItems(UUID userId, UUID townId, List<ReorderLineRequest> lines) {
        if (lines == null || lines.isEmpty()) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Nothing to add");
        }
        Cart cart = getOrCreateCart(userId, townId);
        java.util.LinkedHashMap<UUID, Integer> quantities = new java.util.LinkedHashMap<>();
        for (ReorderLineRequest line : lines) {
            if (line.getListingId() == null || line.getQuantity() < 1) {
                continue;
            }
            quantities.merge(line.getListingId(), line.getQuantity(), Integer::sum);
        }
        if (quantities.isEmpty()) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Nothing to add");
        }
        List<CartItem> resolved = new ArrayList<>();
        for (var entry : quantities.entrySet()) {
            CatalogListingClient.ListingSnapshot listing =
                    catalogListingClient.getListing(entry.getKey(), townId);
            int quantity = entry.getValue();
            BigDecimal cartDiscount = resolveCartDiscountPrice(listing.price(), listing.effectivePrice());
            resolved.add(CartItem.builder()
                    .cart(cart)
                    .listingId(listing.listingId())
                    .vendorId(listing.vendorId())
                    .masterItemId(listing.masterItemId())
                    .itemName(listing.name())
                    .unitCode(listing.unit())
                    .shopId(listing.shopId())
                    .quantity(quantity)
                    .unitPrice(listing.price())
                    .discountPrice(cartDiscount)
                    .lineTotal(calculateLineTotal(quantity, listing.price(), cartDiscount))
                    .build());
        }
        cart.getItems().clear();
        clearPromo(cart);
        cartRepository.flush();
        cart.getItems().addAll(resolved);
        CartResponse response = toResponse(cartRepository.save(cart));
        return CartReorderResponse.builder()
                .cartId(response.getCartId())
                .townId(response.getTownId())
                .itemsSubtotal(response.getItemsSubtotal())
                .itemCount(response.getItemCount())
                .minOrderMet(response.isMinOrderMet())
                .build();
    }

    private CartInternalResponse toInternalResponse(Cart cart, CartResponse response) {
        List<CartInternalItemResponse> items = cart.getItems().stream()
                .map(item -> {
                    String shopName = response.getItems().stream()
                            .filter(r -> r.getItemId().equals(item.getId()))
                            .map(CartItemResponse::getShopName)
                            .findFirst()
                            .orElse("Local Shop");
                    CatalogListingClient.ListingSnapshot listing;
                    try {
                        listing = catalogListingClient.getListing(item.getListingId(), cart.getTownId());
                    } catch (BusinessException ex) {
                        String msg = ex.getMessage() == null ? "" : ex.getMessage().toLowerCase();
                        if (msg.contains("not available") || msg.contains("not found") || msg.contains("does not belong")
                                || msg.contains("paused")) {
                            throw new BusinessException(ErrorCode.VALIDATION_ERROR,
                                    item.getItemName() + " is no longer sold by that shop. Switch shop or remove it.");
                        }
                        throw ex;
                    }
                    return CartInternalItemResponse.builder()
                            .itemId(item.getId())
                            .listingId(item.getListingId())
                            .vendorId(item.getVendorId())
                            .shopId(item.getShopId())
                            .masterItemId(item.getMasterItemId())
                            .itemName(item.getItemName())
                            .shopName(shopName)
                            .unitCode(item.getUnitCode())
                            .quantity(item.getQuantity())
                            .unitPrice(item.getUnitPrice())
                            .discountPrice(item.getDiscountPrice())
                            .lineTotal(item.getLineTotal())
                            .hsnCode(listing.hsnCode())
                            .gstPercent(listing.gstPercent())
                            .cessPercent(listing.cessPercent())
                            .priceIncludesTax(listing.priceIncludesTax())
                            .countryOfOrigin(listing.countryOfOrigin())
                            .build();
                })
                .toList();
        return CartInternalResponse.builder()
                .cartId(cart.getId())
                .userId(cart.getUserId())
                .townId(cart.getTownId())
                .status(cart.getStatus().name())
                .itemsSubtotal(response.getItemsSubtotal())
                .promoDiscount(response.getPromoDiscount())
                .promoCode(response.getPromoCode())
                .payableSubtotal(response.getPayableSubtotal())
                .itemCount(response.getItemCount())
                .minOrderMet(response.isMinOrderMet())
                .items(items)
                .membershipSlab(cart.getMembershipSlab())
                .membershipFee(cart.getMembershipPriceSnapshot() == null
                        ? BigDecimal.ZERO
                        : cart.getMembershipPriceSnapshot())
                .foodCart(response.isFoodCart())
                .foodVendorId(response.getFoodVendorId())
                .build();
    }

    private Cart getOrCreateCart(UUID userId, UUID townId) {
        return cartRepository.findByUserIdAndTownIdAndStatus(userId, townId, CartStatus.ACTIVE)
                .orElseGet(() -> cartRepository.save(Cart.builder()
                        .userId(userId)
                        .townId(townId)
                        .status(CartStatus.ACTIVE)
                        .promoDiscount(BigDecimal.ZERO)
                        .build()));
    }

    private void ensureNoConflictingTownCart(UUID userId, UUID townId) {
        for (Cart cart : cartRepository.findByUserIdAndStatus(userId, CartStatus.ACTIVE)) {
            if (!cart.getTownId().equals(townId) && !cart.getItems().isEmpty()) {
                throw new BusinessException(ErrorCode.CONFLICT,
                        "Cart has items in another town. Use POST /cart/change-town first.");
            }
        }
    }

    private CartItem findUserItem(UUID userId, UUID itemId) {
        CartItem item = cartItemRepository.findById(itemId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Cart item not found"));
        if (!item.getCart().getUserId().equals(userId)) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "Cart item not found");
        }
        return item;
    }

    private void refreshPromo(Cart cart) {
        if (cart.getPromoCode() == null || cart.getPromoCode().isBlank()) {
            clearPromo(cart);
            return;
        }
        try {
            PromoCode promo = findValidPromo(cart.getPromoCode(), itemsSubtotal(cart));
            cart.setPromoCode(promo.getCode());
            cart.setPromoDiscount(computeDiscount(itemsSubtotal(cart), promo));
        } catch (BusinessException ex) {
            clearPromo(cart);
        }
    }

    private void clearPromo(Cart cart) {
        cart.setPromoCode(null);
        cart.setPromoDiscount(BigDecimal.ZERO);
    }

    private PromoCode findValidPromo(String rawCode, BigDecimal subtotal) {
        String code = normalizeCode(rawCode);
        if (code.isEmpty()) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Enter a coupon code");
        }
        PromoCode promo = promoCodeRepository.findByCodeIgnoreCase(code)
                .orElseThrow(() -> new BusinessException(ErrorCode.VALIDATION_ERROR, "Invalid coupon code"));
        if (!promo.isActive()) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "This coupon is not active");
        }
        if (promo.getExpiresAt() != null && promo.getExpiresAt().isBefore(Instant.now())) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "This coupon has expired");
        }
        if (promo.getUsageLimit() != null && promo.getUsedCount() >= promo.getUsageLimit()) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "This coupon has reached its usage limit");
        }
        if (subtotal.compareTo(promo.getMinOrderValue()) < 0) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR,
                    "Minimum order ₹" + promo.getMinOrderValue().setScale(0, RoundingMode.HALF_UP)
                            + " required for this coupon");
        }
        BigDecimal discount = computeDiscount(subtotal, promo);
        if (discount.compareTo(BigDecimal.ZERO) <= 0) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "This coupon does not apply to your cart");
        }
        return promo;
    }

    private BigDecimal computeDiscount(BigDecimal subtotal, PromoCode promo) {
        if (subtotal.compareTo(BigDecimal.ZERO) <= 0) {
            return BigDecimal.ZERO;
        }
        BigDecimal discount;
        if (promo.getDiscountType() == DiscountType.PERCENT) {
            discount = subtotal.multiply(promo.getDiscountValue())
                    .divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP);
            if (promo.getMaxDiscount() != null) {
                discount = discount.min(promo.getMaxDiscount());
            }
        } else {
            discount = promo.getDiscountValue();
        }
        return discount.min(subtotal).setScale(2, RoundingMode.HALF_UP);
    }

    private String normalizeCode(String code) {
        return code == null ? "" : code.trim().toUpperCase().replaceAll("\\s+", "");
    }

    private BigDecimal itemsSubtotal(Cart cart) {
        return cart.getItems().stream()
                .map(CartItem::getLineTotal)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    private LineOffer offerFor(CartItem item, UUID townId) {
        try {
            CatalogListingClient.ListingProbe probe = catalogListingClient.probe(item.getListingId(), townId);
            if (probe != CatalogListingClient.ListingProbe.GONE) {
                return new LineOffer(true, null);
            }
            return new LineOffer(false, catalogListingClient.cheapestAlternate(item.getListingId(), townId));
        } catch (RuntimeException ex) {
            return new LineOffer(true, null);
        }
    }

    private record LineOffer(boolean available, CatalogListingClient.ListingSnapshot alternate) {
    }

    private CartResponse toResponse(Cart cart) {
        List<LineOffer> offers = cart.getItems().stream()
                .map(item -> offerFor(item, cart.getTownId()))
                .toList();
        LinkedHashSet<UUID> shopIds = new LinkedHashSet<>();
        int index = 0;
        for (CartItem item : cart.getItems()) {
            if (item.getShopId() != null) {
                shopIds.add(item.getShopId());
            }
            LineOffer offer = offers.get(index++);
            if (offer.alternate() != null && offer.alternate().shopId() != null) {
                shopIds.add(offer.alternate().shopId());
            }
        }
        Map<UUID, String> shopNames = vendorShopClient.getShopNames(List.copyOf(shopIds));
        List<UUID> listingIds = cart.getItems().stream().map(CartItem::getListingId).toList();
        Map<UUID, String> listingImages = catalogListingClient.primaryImages(listingIds);

        List<CartItemResponse> items = new ArrayList<>();
        index = 0;
        for (CartItem item : cart.getItems()) {
            LineOffer offer = offers.get(index++);
            CatalogListingClient.ListingSnapshot alternate = offer.alternate();
            CartItemResponse.CartItemResponseBuilder row = CartItemResponse.builder()
                    .itemId(item.getId())
                    .listingId(item.getListingId())
                    .name(item.getItemName())
                    .shopName(shopNames.getOrDefault(item.getShopId(), "Local Shop"))
                    .unitCode(item.getUnitCode())
                    .quantity(item.getQuantity())
                    .unitPrice(effectiveUnitPrice(item.getUnitPrice(), item.getDiscountPrice()))
                    .lineTotal(item.getLineTotal())
                    .imageUrl(listingImages.get(item.getListingId()))
                    .available(offer.available());
            if (alternate != null && alternate.listingId() != null) {
                BigDecimal altPrice = alternate.effectivePrice() != null
                        ? alternate.effectivePrice()
                        : effectiveUnitPrice(alternate.price(), alternate.discountPrice());
                row.alternateListingId(alternate.listingId())
                        .alternateShopName(shopNames.getOrDefault(alternate.shopId(), "Another shop"))
                        .alternateUnitPrice(altPrice);
            }
            items.add(row.build());
        }

        BigDecimal subtotal = itemsSubtotal(cart);
        BigDecimal promoDiscount = cart.getPromoDiscount() == null ? BigDecimal.ZERO : cart.getPromoDiscount();
        BigDecimal payable = subtotal.subtract(promoDiscount).max(BigDecimal.ZERO);
        int itemCount = cart.getItems().stream().mapToInt(CartItem::getQuantity).sum();

        String promoDescription = null;
        if (cart.getPromoCode() != null) {
            promoDescription = promoCodeRepository.findByCodeIgnoreCase(cart.getPromoCode())
                    .map(PromoCode::getDescription)
                    .orElse(null);
        }

        boolean foodCart = isFoodCart(cart);
        UUID foodVendorId = foodCart && !cart.getItems().isEmpty() ? cart.getItems().get(0).getVendorId() : null;

        return CartResponse.builder()
                .cartId(cart.getId())
                .townId(cart.getTownId())
                .itemsSubtotal(subtotal)
                .promoCode(cart.getPromoCode())
                .promoDiscount(promoDiscount)
                .promoDescription(promoDescription)
                .payableSubtotal(payable)
                .itemCount(itemCount)
                .items(items)
                .minOrderValue(BigDecimal.ZERO)
                .minOrderMet(itemCount > 0)
                .membershipAddon(membershipAddon(cart))
                .foodCart(foodCart)
                .foodVendorId(foodVendorId)
                .build();
    }

    private CartMembershipAddonResponse membershipAddon(Cart cart) {
        if (cart.getMembershipSlab() == null || cart.getMembershipSlab().isBlank()
                || cart.getMembershipPriceSnapshot() == null) {
            return null;
        }
        TownConfigClient.MembershipConfig config = townConfigClient.getMembershipConfig();
        TownConfigClient.MembershipSlabOffer offer =
                config != null ? config.slab(cart.getMembershipSlab()) : null;
        int credits = offer != null ? offer.credits() : 0;
        int months = offer != null ? offer.months() : 0;
        String label = months > 0 ? months + " months" : cart.getMembershipSlab();
        return CartMembershipAddonResponse.builder()
                .slab(cart.getMembershipSlab())
                .label(label)
                .credits(credits)
                .price(cart.getMembershipPriceSnapshot())
                .build();
    }

    private CartResponse emptyCartResponse(UUID townId) {
        return CartResponse.builder()
                .cartId(null)
                .townId(townId)
                .itemsSubtotal(BigDecimal.ZERO)
                .promoDiscount(BigDecimal.ZERO)
                .promoCode(null)
                .promoDescription(null)
                .payableSubtotal(BigDecimal.ZERO)
                .itemCount(0)
                .items(List.of())
                .minOrderValue(BigDecimal.ZERO)
                .minOrderMet(false)
                .build();
    }

    private BigDecimal resolveCartDiscountPrice(BigDecimal regularPrice, BigDecimal effectivePrice) {
        if (effectivePrice != null && effectivePrice.compareTo(regularPrice) < 0) {
            return effectivePrice;
        }
        return null;
    }

    private BigDecimal effectiveUnitPrice(BigDecimal unitPrice, BigDecimal discountPrice) {
        return discountPrice != null ? discountPrice : unitPrice;
    }

    private BigDecimal calculateLineTotal(int quantity, BigDecimal unitPrice, BigDecimal discountPrice) {
        return effectiveUnitPrice(unitPrice, discountPrice).multiply(BigDecimal.valueOf(quantity));
    }

    private void ensureFoodCartCompatibility(Cart cart, CatalogListingClient.ListingSnapshot incoming) {
        if (cart.getItems() == null || cart.getItems().isEmpty()) {
            return;
        }
        boolean incomingFood = isFoodListing(incoming);
        CartItem anchor = cart.getItems().get(0);
        CatalogListingClient.ListingSnapshot existing =
                catalogListingClient.getListing(anchor.getListingId(), cart.getTownId());
        boolean cartFood = isFoodListing(existing);
        if (incomingFood && !cartFood) {
            throw new BusinessException(
                    ErrorCode.CONFLICT,
                    "Clear your grocery cart before adding food from a hotel");
        }
        if (!incomingFood && cartFood) {
            throw new BusinessException(
                    ErrorCode.CONFLICT,
                    "Clear your food cart before adding grocery items");
        }
        if (incomingFood && cartFood && !incoming.vendorId().equals(existing.vendorId())) {
            throw new BusinessException(
                    ErrorCode.CONFLICT,
                    "You can order from one hotel at a time. Clear the cart or finish the current hotel order.");
        }
    }

    private static boolean isFoodListing(CatalogListingClient.ListingSnapshot listing) {
        return listing != null && "FOOD_MENU".equalsIgnoreCase(listing.listingKind());
    }

    private static String normalizeListingKind(String raw) {
        return "FOOD_MENU".equalsIgnoreCase(raw) ? "FOOD_MENU" : "GROCERY";
    }

    private static boolean isFoodCart(Cart cart) {
        if (cart.getItems() == null || cart.getItems().isEmpty()) {
            return false;
        }
        return cart.getItems().stream().allMatch(item -> "FOOD_MENU".equalsIgnoreCase(item.getListingKind()));
    }
}
