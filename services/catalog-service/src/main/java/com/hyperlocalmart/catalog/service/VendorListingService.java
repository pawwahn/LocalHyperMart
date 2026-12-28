package com.hyperlocalmart.catalog.service;

import com.hyperlocalmart.catalog.CatalogImageLimits;
import com.hyperlocalmart.catalog.audit.CatalogAuditChangeLines;
import com.hyperlocalmart.catalog.audit.CatalogAuditSnapshots;
import com.hyperlocalmart.catalog.client.AdminAuditClient;
import com.hyperlocalmart.catalog.client.VendorShopClient;
import com.hyperlocalmart.catalog.dto.request.BulkCreateVendorListingsRequest;
import com.hyperlocalmart.catalog.dto.request.BulkSyncVendorListingItemRequest;
import com.hyperlocalmart.catalog.dto.request.BulkSyncVendorListingsRequest;
import com.hyperlocalmart.catalog.dto.request.CreateCategoryRequest;
import com.hyperlocalmart.catalog.dto.request.CreateMasterItemRequest;
import com.hyperlocalmart.catalog.dto.request.CreateVendorListingRequest;
import com.hyperlocalmart.catalog.dto.request.SetCategoryImageRequest;
import com.hyperlocalmart.catalog.dto.request.SetMasterItemImagesRequest;
import com.hyperlocalmart.catalog.dto.request.SetVendorListingImagesRequest;
import com.hyperlocalmart.catalog.dto.request.UpdateVendorListingRequest;
import com.hyperlocalmart.catalog.dto.response.AdminListingResponse;
import com.hyperlocalmart.catalog.dto.response.CategoryResponse;
import com.hyperlocalmart.catalog.dto.response.UnitResponse;
import com.hyperlocalmart.catalog.dto.response.MasterItemSummaryResponse;
import com.hyperlocalmart.catalog.dto.response.MasterItemVendorUsageResponse;
import com.hyperlocalmart.catalog.dto.response.BulkSyncVendorListingsResponse;
import com.hyperlocalmart.catalog.dto.response.VendorListingResponse;
import com.hyperlocalmart.catalog.entity.CatalogItemStatus;
import com.hyperlocalmart.catalog.entity.Category;
import com.hyperlocalmart.catalog.entity.CategoryLine;
import com.hyperlocalmart.catalog.entity.MasterItem;
import com.hyperlocalmart.catalog.entity.MasterItemImage;
import com.hyperlocalmart.catalog.entity.Unit;
import com.hyperlocalmart.catalog.entity.VendorListing;
import com.hyperlocalmart.catalog.entity.VendorListingImage;
import com.hyperlocalmart.catalog.repository.CategoryLineRepository;
import com.hyperlocalmart.catalog.repository.CategoryRepository;
import com.hyperlocalmart.catalog.repository.MasterItemImageRepository;
import com.hyperlocalmart.catalog.repository.MasterItemRepository;
import com.hyperlocalmart.catalog.repository.UnitRepository;
import com.hyperlocalmart.catalog.repository.VendorListingImageRepository;
import com.hyperlocalmart.catalog.repository.VendorListingRepository;
import com.hyperlocalmart.common.api.PageResponse;
import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class VendorListingService {

    private final VendorListingRepository vendorListingRepository;
    private final MasterItemRepository masterItemRepository;
    private final MasterItemImageRepository masterItemImageRepository;
    private final VendorListingImageRepository vendorListingImageRepository;
    private final com.hyperlocalmart.catalog.repository.FoodMenuItemRepository foodMenuItemRepository;
    private final com.hyperlocalmart.catalog.repository.RecipeIngredientRepository recipeIngredientRepository;
    private final CategoryRepository categoryRepository;
    private final CategoryLineRepository categoryLineRepository;
    private final UnitRepository unitRepository;
    private final VendorShopClient vendorShopClient;
    private final AdminAuditClient adminAuditClient;
    private final CatalogBrowseCache catalogBrowseCache;
    private final ProductCodeService productCodeService;

    @Transactional(readOnly = true)
    public PageResponse<VendorListingResponse> listMyListings(UUID vendorId, int page, int size) {
        PageRequest pageable = PageRequest.of(page, size);
        Page<VendorListing> listings = vendorListingRepository.findByVendorIdOrderByCreatedAtDesc(vendorId, pageable);
        VendorShopClient.VendorShopContext context = vendorShopClient.getShopContextForVendor(vendorId);
        List<VendorListingResponse> items = listings.getContent().stream()
                .map(listing -> toResponse(listing, context.shopName()))
                .toList();
        attachListingImages(items);
        return PageResponse.<VendorListingResponse>builder()
                .items(items)
                .page(listings.getNumber())
                .size(listings.getSize())
                .totalElements(listings.getTotalElements())
                .totalPages(listings.getTotalPages())
                .build();
    }

    @Transactional(readOnly = true)
    public VendorListingResponse getMyListing(UUID vendorId, UUID listingId) {
        VendorListing listing = loadVendorListing(vendorId, listingId);
        VendorShopClient.VendorShopContext context = vendorShopClient.getShopContextForVendor(vendorId);
        VendorListingResponse response = toResponse(listing, context.shopName());
        attachListingImages(List.of(response));
        return response;
    }

    @Transactional
    public VendorListingResponse createListing(UUID vendorId, UUID actorUserId, CreateVendorListingRequest request) {
        VendorShopClient.VendorShopContext context = vendorShopClient.getShopContextForVendor(vendorId);
        VendorListingResponse response = toResponse(
                createOrUpdateListing(vendorId, actorUserId, context, request), context.shopName());
        attachListingImages(List.of(response));
        catalogBrowseCache.evictAll();
        return response;
    }

    @Transactional
    public List<VendorListingResponse> bulkPublish(UUID vendorId, UUID actorUserId, BulkCreateVendorListingsRequest request) {
        VendorShopClient.VendorShopContext context = vendorShopClient.getShopContextForVendor(vendorId);
        List<VendorListingResponse> results = new ArrayList<>();
        BusinessException lastFailure = null;
        for (CreateVendorListingRequest item : request.getItems()) {
            if (item.getActive() == null) {
                item.setActive(true);
            }
            try {
                VendorListing listing = createOrUpdateListing(vendorId, actorUserId, context, item);
                results.add(toResponse(listing, context.shopName()));
            } catch (BusinessException ex) {
                String productName = item.getMasterItemId() == null
                        ? "Product"
                        : masterItemRepository.findById(item.getMasterItemId())
                                .map(MasterItem::getName)
                                .orElse("Product");
                lastFailure = new BusinessException(ex.getErrorCode(), productName + ": " + ex.getMessage());
            }
        }
        if (results.isEmpty()) {
            throw lastFailure != null
                    ? lastFailure
                    : new BusinessException(ErrorCode.VALIDATION_ERROR, "No products could be listed");
        }
        attachListingImages(results);
        catalogBrowseCache.evictAll();
        return results;
    }

    @Transactional
    public BulkSyncVendorListingsResponse bulkSync(
            UUID vendorId, UUID actorUserId, BulkSyncVendorListingsRequest request) {
        VendorShopClient.VendorShopContext context = vendorShopClient.getShopContextForVendor(vendorId);
        int created = 0;
        int updated = 0;
        int hidden = 0;
        List<BulkSyncVendorListingsResponse.RowError> errors = new ArrayList<>();

        for (BulkSyncVendorListingItemRequest row : request.getItems()) {
            String productName = row.getMasterItemId() == null
                    ? "Product"
                    : masterItemRepository.findById(row.getMasterItemId())
                            .map(MasterItem::getName)
                            .orElse("Product");
            try {
                if (!row.isListed()) {
                    VendorListing existing = vendorListingRepository
                            .findByVendorIdAndMasterItemId(vendorId, row.getMasterItemId())
                            .orElse(null);
                    if (existing == null) {
                        continue;
                    }
                    if (existing.isActive() || existing.isBuyerOutOfStock()) {
                        existing.setActive(false);
                        existing.setBuyerOutOfStock(false);
                        existing.setUpdatedBy(actorUserId);
                        vendorListingRepository.save(existing);
                        hidden++;
                    }
                    continue;
                }

                if (row.getPrice() == null) {
                    throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Selling price is required");
                }

                CreateVendorListingRequest create = new CreateVendorListingRequest();
                create.setMasterItemId(row.getMasterItemId());
                create.setVendorMrp(row.getVendorMrp());
                create.setPrice(row.getPrice());
                // Excel uses Sell vs MRP only — clear any legacy discount price.
                create.setDiscountPrice(null);
                create.setVendorNote(row.getVendorNote());
                create.setSearchNames(row.getSearchNames());
                applyBuyerVisibility(create, row.getBuyerVisibility());

                VendorListing before = vendorListingRepository
                        .findByVendorIdAndMasterItemId(vendorId, row.getMasterItemId())
                        .orElse(null);
                VendorListing saved = createOrUpdateListing(vendorId, actorUserId, context, create);
                if (before == null) {
                    created++;
                } else {
                    updated++;
                }
            } catch (BusinessException ex) {
                errors.add(BulkSyncVendorListingsResponse.RowError.builder()
                        .masterItemId(row.getMasterItemId())
                        .productName(productName)
                        .message(ex.getMessage())
                        .build());
            }
        }

        if (created + updated + hidden == 0 && !errors.isEmpty()) {
            BulkSyncVendorListingsResponse.RowError first = errors.get(0);
            throw new BusinessException(
                    ErrorCode.VALIDATION_ERROR,
                    first.getProductName() + ": " + first.getMessage());
        }

        catalogBrowseCache.evictAll();
        return BulkSyncVendorListingsResponse.builder()
                .created(created)
                .updated(updated)
                .hidden(hidden)
                .failed(errors.size())
                .errors(errors)
                .build();
    }

    private void applyBuyerVisibility(CreateVendorListingRequest create, String rawVisibility) {
        String normalized = rawVisibility == null ? "" : rawVisibility.trim().toLowerCase(Locale.ROOT);
        if (normalized.isEmpty() || normalized.equals("live")) {
            create.setActive(true);
            create.setBuyerOutOfStock(false);
            return;
        }
        if (normalized.equals("hide") || normalized.equals("hidden")) {
            create.setActive(false);
            create.setBuyerOutOfStock(false);
            return;
        }
        if (normalized.contains("unhide")
                || normalized.contains("out of stock")
                || normalized.equals("out_of_stock")) {
            create.setActive(true);
            create.setBuyerOutOfStock(true);
            return;
        }
        throw new BusinessException(
                ErrorCode.VALIDATION_ERROR,
                "Buyer display must be Live, Hide, or Unhide (out of stock)");
    }

    @Transactional
    public VendorListingResponse updateListing(UUID vendorId, UUID listingId, UUID actorUserId, UpdateVendorListingRequest request) {
        VendorListing listing = loadVendorListing(vendorId, listingId);
        VendorShopClient.VendorShopContext context = vendorShopClient.getShopContextForVendor(vendorId);

        if (Boolean.TRUE.equals(request.getReplacePricing())) {
            applyPricingReplace(listing, request);
        } else {
            applyPartialPricing(listing, request);
        }

        if (request.getVendorNote() != null) {
            listing.setVendorNote(request.getVendorNote());
        }
        if (request.getSearchNames() != null) {
            listing.setSearchNames(SearchNames.normalize(request.getSearchNames()));
        }
        if (request.getActive() != null) {
            listing.setActive(request.getActive());
        }
        if (request.getBuyerOutOfStock() != null) {
            listing.setBuyerOutOfStock(request.getBuyerOutOfStock());
            if (request.getBuyerOutOfStock()) {
                listing.setActive(true);
            }
        }

        validateListingPricing(listing);
        listing.setUpdatedBy(actorUserId);
        VendorListingResponse response = toResponse(vendorListingRepository.save(listing), context.shopName());
        attachListingImages(List.of(response));
        catalogBrowseCache.evictAll();
        return response;
    }

    @Transactional
    public void deleteMyListing(UUID vendorId, UUID listingId, UUID actorUserId) {
        VendorListing listing = loadVendorListing(vendorId, listingId);
        MasterItem item = listing.getMasterItem();
        String productCode = item.getProductCode() == null || item.getProductCode().isBlank()
                ? item.getId().toString()
                : item.getProductCode();
        foodMenuItemRepository.clearVendorListingIds(List.of(listingId));
        vendorListingImageRepository.deleteByListingId(listingId);
        vendorListingImageRepository.flush();
        vendorListingRepository.delete(listing);
        vendorListingRepository.flush();
        catalogBrowseCache.evictAll();
        recordCatalogAudit(
                "DELETE_VENDOR_LISTING",
                "Deleted listing " + item.getName() + " (" + productCode + ")",
                "VENDOR_LISTING",
                listingId,
                actorUserId,
                Map.of(
                        "listingId", listingId.toString(),
                        "vendorId", vendorId.toString(),
                        "masterItemId", item.getId().toString(),
                        "productCode", productCode,
                        "name", item.getName()),
                null);
    }

    @Transactional(readOnly = true)
    public List<CategoryResponse> listCategories() {
        List<Category> all = categoryRepository.findAllByOrderByNameAsc();
        return all.stream()
                .filter(category -> isListedCategory(category)
                        || (category.getParent() == null && all.stream().anyMatch(child ->
                                child.getParent() != null
                                        && category.getId().equals(child.getParent().getId())
                                        && isListedCategory(child))))
                .map(category -> CategoryVisibilityService.toCategory(category, 0, 0))
                .toList();
    }

    private static boolean isListedCategory(Category category) {
        if (category.getStatus() != CatalogItemStatus.ACTIVE) {
            return false;
        }
        Category parent = category.getParent();
        return parent == null || parent.getStatus() == CatalogItemStatus.ACTIVE;
    }

    @Transactional(readOnly = true)
    public List<UnitResponse> listUnits() {
        return unitRepository.findByStatusOrderByCodeAsc(CatalogItemStatus.ACTIVE).stream()
                .map(this::toUnit)
                .toList();
    }

    @Transactional
    public CategoryResponse createCategory(CreateCategoryRequest request, UUID actorUserId) {
        String name = normalizeCategoryName(request.getName());
        if (name.isEmpty()) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Category name is required");
        }
        if (categoryRepository.existsByNameIgnoreCase(name)) {
            throw new BusinessException(ErrorCode.CONFLICT, "Category “" + name + "” already exists");
        }
        Category parent = resolveParentCategory(request.getParentId(), null);
        Category category = Category.builder()
                .name(name)
                .description(blankToNull(
                        SearchNames.scrubCompetitorBranding(request.getDescription())))
                .parent(parent)
                .categoryLine(parent == null ? resolveCategoryLine(request.getCategoryLineId()) : null)
                .status(CatalogItemStatus.ACTIVE)
                .build();
        category.setCreatedBy(actorUserId);
        category.setUpdatedBy(actorUserId);
        Category saved = categoryRepository.save(category);
        recordCatalogAudit(
                "CREATE_CATEGORY",
                "Created category " + name,
                "CATEGORY",
                saved.getId(),
                actorUserId,
                null,
                CatalogAuditSnapshots.category(saved));
        catalogBrowseCache.evictAll();
        return CategoryVisibilityService.toCategory(saved, 0, 0, 0);
    }

    @Transactional
    public void deleteCategory(UUID categoryId, UUID actorUserId) {
        Category category = categoryRepository.findById(categoryId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Category not found"));
        if (categoryRepository.existsByParent_Id(categoryId)) {
            throw new BusinessException(
                    ErrorCode.CONFLICT,
                    "Cannot delete “" + category.getName() + "” — move or delete its sub-categories first.");
        }
        long itemCount = masterItemRepository.countByCategory_Id(categoryId);
        if (itemCount > 0) {
            throw new BusinessException(
                    ErrorCode.CONFLICT,
                    "Cannot delete “" + category.getName() + "” — " + itemCount
                            + (itemCount == 1 ? " item uses" : " items use")
                            + " this category. Move or delete those items first.");
        }
        Map<String, Object> beforeCategory = CatalogAuditSnapshots.category(category);
        categoryRepository.delete(category);
        recordCatalogAudit(
                "DELETE_CATEGORY",
                "Deleted category " + category.getName(),
                "CATEGORY",
                categoryId,
                actorUserId,
                beforeCategory,
                null);
        catalogBrowseCache.evictAll();
    }

    @Transactional
    public CategoryResponse updateCategory(UUID categoryId, CreateCategoryRequest request, UUID actorUserId) {
        Category category = categoryRepository.findById(categoryId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Category not found"));
        Map<String, Object> beforeCategory = CatalogAuditSnapshots.category(category);
        String name = normalizeCategoryName(request.getName());
        if (name.isEmpty()) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Category name is required");
        }
        if (categoryRepository.existsByNameIgnoreCaseAndIdNot(name, categoryId)) {
            throw new BusinessException(ErrorCode.CONFLICT, "Category “" + name + "” already exists");
        }
        category.setName(name);
        category.setDescription(blankToNull(
                SearchNames.scrubCompetitorBranding(request.getDescription())));
        if (Boolean.TRUE.equals(request.getApplyParent()) || request.getParentId() != null) {
            Category parent = resolveParentCategory(request.getParentId(), categoryId);
            category.setParent(parent);
            if (parent != null) {
                category.setCategoryLine(null);
            }
        }
        if (category.getParent() == null
                && (Boolean.TRUE.equals(request.getApplyCategoryLine()) || request.getCategoryLineId() != null)) {
            category.setCategoryLine(resolveCategoryLine(request.getCategoryLineId()));
        }
        category.setUpdatedBy(actorUserId);
        Category saved = categoryRepository.save(category);
        Map<String, Object> afterCategory = CatalogAuditSnapshots.category(saved);
        recordCatalogAudit(
                "UPDATE_CATEGORY",
                "Updated category " + name,
                "CATEGORY",
                categoryId,
                actorUserId,
                beforeCategory,
                afterCategory);
        catalogBrowseCache.evictAll();
        return toCategory(saved);
    }

    private CategoryResponse toCategoryWithItemCount(Category category) {
        long items = masterItemRepository.countByCategory_Id(category.getId());
        if (category.getParent() == null) {
            for (Category child : categoryRepository.findByParent_Id(category.getId())) {
                items += masterItemRepository.countByCategory_Id(child.getId());
            }
        }
        return CategoryVisibilityService.toCategory(category, 0, 0, items);
    }

    @Transactional
    public CategoryResponse setCategoryImage(UUID categoryId, SetCategoryImageRequest request) {
        Category category = categoryRepository.findById(categoryId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Category not found"));
        boolean clear = request.getMediaId() == null
                || request.getUrl() == null
                || request.getUrl().isBlank();
        if (clear) {
            category.setImageMediaId(null);
            category.setImageUrl(null);
        } else {
            category.setImageMediaId(request.getMediaId());
            category.setImageUrl(request.getUrl().trim());
        }
        return toCategoryWithItemCount(categoryRepository.save(category));
    }

    private Category resolveParentCategory(UUID parentId, UUID categoryId) {
        if (parentId == null) {
            return null;
        }
        if (categoryId != null && parentId.equals(categoryId)) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "A category cannot be its own parent");
        }
        Category parent = categoryRepository.findById(parentId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Parent category not found"));
        if (parent.getParent() != null) {
            throw new BusinessException(
                    ErrorCode.VALIDATION_ERROR,
                    "Sub-category must sit under a top-level category");
        }
        if (categoryId != null && categoryRepository.existsByParent_Id(categoryId)) {
            throw new BusinessException(
                    ErrorCode.VALIDATION_ERROR,
                    "Move sub-categories first before making this a sub-category");
        }
        return parent;
    }

    private CategoryLine resolveCategoryLine(UUID lineId) {
        if (lineId == null) {
            return null;
        }
        return categoryLineRepository.findById(lineId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Category line not found"));
    }

    static String normalizeCategoryName(String raw) {
        if (raw == null) {
            return "";
        }
        return raw.trim().replaceAll("\\s+", " ");
    }

    @Transactional(readOnly = true)
    public PageResponse<MasterItemSummaryResponse> listMasterItems(
            UUID categoryId,
            UUID unitId,
            BigDecimal gstPercent,
            String q,
            Boolean hasImages,
            int page,
            int size,
            String sort,
            String dir) {
        PageRequest pageable = PageRequest.of(page, size, masterItemSort(sort, dir));
        String query = q == null ? "" : q.trim();
        BigDecimal gstFilter = gstPercent == null ? null : gstPercent.setScale(2, RoundingMode.UNNECESSARY);
        Page<MasterItem> items = masterItemRepository.searchActive(
                CatalogItemStatus.ACTIVE, categoryId, unitId, gstFilter, query, hasImages, pageable);
        List<MasterItemSummaryResponse> summaries = items.getContent().stream()
                .map(this::toMasterSummary)
                .toList();
        attachImageUrls(summaries);
        return PageResponse.<MasterItemSummaryResponse>builder()
                .items(summaries)
                .page(items.getNumber())
                .size(items.getSize())
                .totalElements(items.getTotalElements())
                .totalPages(items.getTotalPages())
                .build();
    }

    private static Sort masterItemSort(String sort, String dir) {
        String field = switch (sort == null ? "name" : sort.toLowerCase(Locale.ROOT)) {
            case "mrp" -> "mrp";
            case "category" -> "category.name";
            case "unit" -> "unit.code";
            default -> "name";
        };
        Sort.Direction direction = "desc".equalsIgnoreCase(dir) ? Sort.Direction.DESC : Sort.Direction.ASC;
        return Sort.by(direction, field);
    }

    @Transactional(readOnly = true)
    public List<String> listMasterItemImageUrls(UUID masterItemId) {
        return masterItemImageRepository.findByMasterItemIdOrderBySortOrderAsc(masterItemId).stream()
                .map(MasterItemImage::getPublicUrl)
                .toList();
    }

    @Transactional
    public List<String> setMasterItemImages(UUID masterItemId, SetMasterItemImagesRequest request) {
        MasterItem item = masterItemRepository.findById(masterItemId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Master item not found"));
        if (item.getStatus() != CatalogItemStatus.ACTIVE) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Master item is not active");
        }
        List<SetMasterItemImagesRequest.ImageRef> refs = request.getImages() == null
                ? List.of()
                : request.getImages();
        if (refs.size() > CatalogImageLimits.MAX_PRODUCT_IMAGES) {
            throw new BusinessException(
                    ErrorCode.VALIDATION_ERROR,
                    "At most " + CatalogImageLimits.MAX_PRODUCT_IMAGES + " images allowed");
        }
        masterItemImageRepository.deleteByMasterItemId(masterItemId);
        masterItemImageRepository.flush();
        short order = 0;
        for (SetMasterItemImagesRequest.ImageRef ref : refs) {
            String url = ref.getUrl().trim();
            if (url.isEmpty()) {
                throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Image URL is required");
            }
            masterItemImageRepository.save(MasterItemImage.builder()
                    .masterItemId(masterItemId)
                    .mediaId(ref.getMediaId())
                    .publicUrl(url)
                    .sortOrder(order++)
                    .build());
        }
        if (!refs.isEmpty()) {
            masterItemRepository.save(item);
        }
        catalogBrowseCache.evictAll();
        return listMasterItemImageUrls(masterItemId);
    }

    @Transactional(readOnly = true)
    public List<String> listVendorListingImageUrls(UUID vendorId, UUID listingId) {
        loadVendorListing(vendorId, listingId);
        return vendorListingImageRepository.findByListingIdOrderBySortOrderAsc(listingId).stream()
                .map(VendorListingImage::getPublicUrl)
                .toList();
    }

    @Transactional
    public List<String> setVendorListingImages(
            UUID vendorId, UUID listingId, SetVendorListingImagesRequest request) {
        loadVendorListing(vendorId, listingId);
        List<SetVendorListingImagesRequest.ImageRef> refs = request.getImages() == null
                ? List.of()
                : request.getImages();
        if (refs.size() > CatalogImageLimits.MAX_PRODUCT_IMAGES) {
            throw new BusinessException(
                    ErrorCode.VALIDATION_ERROR,
                    "At most " + CatalogImageLimits.MAX_PRODUCT_IMAGES + " images allowed");
        }
        vendorListingImageRepository.deleteByListingId(listingId);
        vendorListingImageRepository.flush();
        short order = 0;
        for (SetVendorListingImagesRequest.ImageRef ref : refs) {
            if (ref.getMediaId() == null) {
                throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Image mediaId is required");
            }
            if (ref.getUrl() == null || ref.getUrl().isBlank()) {
                throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Image URL is required");
            }
            String url = ref.getUrl().trim();
            vendorListingImageRepository.save(VendorListingImage.builder()
                    .listingId(listingId)
                    .mediaId(ref.getMediaId())
                    .publicUrl(url)
                    .sortOrder(order++)
                    .build());
        }
        catalogBrowseCache.evictAll();
        return listVendorListingImageUrls(vendorId, listingId);
    }

    @Transactional(readOnly = true)
    public MasterItemSummaryResponse getMasterItem(UUID masterItemId) {
        MasterItem item = masterItemRepository.findById(masterItemId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Master item not found"));
        if (item.getStatus() != CatalogItemStatus.ACTIVE) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Master item is not active");
        }
        MasterItemSummaryResponse summary = toMasterSummary(item);
        attachImageUrls(List.of(summary));
        return summary;
    }

    @Transactional
    public MasterItemSummaryResponse createMasterItem(CreateMasterItemRequest request, UUID actorUserId) {
        Category category = categoryRepository.findById(request.getCategoryId())
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Category not found"));
        Unit unit = unitRepository.findById(request.getUnitId())
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Unit not found"));
        if (unit.getStatus() != CatalogItemStatus.ACTIVE) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Unit is not active");
        }

        MasterItem item = MasterItem.builder()
                .category(category)
                .unit(unit)
                .productCode(productCodeService.nextCode())
                .name(request.getName().trim())
                .searchNames(SearchNames.normalize(request.getSearchNames()))
                .description(blankToNull(request.getDescription()))
                .mrp(request.getMrp())
                .status(CatalogItemStatus.ACTIVE)
                .build();
        applyBarcode(item, request.getBarcode());
        ProductTaxCompliance.applyTaxFields(
                item,
                request.getHsnCode(),
                request.getGstPercent(),
                request.getCessPercent(),
                request.getPriceIncludesTax(),
                request.getCountryOfOrigin());
        item.setCreatedBy(actorUserId);
        item.setUpdatedBy(actorUserId);
        MasterItem savedItem = masterItemRepository.save(item);
        MasterItemSummaryResponse created = toMasterSummary(savedItem);
        created.setImageUrls(List.of());
        recordCatalogAudit(
                "CREATE_MASTER_ITEM",
                "Created item " + created.getName(),
                "MASTER_ITEM",
                created.getMasterItemId(),
                actorUserId,
                null,
                CatalogAuditSnapshots.masterItem(savedItem));
        return created;
    }

    @Transactional
    public MasterItemSummaryResponse updateMasterItem(
            UUID masterItemId, CreateMasterItemRequest request, UUID actorUserId) {
        MasterItem item = masterItemRepository.findById(masterItemId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Master item not found"));
        if (item.getStatus() != CatalogItemStatus.ACTIVE) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Master item is not active");
        }
        Map<String, Object> beforeItem = CatalogAuditSnapshots.masterItem(item);
        Category category = categoryRepository.findById(request.getCategoryId())
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Category not found"));
        Unit unit = unitRepository.findById(request.getUnitId())
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Unit not found"));
        if (unit.getStatus() != CatalogItemStatus.ACTIVE) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Unit is not active");
        }
        item.setCategory(category);
        item.setUnit(unit);
        item.setName(request.getName().trim());
        item.setSearchNames(SearchNames.normalize(request.getSearchNames()));
        item.setDescription(blankToNull(request.getDescription()));
        item.setMrp(request.getMrp());
        applyBarcode(item, request.getBarcode());
        ProductTaxCompliance.applyTaxFields(
                item,
                request.getHsnCode(),
                request.getGstPercent(),
                request.getCessPercent(),
                request.getPriceIncludesTax(),
                request.getCountryOfOrigin());
        item.setUpdatedBy(actorUserId);
        MasterItem savedItem = masterItemRepository.save(item);
        MasterItemSummaryResponse updated = toMasterSummary(savedItem);
        attachImageUrls(List.of(updated));
        recordCatalogAudit(
                "UPDATE_MASTER_ITEM",
                "Updated item " + updated.getName(),
                "MASTER_ITEM",
                masterItemId,
                actorUserId,
                beforeItem,
                CatalogAuditSnapshots.masterItem(savedItem));
        catalogBrowseCache.evictAll();
        return updated;
    }

    @Transactional(readOnly = true)
    public List<MasterItemVendorUsageResponse> listMasterItemVendorUsages(UUID masterItemId) {
        if (!masterItemRepository.existsById(masterItemId)) {
            throw new BusinessException(ErrorCode.NOT_FOUND, "Master item not found");
        }
        List<VendorListing> listings = vendorListingRepository.findByMasterItem_IdOrderByCreatedAtDesc(masterItemId);
        List<UUID> shopIds = listings.stream().map(VendorListing::getShopId).distinct().toList();
        Map<UUID, VendorShopClient.ShopInfo> shops = vendorShopClient.getShopsByIds(shopIds);
        return listings.stream()
                .map(listing -> {
                    VendorShopClient.ShopInfo shop = shops.get(listing.getShopId());
                    String shopName = shop != null && shop.shopName() != null && !shop.shopName().isBlank()
                            ? shop.shopName()
                            : "Unknown shop";
                    return MasterItemVendorUsageResponse.builder()
                            .listingId(listing.getId())
                            .vendorId(listing.getVendorId())
                            .shopId(listing.getShopId())
                            .shopName(shopName)
                            .townId(listing.getTownId())
                            .active(listing.isActive())
                            .build();
                })
                .toList();
    }

    @Transactional
    public void deleteMasterItem(UUID masterItemId, UUID actorUserId) {
        deleteMasterItem(masterItemId, actorUserId, false);
    }

    @Transactional
    public void deleteMasterItem(UUID masterItemId, UUID actorUserId, boolean removeListings) {
        MasterItem item = masterItemRepository.findById(masterItemId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Master item not found"));
        String productCode = item.getProductCode() == null || item.getProductCode().isBlank()
                ? masterItemId.toString()
                : item.getProductCode();
        List<VendorListing> listings = vendorListingRepository.findByMasterItem_IdOrderByCreatedAtDesc(masterItemId);
        if (!listings.isEmpty()) {
            throw new BusinessException(
                    ErrorCode.CONFLICT,
                    "“" + item.getName() + "” (" + productCode + ") is used by " + listings.size()
                            + (listings.size() == 1
                                    ? " vendor listing. The vendor must delete that listing first."
                                    : " vendor listings. Each vendor must delete their own listing first."));
        }
        Map<String, Object> beforeItem = CatalogAuditSnapshots.masterItem(item);
        foodMenuItemRepository.clearMasterItemId(masterItemId);
        recipeIngredientRepository.deleteByMasterItemId(masterItemId);
        masterItemImageRepository.deleteByMasterItemId(masterItemId);
        masterItemImageRepository.flush();
        masterItemRepository.delete(item);
        catalogBrowseCache.evictAll();
        recordCatalogAudit(
                "DELETE_MASTER_ITEM",
                "Deleted item " + item.getName() + " (" + productCode + ")",
                "MASTER_ITEM",
                masterItemId,
                actorUserId,
                beforeItem,
                null);
    }

    private void recordCatalogAudit(
            String action,
            String headline,
            String entityType,
            UUID entityId,
            UUID actorUserId,
            Map<String, Object> before,
            Map<String, Object> after) {
        List<String> lines = CatalogAuditChangeLines.diff(before, after);
        if (lines.isEmpty() && action.contains("UPDATE")) {
            return;
        }
        String summary = CatalogAuditChangeLines.appendDetails(headline, lines);
        adminAuditClient.record(
                "catalog",
                action,
                summary,
                actorUserId,
                null,
                entityType,
                entityId,
                before,
                after,
                lines);
    }

    private String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }

    /** Blank clears the barcode. Digits only, so a scanner code stores as printed. */
    private void applyBarcode(MasterItem item, String raw) {
        String barcode = raw == null ? "" : raw.replaceAll("\\s+", "");
        if (barcode.isEmpty()) {
            item.setBarcode(null);
            return;
        }
        if (!barcode.matches("[0-9]{4,14}")) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Barcode must be 4–14 digits");
        }
        masterItemRepository.findByBarcode(barcode).ifPresent(existing -> {
            if (item.getId() == null || !existing.getId().equals(item.getId())) {
                throw new BusinessException(
                        ErrorCode.CONFLICT,
                        "Barcode " + barcode + " is already on " + existing.getName());
            }
        });
        item.setBarcode(barcode);
    }

    @Transactional(readOnly = true)
    public PageResponse<AdminListingResponse> listAdminListings(
            UUID townId,
            UUID vendorId,
            String shopName,
            Boolean active,
            int page,
            int size) {
        PageRequest pageable = PageRequest.of(page, size);
        Page<VendorListing> listings = vendorListingRepository.findForAdmin(townId, vendorId, active, pageable);

        List<UUID> shopIds = listings.getContent().stream().map(VendorListing::getShopId).distinct().toList();
        Map<UUID, VendorShopClient.ShopInfo> shops = vendorShopClient.getShopsByIds(shopIds);

        String shopFilter = shopName == null || shopName.isBlank() ? null : shopName.trim().toLowerCase(Locale.ROOT);

        List<AdminListingResponse> items = listings.getContent().stream()
                .map(listing -> {
                    VendorShopClient.ShopInfo shop = shops.get(listing.getShopId());
                    String resolvedShopName = shop != null ? shop.shopName() : "Unknown shop";
                    return toAdminResponse(listing, resolvedShopName);
                })
                .filter(item -> shopFilter == null || item.getShopName().toLowerCase(Locale.ROOT).contains(shopFilter))
                .toList();

        return PageResponse.<AdminListingResponse>builder()
                .items(items)
                .page(listings.getNumber())
                .size(listings.getSize())
                .totalElements(shopFilter == null ? listings.getTotalElements() : items.size())
                .totalPages(listings.getTotalPages())
                .build();
    }

    private VendorListing createOrUpdateListing(
            UUID vendorId,
            UUID actorUserId,
            VendorShopClient.VendorShopContext context,
            CreateVendorListingRequest request) {
        MasterItem masterItem = masterItemRepository.findByIdAndStatus(request.getMasterItemId(), CatalogItemStatus.ACTIVE)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Master item not found"));
        ProductTaxCompliance.validateForSale(masterItem);

        BigDecimal vendorMrp = request.getVendorMrp() != null ? request.getVendorMrp() : masterItem.getMrp();
        ListingPricing.validatePricing(
                request.getPrice(),
                vendorMrp,
                request.getDiscountPrice(),
                request.getSpecialDiscountPrice(),
                request.getSpecialDiscountValidFrom(),
                request.getSpecialDiscountValidTo());

        VendorListing listing = vendorListingRepository
                .findByVendorIdAndMasterItemId(vendorId, masterItem.getId())
                .orElse(null);

        if (listing == null) {
            listing = VendorListing.builder()
                    .townId(context.townId())
                    .vendorId(vendorId)
                    .shopId(context.shopId())
                    .masterItem(masterItem)
                    .build();
            listing.setCreatedBy(actorUserId);
        }

        listing.setVendorMrp(vendorMrp);
        listing.setPrice(request.getPrice());
        listing.setDiscountPrice(request.getDiscountPrice());
        listing.setSpecialDiscountPrice(request.getSpecialDiscountPrice());
        listing.setSpecialDiscountValidFrom(request.getSpecialDiscountValidFrom());
        listing.setSpecialDiscountValidTo(request.getSpecialDiscountValidTo());
        listing.setVendorNote(request.getVendorNote());
        listing.setSearchNames(SearchNames.normalize(request.getSearchNames()));
        if (request.getBuyerOutOfStock() != null && request.getBuyerOutOfStock()) {
            listing.setBuyerOutOfStock(true);
            listing.setActive(true);
        } else {
            if (request.getBuyerOutOfStock() != null) {
                listing.setBuyerOutOfStock(false);
            } else if (Boolean.TRUE.equals(request.getActive())) {
                listing.setBuyerOutOfStock(false);
            } else if (Boolean.FALSE.equals(request.getActive())) {
                listing.setBuyerOutOfStock(false);
            }
            listing.setActive(request.getActive() == null || request.getActive());
        }
        listing.setPriceUpdatedAt(Instant.now());
        listing.setUpdatedBy(actorUserId);
        return vendorListingRepository.save(listing);
    }

    private void applyPartialPricing(VendorListing listing, UpdateVendorListingRequest request) {
        boolean pricingChanged = false;
        if (request.getVendorMrp() != null) {
            listing.setVendorMrp(request.getVendorMrp());
            pricingChanged = true;
        }
        if (request.getPrice() != null) {
            listing.setPrice(request.getPrice());
            pricingChanged = true;
        }
        if (request.getDiscountPrice() != null) {
            listing.setDiscountPrice(request.getDiscountPrice());
            pricingChanged = true;
        }
        if (request.getSpecialDiscountPrice() != null) {
            listing.setSpecialDiscountPrice(request.getSpecialDiscountPrice());
            listing.setSpecialDiscountValidFrom(request.getSpecialDiscountValidFrom());
            listing.setSpecialDiscountValidTo(request.getSpecialDiscountValidTo());
            pricingChanged = true;
        }
        if (pricingChanged) {
            listing.setPriceUpdatedAt(Instant.now());
        }
    }

    private void applyPricingReplace(VendorListing listing, UpdateVendorListingRequest request) {
        if (request.getPrice() == null) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Price is required");
        }
        listing.setVendorMrp(request.getVendorMrp());
        listing.setPrice(request.getPrice());
        listing.setDiscountPrice(request.getDiscountPrice());
        listing.setSpecialDiscountPrice(request.getSpecialDiscountPrice());
        listing.setSpecialDiscountValidFrom(request.getSpecialDiscountValidFrom());
        listing.setSpecialDiscountValidTo(request.getSpecialDiscountValidTo());
        listing.setPriceUpdatedAt(Instant.now());
    }

    private void validateListingPricing(VendorListing listing) {
        ListingPricing.validatePricing(
                listing.getPrice(),
                listing.getVendorMrp(),
                listing.getDiscountPrice(),
                listing.getSpecialDiscountPrice(),
                listing.getSpecialDiscountValidFrom(),
                listing.getSpecialDiscountValidTo());
    }

    private VendorListing loadVendorListing(UUID vendorId, UUID listingId) {
        return vendorListingRepository.findByIdAndVendorId(listingId, vendorId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Listing not found"));
    }

    private CategoryResponse toCategory(Category category) {
        return toCategoryWithItemCount(category);
    }

    private UnitResponse toUnit(Unit unit) {
        return UnitResponse.builder()
                .id(unit.getId())
                .code(unit.getCode())
                .label(unit.getLabel())
                .displayName(unit.getLabel())
                .build();
    }

    private MasterItemSummaryResponse toMasterSummary(MasterItem item) {
        return MasterItemSummaryResponse.builder()
                .masterItemId(item.getId())
                .productCode(item.getProductCode())
                .categoryId(item.getCategory().getId())
                .parentCategoryId(item.getCategory().getParent() == null
                        ? null
                        : item.getCategory().getParent().getId())
                .unitId(item.getUnit().getId())
                .name(item.getName())
                .searchNames(SearchNames.scrubCompetitorBranding(item.getSearchNames()))
                .unit(item.getUnit().getCode())
                .category(item.getCategory().getName())
                .parentCategory(item.getCategory().getParent() == null
                        ? null
                        : item.getCategory().getParent().getName())
                .mrp(item.getMrp())
                .barcode(item.getBarcode())
                .hsnCode(item.getHsnCode())
                .gstPercent(item.getGstPercent())
                .cessPercent(item.getCessPercent())
                .priceIncludesTax(item.isPriceIncludesTax())
                .countryOfOrigin(item.getCountryOfOrigin())
                .imageUrls(List.of())
                .build();
    }

    private void attachImageUrls(List<MasterItemSummaryResponse> summaries) {
        if (summaries.isEmpty()) {
            return;
        }
        List<UUID> ids = summaries.stream().map(MasterItemSummaryResponse::getMasterItemId).toList();
        Map<UUID, List<String>> byMaster = new HashMap<>();
        for (MasterItemImage image : masterItemImageRepository.findByMasterItemIdInOrderByMasterItemIdAscSortOrderAsc(ids)) {
            byMaster.computeIfAbsent(image.getMasterItemId(), ignored -> new ArrayList<>()).add(image.getPublicUrl());
        }
        for (MasterItemSummaryResponse summary : summaries) {
            summary.setImageUrls(byMaster.getOrDefault(summary.getMasterItemId(), List.of()));
        }
    }

    private AdminListingResponse toAdminResponse(VendorListing listing, String shopName) {
        return AdminListingResponse.builder()
                .listingId(listing.getId())
                .townId(listing.getTownId())
                .vendorId(listing.getVendorId())
                .shopId(listing.getShopId())
                .shopName(shopName)
                .masterItemId(listing.getMasterItem().getId())
                .productCode(listing.getMasterItem().getProductCode())
                .itemName(listing.getMasterItem().getName())
                .category(listing.getMasterItem().getCategory().getName())
                .unit(listing.getMasterItem().getUnit().getCode())
                .mrp(ListingPricing.resolveMrp(listing))
                .price(listing.getPrice())
                .discountPrice(listing.getDiscountPrice())
                .effectivePrice(ListingPricing.resolveEffectivePrice(listing))
                .vendorNote(listing.getVendorNote())
                .active(listing.isActive())
                .build();
    }

    private VendorListingResponse toResponse(VendorListing listing, String shopName) {
        Instant now = Instant.now();
        BigDecimal mrp = ListingPricing.resolveMrp(listing);
        BigDecimal effectivePrice = ListingPricing.resolveEffectivePrice(listing);
        boolean specialActive = ListingPricing.isSpecialDiscountActive(
                listing.getSpecialDiscountPrice(),
                listing.getSpecialDiscountValidFrom(),
                listing.getSpecialDiscountValidTo(),
                now);

        var masterItem = listing.getMasterItem();
        var category = masterItem.getCategory();

        return VendorListingResponse.builder()
                .listingId(listing.getId())
                .masterItemId(masterItem.getId())
                .productCode(masterItem.getProductCode())
                .categoryId(category != null ? category.getId() : null)
                .parentCategoryId(category != null && category.getParent() != null
                        ? category.getParent().getId()
                        : null)
                .category(category != null ? category.getName() : null)
                .parentCategory(category != null && category.getParent() != null
                        ? category.getParent().getName()
                        : null)
                .name(masterItem.getName())
                .unit(masterItem.getUnit().getCode())
                .townId(listing.getTownId())
                .vendorId(listing.getVendorId())
                .shopId(listing.getShopId())
                .shopName(shopName)
                .masterMrp(listing.getMasterItem().getMrp())
                .vendorMrp(listing.getVendorMrp())
                .mrp(mrp)
                .price(listing.getPrice())
                .discountPrice(listing.getDiscountPrice())
                .specialDiscountPrice(listing.getSpecialDiscountPrice())
                .specialDiscountValidFrom(listing.getSpecialDiscountValidFrom())
                .specialDiscountValidTo(listing.getSpecialDiscountValidTo())
                .specialDiscountActive(specialActive)
                .effectivePrice(effectivePrice)
                .vendorNote(listing.getVendorNote())
                .searchNames(SearchNames.scrubCompetitorBranding(listing.getSearchNames()))
                .active(listing.isActive())
                .buyerOutOfStock(listing.isBuyerOutOfStock())
                .imageUrls(List.of())
                .listingImageUrls(List.of())
                .masterImageUrls(List.of())
                .customImages(false)
                .build();
    }

    private void attachListingImages(List<VendorListingResponse> responses) {
        if (responses.isEmpty()) {
            return;
        }
        List<UUID> listingIds = responses.stream().map(VendorListingResponse::getListingId).toList();
        List<UUID> masterIds = responses.stream().map(VendorListingResponse::getMasterItemId).distinct().toList();

        Map<UUID, List<String>> listingImages = new HashMap<>();
        for (VendorListingImage image : vendorListingImageRepository
                .findByListingIdInOrderByListingIdAscSortOrderAsc(listingIds)) {
            listingImages.computeIfAbsent(image.getListingId(), ignored -> new ArrayList<>())
                    .add(image.getPublicUrl());
        }

        Map<UUID, List<String>> masterImages = new HashMap<>();
        for (MasterItemImage image : masterItemImageRepository
                .findByMasterItemIdInOrderByMasterItemIdAscSortOrderAsc(masterIds)) {
            masterImages.computeIfAbsent(image.getMasterItemId(), ignored -> new ArrayList<>())
                    .add(image.getPublicUrl());
        }

        for (VendorListingResponse response : responses) {
            List<String> custom = listingImages.getOrDefault(response.getListingId(), List.of());
            List<String> master = masterImages.getOrDefault(response.getMasterItemId(), List.of());
            response.setListingImageUrls(custom);
            response.setMasterImageUrls(master);
            response.setCustomImages(!custom.isEmpty());
            response.setImageUrls(custom.isEmpty() ? master : custom);
        }
    }
}
