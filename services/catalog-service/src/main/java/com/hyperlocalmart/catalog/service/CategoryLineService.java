package com.hyperlocalmart.catalog.service;

import com.hyperlocalmart.catalog.dto.request.CreateCategoryLineRequest;
import com.hyperlocalmart.catalog.dto.response.CategoryLineResponse;
import com.hyperlocalmart.catalog.entity.CatalogItemStatus;
import com.hyperlocalmart.catalog.entity.CategoryLine;
import com.hyperlocalmart.catalog.repository.CategoryLineRepository;
import com.hyperlocalmart.catalog.repository.CategoryRepository;
import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class CategoryLineService {

    private final CategoryLineRepository categoryLineRepository;
    private final CategoryRepository categoryRepository;
    private final CatalogBrowseCache catalogBrowseCache;

    @Transactional(readOnly = true)
    public List<CategoryLineResponse> listForAdmin() {
        return categoryLineRepository.findAllByOrderBySortOrderAscNameAsc().stream()
                .map(this::toResponse)
                .toList();
    }

    @Transactional(readOnly = true)
    public List<CategoryLineResponse> listActive() {
        return categoryLineRepository.findAllByOrderBySortOrderAscNameAsc().stream()
                .filter(line -> line.getStatus() == CatalogItemStatus.ACTIVE)
                .map(this::toResponse)
                .toList();
    }

    @Transactional
    public CategoryLineResponse create(CreateCategoryLineRequest request, UUID actorUserId) {
        String name = normalizeName(request.getName());
        if (name.isEmpty()) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Category line name is required");
        }
        if (categoryLineRepository.existsByNameIgnoreCase(name)) {
            throw new BusinessException(ErrorCode.CONFLICT, "Category line “" + name + "” already exists");
        }
        CategoryLine line = CategoryLine.builder()
                .name(name)
                .tagline(blankToNull(request.getTagline()))
                .sortOrder(request.getSortOrder() == null ? nextSortOrder() : request.getSortOrder())
                .accentColor(blankToNull(request.getAccentColor()))
                .iconEmoji(blankToNull(request.getIconEmoji()))
                .status(CatalogItemStatus.ACTIVE)
                .build();
        line.setCreatedBy(actorUserId);
        line.setUpdatedBy(actorUserId);
        CategoryLine saved = categoryLineRepository.save(line);
        catalogBrowseCache.evictAll();
        return toResponse(saved);
    }

    @Transactional
    public CategoryLineResponse update(UUID lineId, CreateCategoryLineRequest request, UUID actorUserId) {
        CategoryLine line = categoryLineRepository.findById(lineId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Category line not found"));
        String name = normalizeName(request.getName());
        if (name.isEmpty()) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Category line name is required");
        }
        if (categoryLineRepository.existsByNameIgnoreCaseAndIdNot(name, lineId)) {
            throw new BusinessException(ErrorCode.CONFLICT, "Category line “" + name + "” already exists");
        }
        line.setName(name);
        line.setTagline(blankToNull(request.getTagline()));
        if (request.getSortOrder() != null) {
            line.setSortOrder(request.getSortOrder());
        }
        line.setAccentColor(blankToNull(request.getAccentColor()));
        line.setIconEmoji(blankToNull(request.getIconEmoji()));
        line.setUpdatedBy(actorUserId);
        CategoryLine saved = categoryLineRepository.save(line);
        catalogBrowseCache.evictAll();
        return toResponse(saved);
    }

    @Transactional
    public void delete(UUID lineId) {
        CategoryLine line = categoryLineRepository.findById(lineId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Category line not found"));
        long linked = categoryRepository.countByCategoryLine_IdAndParentIsNull(lineId);
        if (linked > 0) {
            throw new BusinessException(
                    ErrorCode.CONFLICT,
                    "Cannot delete “" + line.getName() + "” — "
                            + linked + " categor" + (linked == 1 ? "y uses" : "ies use") + " this line. Reassign first.");
        }
        categoryLineRepository.delete(line);
        catalogBrowseCache.evictAll();
    }

    private CategoryLineResponse toResponse(CategoryLine line) {
        long count = categoryRepository.countByCategoryLine_IdAndParentIsNull(line.getId());
        return CategoryLineResponse.builder()
                .id(line.getId())
                .name(line.getName())
                .tagline(line.getTagline())
                .sortOrder(line.getSortOrder())
                .accentColor(line.getAccentColor())
                .iconEmoji(line.getIconEmoji())
                .status(line.getStatus() == null ? CatalogItemStatus.ACTIVE.name() : line.getStatus().name())
                .categoryCount(count)
                .build();
    }

    private int nextSortOrder() {
        return categoryLineRepository.findAllByOrderBySortOrderAscNameAsc().stream()
                .mapToInt(CategoryLine::getSortOrder)
                .max()
                .orElse(0) + 10;
    }

    private static String normalizeName(String name) {
        return name == null ? "" : name.trim().replaceAll("\\s+", " ");
    }

    private static String blankToNull(String value) {
        if (value == null) {
            return null;
        }
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }
}