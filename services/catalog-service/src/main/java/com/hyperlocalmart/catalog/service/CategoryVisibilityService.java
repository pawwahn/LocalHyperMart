package com.hyperlocalmart.catalog.service;

import com.hyperlocalmart.catalog.client.AdminAuditClient;
import com.hyperlocalmart.catalog.dto.request.SetCategoryTownVisibilityRequest;
import com.hyperlocalmart.catalog.dto.response.BulkCategoryVisibilityResponse;
import com.hyperlocalmart.catalog.dto.response.CategoryResponse;
import com.hyperlocalmart.catalog.dto.response.CategoryTownVisibilityResponse;
import com.hyperlocalmart.catalog.entity.CatalogItemStatus;
import com.hyperlocalmart.catalog.entity.Category;
import com.hyperlocalmart.catalog.entity.CategoryTownOverride;
import com.hyperlocalmart.catalog.repository.CategoryRepository;
import com.hyperlocalmart.catalog.repository.CategoryTownOverrideRepository;
import com.hyperlocalmart.catalog.repository.MasterItemRepository;
import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class CategoryVisibilityService {

    private final CategoryRepository categoryRepository;
    private final CategoryTownOverrideRepository overrideRepository;
    private final MasterItemRepository masterItemRepository;
    private final AdminAuditClient adminAuditClient;
    private final CatalogBrowseCache catalogBrowseCache;

    @Transactional(readOnly = true)
    public boolean isVisibleInTown(Category category, UUID townId) {
        if (category == null || !isSelfVisibleInTown(category, townId)) {
            return false;
        }
        Category parent = category.getParent();
        return parent == null || isSelfVisibleInTown(parent, townId);
    }

    @Transactional(readOnly = true)
    public List<CategoryResponse> listVisibleInTown(UUID townId) {
        Map<UUID, Boolean> overrides = new HashMap<>();
        for (CategoryTownOverride row : overrideRepository.findByTownId(townId)) {
            overrides.put(row.getCategoryId(), row.isVisible());
        }
        List<Category> all = categoryRepository.findAllByOrderByNameAsc();
        return all.stream()
                .filter(category -> isVisibleInTown(category, overrides)
                        || (category.getParent() == null && all.stream().anyMatch(child ->
                                child.getParent() != null
                                        && category.getId().equals(child.getParent().getId())
                                        && isVisibleInTown(child, overrides))))
                .map(category -> toCategory(category, 0, 0))
                .toList();
    }

    @Transactional(readOnly = true)
    public List<CategoryResponse> listForAdmin() {
        Map<UUID, long[]> counts = loadOverrideCounts();
        Map<UUID, Long> itemCounts = loadItemCounts();
        List<Category> all = categoryRepository.findAllByOrderByNameAsc();
        return all.stream()
                .map(category -> {
                    long[] pair = counts.getOrDefault(category.getId(), new long[] {0, 0});
                    long items = itemCounts.getOrDefault(category.getId(), 0L);
                    if (category.getParent() == null) {
                        for (Category child : all) {
                            if (child.getParent() != null && category.getId().equals(child.getParent().getId())) {
                                items += itemCounts.getOrDefault(child.getId(), 0L);
                            }
                        }
                    }
                    return toCategory(category, pair[0], pair[1], items);
                })
                .toList();
    }

    @Transactional
    public CategoryResponse setPaused(UUID categoryId, boolean paused, UUID actorUserId) {
        Category category = requireCategory(categoryId);
        category.setStatus(paused ? CatalogItemStatus.INACTIVE : CatalogItemStatus.ACTIVE);
        category.setUpdatedBy(actorUserId);
        overrideRepository.deleteByCategoryId(categoryId);
        categoryRepository.save(category);
        adminAuditClient.record(
                "catalog",
                paused ? "PAUSE_CATEGORY" : "RESUME_CATEGORY",
                (paused ? "Paused " : "Resumed ") + category.getName(),
                actorUserId,
                null,
                categoryId);
        catalogBrowseCache.evictAll();
        return toCategory(category, 0, 0, itemCount(category));
    }

    @Transactional
    public BulkCategoryVisibilityResponse setAllPaused(boolean paused, UUID actorUserId) {
        CatalogItemStatus status = paused ? CatalogItemStatus.INACTIVE : CatalogItemStatus.ACTIVE;
        int updated = categoryRepository.updateAllStatuses(status, actorUserId);
        overrideRepository.deleteAllOverrides();
        adminAuditClient.record(
                "catalog",
                paused ? "PAUSE_ALL_CATEGORIES" : "RESUME_ALL_CATEGORIES",
                (paused ? "Paused" : "Resumed") + " all categories (" + updated + ")",
                actorUserId,
                null,
                null);
        catalogBrowseCache.evictAll();
        return BulkCategoryVisibilityResponse.builder()
                .paused(paused)
                .updatedCount(updated)
                .build();
    }

    @Transactional
    public CategoryResponse applyTownVisibility(
            UUID categoryId, SetCategoryTownVisibilityRequest request, UUID actorUserId) {
        Category category = requireCategory(categoryId);
        List<UUID> townIds = distinctTownIds(request.getTownIds());
        boolean show = Boolean.TRUE.equals(request.getVisible());
        boolean globallyLive = category.getStatus() == CatalogItemStatus.ACTIVE;

        if (globallyLive == show) {
            overrideRepository.deleteByCategoryIdAndTownIdIn(categoryId, townIds);
        } else {
            Map<UUID, CategoryTownOverride> existing = new HashMap<>();
            for (CategoryTownOverride row : overrideRepository.findByCategoryIdAndTownIdIn(categoryId, townIds)) {
                existing.put(row.getTownId(), row);
            }
            List<CategoryTownOverride> toSave = new ArrayList<>();
            for (UUID townId : townIds) {
                CategoryTownOverride row = existing.get(townId);
                if (row == null) {
                    row = CategoryTownOverride.builder()
                            .categoryId(categoryId)
                            .townId(townId)
                            .visible(show)
                            .build();
                } else {
                    row.setVisible(show);
                }
                toSave.add(row);
            }
            overrideRepository.saveAll(toSave);
        }
        category.setUpdatedBy(actorUserId);
        categoryRepository.save(category);
        adminAuditClient.record(
                "catalog",
                "SET_TOWN_VISIBILITY",
                (show ? "Show" : "Hide") + " " + category.getName() + " in " + townIds.size() + " town(s)",
                actorUserId,
                townIds.isEmpty() ? null : townIds.getFirst(),
                categoryId);
        catalogBrowseCache.evictAll();
        long[] pair = countsFor(categoryId);
        return toCategory(category, pair[0], pair[1], itemCount(category));
    }

    @Transactional(readOnly = true)
    public CategoryTownVisibilityResponse getTownVisibility(UUID categoryId) {
        Category category = requireCategory(categoryId);
        List<UUID> hidden = new ArrayList<>();
        List<UUID> live = new ArrayList<>();
        for (CategoryTownOverride row : overrideRepository.findByCategoryId(categoryId)) {
            if (row.isVisible()) {
                live.add(row.getTownId());
            } else {
                hidden.add(row.getTownId());
            }
        }
        return CategoryTownVisibilityResponse.builder()
                .categoryId(categoryId)
                .paused(category.getStatus() != CatalogItemStatus.ACTIVE)
                .hiddenTownIds(hidden)
                .liveTownIds(live)
                .build();
    }

    private Category requireCategory(UUID categoryId) {
        return categoryRepository.findById(categoryId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Category not found"));
    }

    private static List<UUID> distinctTownIds(List<UUID> raw) {
        if (raw == null || raw.isEmpty()) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Select at least one town");
        }
        return List.copyOf(new LinkedHashSet<>(raw));
    }

    private Map<UUID, long[]> loadOverrideCounts() {
        Map<UUID, long[]> counts = new HashMap<>();
        for (CategoryTownOverrideRepository.CountRow row : overrideRepository.countGroupedByCategoryAndVisible()) {
            long[] pair = counts.computeIfAbsent(row.getCategoryId(), ignored -> new long[] {0, 0});
            if (row.getVisible()) {
                pair[1] = row.getCnt();
            } else {
                pair[0] = row.getCnt();
            }
        }
        return counts;
    }

    private Map<UUID, Long> loadItemCounts() {
        Map<UUID, Long> counts = new HashMap<>();
        for (MasterItemRepository.CategoryCountRow row : masterItemRepository.countGroupedByCategory()) {
            counts.put(row.getCategoryId(), row.getCnt());
        }
        return counts;
    }

    private long itemCount(Category category) {
        long items = masterItemRepository.countByCategory_Id(category.getId());
        if (category.getParent() == null) {
            for (Category child : categoryRepository.findByParent_Id(category.getId())) {
                items += masterItemRepository.countByCategory_Id(child.getId());
            }
        }
        return items;
    }

    private long[] countsFor(UUID categoryId) {
        long hidden = 0;
        long live = 0;
        for (CategoryTownOverride row : overrideRepository.findByCategoryId(categoryId)) {
            if (row.isVisible()) {
                live++;
            } else {
                hidden++;
            }
        }
        return new long[] {hidden, live};
    }

    static CategoryResponse toCategory(Category category, long hiddenTownCount, long liveTownCount) {
        return toCategory(category, hiddenTownCount, liveTownCount, 0);
    }

    static CategoryResponse toCategory(Category category, long hiddenTownCount, long liveTownCount, long itemCount) {
        Category parent = category.getParent();
        var line = category.getParent() == null ? category.getCategoryLine() : null;
        if (line == null && parent != null) {
            line = parent.getCategoryLine();
        }
        return CategoryResponse.builder()
                .id(category.getId())
                .name(category.getName())
                .description(SearchNames.scrubCompetitorBranding(category.getDescription()))
                .parentId(parent == null ? null : parent.getId())
                .parentName(parent == null ? null : parent.getName())
                .categoryLineId(line == null ? null : line.getId())
                .categoryLineName(line == null ? null : line.getName())
                .categoryLineTagline(line == null ? null : line.getTagline())
                .categoryLineSortOrder(line == null ? null : line.getSortOrder())
                .imageMediaId(category.getImageMediaId())
                .imageUrl(category.getImageUrl())
                .status(category.getStatus() == null ? CatalogItemStatus.ACTIVE.name() : category.getStatus().name())
                .hiddenTownCount(hiddenTownCount)
                .liveTownCount(liveTownCount)
                .itemCount(itemCount)
                .build();
    }

    private boolean isSelfVisibleInTown(Category category, UUID townId) {
        return overrideRepository.findByCategoryIdAndTownId(category.getId(), townId)
                .map(CategoryTownOverride::isVisible)
                .orElse(category.getStatus() == CatalogItemStatus.ACTIVE);
    }

    private static boolean isVisibleInTown(Category category, Map<UUID, Boolean> overrides) {
        if (!isSelfVisibleInTown(category, overrides)) {
            return false;
        }
        Category parent = category.getParent();
        return parent == null || isSelfVisibleInTown(parent, overrides);
    }

    private static boolean isSelfVisibleInTown(Category category, Map<UUID, Boolean> overrides) {
        return overrides.getOrDefault(
                category.getId(), category.getStatus() == CatalogItemStatus.ACTIVE);
    }
}
