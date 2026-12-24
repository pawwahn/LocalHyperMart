package com.hyperlocalmart.catalog.service;

import com.hyperlocalmart.catalog.dto.request.SetCategoryTownVisibilityRequest;
import com.hyperlocalmart.catalog.dto.response.BulkCategoryVisibilityResponse;
import com.hyperlocalmart.catalog.dto.response.CategoryResponse;
import com.hyperlocalmart.catalog.entity.CatalogItemStatus;
import com.hyperlocalmart.catalog.entity.Category;
import com.hyperlocalmart.catalog.entity.CategoryTownOverride;
import com.hyperlocalmart.catalog.client.AdminAuditClient;
import com.hyperlocalmart.catalog.repository.CategoryRepository;
import com.hyperlocalmart.catalog.repository.CategoryTownOverrideRepository;
import com.hyperlocalmart.catalog.repository.MasterItemRepository;
import org.assertj.core.groups.Tuple;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class CategoryVisibilityServiceTest {

    @Mock private CategoryRepository categoryRepository;
    @Mock private CategoryTownOverrideRepository overrideRepository;
    @Mock private MasterItemRepository masterItemRepository;
    @Mock private AdminAuditClient adminAuditClient;
    @Mock private CatalogBrowseCache catalogBrowseCache;
    @InjectMocks private CategoryVisibilityService service;

    @Test
    void listForAdmin_includesItemCounts() {
        UUID dairy = UUID.randomUUID();
        UUID snacks = UUID.randomUUID();
        Category dairyCat = Category.builder().id(dairy).name("Dairy").status(CatalogItemStatus.ACTIVE).build();
        Category snacksCat = Category.builder().id(snacks).name("Snacks").status(CatalogItemStatus.ACTIVE).build();
        when(categoryRepository.findAllByOrderByNameAsc()).thenReturn(List.of(dairyCat, snacksCat));
        when(overrideRepository.countGroupedByCategoryAndVisible()).thenReturn(List.of());
        MasterItemRepository.CategoryCountRow dairyCount = mock(MasterItemRepository.CategoryCountRow.class);
        when(dairyCount.getCategoryId()).thenReturn(dairy);
        when(dairyCount.getCnt()).thenReturn(18L);
        when(masterItemRepository.countGroupedByCategory()).thenReturn(List.of(dairyCount));

        List<CategoryResponse> result = service.listForAdmin();

        assertThat(result).extracting(CategoryResponse::getName, CategoryResponse::getItemCount)
                .containsExactly(Tuple.tuple("Dairy", 18L), Tuple.tuple("Snacks", 0L));
    }

    @Test
    void listForAdmin_rollsChildItemsIntoParentCount() {
        UUID atta = UUID.randomUUID();
        UUID basmati = UUID.randomUUID();
        Category parent = Category.builder().id(atta).name("Atta").status(CatalogItemStatus.ACTIVE).build();
        Category child = Category.builder()
                .id(basmati)
                .name("Basmati")
                .parent(parent)
                .status(CatalogItemStatus.ACTIVE)
                .build();
        when(categoryRepository.findAllByOrderByNameAsc()).thenReturn(List.of(parent, child));
        when(overrideRepository.countGroupedByCategoryAndVisible()).thenReturn(List.of());
        MasterItemRepository.CategoryCountRow childCount = mock(MasterItemRepository.CategoryCountRow.class);
        when(childCount.getCategoryId()).thenReturn(basmati);
        when(childCount.getCnt()).thenReturn(12L);
        when(masterItemRepository.countGroupedByCategory()).thenReturn(List.of(childCount));

        List<CategoryResponse> result = service.listForAdmin();

        assertThat(result).extracting(CategoryResponse::getName, CategoryResponse::getItemCount, CategoryResponse::getParentName)
                .containsExactly(Tuple.tuple("Atta", 12L, null), Tuple.tuple("Basmati", 12L, "Atta"));
    }

    @Test
    void listVisibleInTown_hidesPausedParentAndItsLiveChildren() {
        UUID townId = UUID.randomUUID();
        UUID paanId = UUID.randomUUID();
        UUID hookahId = UUID.randomUUID();
        Category paan = Category.builder().id(paanId).name("Paan Corner").status(CatalogItemStatus.INACTIVE).build();
        Category hookah = Category.builder()
                .id(hookahId)
                .name("Hookah Needs")
                .parent(paan)
                .status(CatalogItemStatus.ACTIVE)
                .build();
        when(overrideRepository.findByTownId(townId)).thenReturn(List.of());
        when(categoryRepository.findAllByOrderByNameAsc()).thenReturn(List.of(hookah, paan));

        List<CategoryResponse> result = service.listVisibleInTown(townId);

        assertThat(result).isEmpty();
    }

    @Test
    void isVisibleInTown_hidesChildWhenParentPaused() {
        UUID townId = UUID.randomUUID();
        Category paan = Category.builder()
                .id(UUID.randomUUID())
                .name("Paan Corner")
                .status(CatalogItemStatus.INACTIVE)
                .build();
        Category hookah = Category.builder()
                .id(UUID.randomUUID())
                .name("Hookah Needs")
                .parent(paan)
                .status(CatalogItemStatus.ACTIVE)
                .build();
        when(overrideRepository.findByCategoryIdAndTownId(hookah.getId(), townId)).thenReturn(Optional.empty());
        when(overrideRepository.findByCategoryIdAndTownId(paan.getId(), townId)).thenReturn(Optional.empty());

        assertThat(service.isVisibleInTown(hookah, townId)).isFalse();
        assertThat(service.isVisibleInTown(paan, townId)).isFalse();
    }

    @Test
    void setAllPaused_hidesEverywhereAndClearsAllOverrides() {
        UUID actor = UUID.randomUUID();
        when(categoryRepository.updateAllStatuses(CatalogItemStatus.INACTIVE, actor)).thenReturn(45);

        BulkCategoryVisibilityResponse result = service.setAllPaused(true, actor);

        assertThat(result.isPaused()).isTrue();
        assertThat(result.getUpdatedCount()).isEqualTo(45);
        verify(overrideRepository).deleteAllOverrides();
    }

    @Test
    void setPaused_hidesEverywhereAndClearsOverrides() {
        UUID id = UUID.randomUUID();
        Category category = Category.builder().id(id).name("Chocolates").status(CatalogItemStatus.ACTIVE).build();
        when(categoryRepository.findById(id)).thenReturn(Optional.of(category));
        when(categoryRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));

        CategoryResponse result = service.setPaused(id, true, UUID.randomUUID());

        assertThat(result.getStatus()).isEqualTo("INACTIVE");
        verify(overrideRepository).deleteByCategoryId(id);
    }

    @Test
    void hideInTowns_storesOnlyExceptions() {
        UUID id = UUID.randomUUID();
        UUID townA = UUID.randomUUID();
        UUID townB = UUID.randomUUID();
        Category category = Category.builder().id(id).name("Chocolates").status(CatalogItemStatus.ACTIVE).build();
        when(categoryRepository.findById(id)).thenReturn(Optional.of(category));
        when(categoryRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));
        when(overrideRepository.findByCategoryIdAndTownIdIn(eq(id), any())).thenReturn(List.of());
        when(overrideRepository.findByCategoryId(id)).thenReturn(List.of());

        SetCategoryTownVisibilityRequest request = new SetCategoryTownVisibilityRequest();
        request.setVisible(false);
        request.setTownIds(List.of(townA, townB, townA));
        service.applyTownVisibility(id, request, UUID.randomUUID());

        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<CategoryTownOverride>> captor = ArgumentCaptor.forClass(List.class);
        verify(overrideRepository).saveAll(captor.capture());
        assertThat(captor.getValue()).hasSize(2);
        assertThat(captor.getValue()).allMatch(row -> !row.isVisible());
    }

    @Test
    void showInTownsWhileLive_removesHideOverrides() {
        UUID id = UUID.randomUUID();
        UUID townA = UUID.randomUUID();
        Category category = Category.builder().id(id).name("Chocolates").status(CatalogItemStatus.ACTIVE).build();
        when(categoryRepository.findById(id)).thenReturn(Optional.of(category));
        when(categoryRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));
        when(overrideRepository.findByCategoryId(id)).thenReturn(List.of());

        SetCategoryTownVisibilityRequest request = new SetCategoryTownVisibilityRequest();
        request.setVisible(true);
        request.setTownIds(List.of(townA));
        service.applyTownVisibility(id, request, UUID.randomUUID());

        verify(overrideRepository).deleteByCategoryIdAndTownIdIn(eq(id), eq(List.of(townA)));
    }
}
