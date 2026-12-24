package com.hyperlocalmart.catalog.service;

import com.hyperlocalmart.catalog.client.VendorShopClient;
import com.hyperlocalmart.catalog.dto.request.CreateCategoryRequest;
import com.hyperlocalmart.catalog.dto.request.CreateVendorListingRequest;
import com.hyperlocalmart.catalog.dto.response.MasterItemVendorUsageResponse;
import com.hyperlocalmart.catalog.dto.response.VendorListingResponse;
import com.hyperlocalmart.catalog.entity.CatalogItemStatus;
import com.hyperlocalmart.catalog.entity.MasterItem;
import com.hyperlocalmart.catalog.entity.Unit;
import com.hyperlocalmart.catalog.entity.VendorListing;
import com.hyperlocalmart.catalog.repository.CategoryRepository;
import com.hyperlocalmart.catalog.repository.MasterItemRepository;
import com.hyperlocalmart.catalog.repository.UnitRepository;
import com.hyperlocalmart.catalog.repository.VendorListingRepository;
import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class VendorListingServiceTest {

    @Mock private VendorListingRepository vendorListingRepository;
    @Mock private MasterItemRepository masterItemRepository;
    @Mock private com.hyperlocalmart.catalog.repository.MasterItemImageRepository masterItemImageRepository;
    @Mock private com.hyperlocalmart.catalog.repository.VendorListingImageRepository vendorListingImageRepository;
    @Mock private com.hyperlocalmart.catalog.repository.FoodMenuItemRepository foodMenuItemRepository;
    @Mock private com.hyperlocalmart.catalog.repository.RecipeIngredientRepository recipeIngredientRepository;
    @Mock private CategoryRepository categoryRepository;
    @Mock private UnitRepository unitRepository;
    @Mock private VendorShopClient vendorShopClient;
    @Mock private com.hyperlocalmart.catalog.client.AdminAuditClient adminAuditClient;
    @Mock private CatalogBrowseCache catalogBrowseCache;
    @Mock private ProductCodeService productCodeService;

    @InjectMocks
    private VendorListingService vendorListingService;

    @Test
    void createListing_savesActiveListing() {
        UUID vendorId = UUID.fromString("b1111111-1111-4111-8111-111111111111");
        UUID masterItemId = UUID.fromString("f3333333-3333-4333-8333-333333333333");
        UUID actorId = UUID.randomUUID();

        CreateVendorListingRequest request = new CreateVendorListingRequest();
        request.setMasterItemId(masterItemId);
        request.setPrice(new BigDecimal("45.00"));
        request.setActive(true);

        when(vendorShopClient.getShopContextForVendor(vendorId)).thenReturn(
                new VendorShopClient.VendorShopContext(
                        vendorId,
                        UUID.fromString("a1111111-1111-4111-8111-111111111111"),
                        UUID.fromString("c1111111-1111-4111-8111-111111111111"),
                        "Ravi Kirana",
                        "UNISEX"));
        when(masterItemRepository.findByIdAndStatus(masterItemId, CatalogItemStatus.ACTIVE))
                .thenReturn(Optional.of(MasterItem.builder()
                        .id(masterItemId)
                        .name("Rice")
                        .hsnCode("1006")
                        .gstPercent(new BigDecimal("5"))
                        .unit(Unit.builder().code("KG").label("Kilogram").build())
                        .status(CatalogItemStatus.ACTIVE)
                        .build()));
        when(vendorListingRepository.findByVendorIdAndMasterItemId(vendorId, masterItemId))
                .thenReturn(Optional.empty());
        when(vendorListingRepository.save(any())).thenAnswer(invocation -> {
            com.hyperlocalmart.catalog.entity.VendorListing listing = invocation.getArgument(0);
            listing.setId(UUID.randomUUID());
            return listing;
        });
        when(vendorListingImageRepository.findByListingIdInOrderByListingIdAscSortOrderAsc(any()))
                .thenReturn(java.util.List.of());
        when(masterItemImageRepository.findByMasterItemIdInOrderByMasterItemIdAscSortOrderAsc(any()))
                .thenReturn(java.util.List.of());

        VendorListingResponse response = vendorListingService.createListing(vendorId, actorId, request);

        assertThat(response.getPrice()).isEqualByComparingTo("45.00");
        assertThat(response.isActive()).isTrue();
        assertThat(response.getName()).isEqualTo("Rice");
    }

    @Test
    void createCategory_rejectsDuplicateName() {
        CreateCategoryRequest request = new CreateCategoryRequest();
        request.setName("  Dairy  ");
        when(categoryRepository.existsByNameIgnoreCase("Dairy")).thenReturn(true);

        assertThatThrownBy(() -> vendorListingService.createCategory(request, UUID.randomUUID()))
                .isInstanceOf(BusinessException.class)
                .extracting(ex -> ((BusinessException) ex).getErrorCode())
                .isEqualTo(ErrorCode.CONFLICT);

        verify(categoryRepository, never()).save(any());
    }

    @Test
    void deleteMasterItem_blockedWhenListingsExist() {
        UUID id = UUID.randomUUID();
        when(masterItemRepository.findById(id)).thenReturn(Optional.of(
                MasterItem.builder().id(id).productCode("P-100006679").name("Apple").status(CatalogItemStatus.ACTIVE).build()));
        when(vendorListingRepository.findByMasterItem_IdOrderByCreatedAtDesc(id)).thenReturn(List.of(
                VendorListing.builder().id(UUID.randomUUID()).build(),
                VendorListing.builder().id(UUID.randomUUID()).build(),
                VendorListing.builder().id(UUID.randomUUID()).build()));

        assertThatThrownBy(() -> vendorListingService.deleteMasterItem(id, UUID.randomUUID()))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("P-100006679")
                .hasMessageContaining("3 vendor listings")
                .hasMessageContaining("Each vendor must delete their own listing first");

        verify(masterItemRepository, never()).delete(any());
    }

    @Test
    void deleteMasterItem_removesWhenUnused() {
        UUID id = UUID.randomUUID();
        MasterItem item = MasterItem.builder().id(id).productCode("P-100000001").name("Apple").status(CatalogItemStatus.ACTIVE).build();
        when(masterItemRepository.findById(id)).thenReturn(Optional.of(item));
        when(vendorListingRepository.findByMasterItem_IdOrderByCreatedAtDesc(id)).thenReturn(List.of());

        vendorListingService.deleteMasterItem(id, UUID.randomUUID());

        verify(foodMenuItemRepository).clearMasterItemId(id);
        verify(recipeIngredientRepository).deleteByMasterItemId(id);
        verify(masterItemImageRepository).deleteByMasterItemId(id);
        verify(masterItemImageRepository).flush();
        verify(masterItemRepository).delete(item);
    }

    @Test
    void deleteMasterItem_doesNotRemoveVendorListings() {
        UUID id = UUID.randomUUID();
        UUID listingId = UUID.randomUUID();
        MasterItem item = MasterItem.builder().id(id).productCode("P-100006679").name("Allter Baby Diaper").status(CatalogItemStatus.ACTIVE).build();
        VendorListing listing = VendorListing.builder().id(listingId).build();
        when(masterItemRepository.findById(id)).thenReturn(Optional.of(item));
        when(vendorListingRepository.findByMasterItem_IdOrderByCreatedAtDesc(id)).thenReturn(List.of(listing));

        assertThatThrownBy(() -> vendorListingService.deleteMasterItem(id, UUID.randomUUID(), true))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("P-100006679")
                .hasMessageContaining("The vendor must delete that listing first");

        verify(vendorListingRepository, never()).deleteAll(any());
        verify(masterItemRepository, never()).delete(any());
    }

    @Test
    void deleteMyListing_removesOnlyThatVendorsListing() {
        UUID vendorId = UUID.randomUUID();
        UUID listingId = UUID.randomUUID();
        UUID masterItemId = UUID.randomUUID();
        MasterItem item = MasterItem.builder().id(masterItemId).productCode("P-100006679").name("Allter Baby Diaper").status(CatalogItemStatus.ACTIVE).build();
        VendorListing listing = VendorListing.builder().id(listingId).vendorId(vendorId).masterItem(item).build();
        when(vendorListingRepository.findByIdAndVendorId(listingId, vendorId)).thenReturn(Optional.of(listing));

        vendorListingService.deleteMyListing(vendorId, listingId, UUID.randomUUID());

        verify(foodMenuItemRepository).clearVendorListingIds(List.of(listingId));
        verify(vendorListingImageRepository).deleteByListingId(listingId);
        verify(vendorListingRepository).delete(listing);
        verify(masterItemRepository, never()).delete(any());
    }

    @Test
    void listMasterItemVendorUsages_returnsShopNames() {
        UUID masterItemId = UUID.randomUUID();
        UUID shopId = UUID.randomUUID();
        UUID vendorId = UUID.randomUUID();
        UUID listingId = UUID.randomUUID();
        UUID townId = UUID.randomUUID();

        when(masterItemRepository.existsById(masterItemId)).thenReturn(true);
        when(vendorListingRepository.findByMasterItem_IdOrderByCreatedAtDesc(masterItemId)).thenReturn(List.of(
                VendorListing.builder()
                        .id(listingId)
                        .vendorId(vendorId)
                        .shopId(shopId)
                        .townId(townId)
                        .active(true)
                        .build()));
        when(vendorShopClient.getShopsByIds(List.of(shopId))).thenReturn(Map.of(
                shopId, new VendorShopClient.ShopInfo(shopId, vendorId, "Ravi Kirana", "UNISEX")));

        List<MasterItemVendorUsageResponse> usages =
                vendorListingService.listMasterItemVendorUsages(masterItemId);

        assertThat(usages).hasSize(1);
        assertThat(usages.get(0).getShopName()).isEqualTo("Ravi Kirana");
        assertThat(usages.get(0).getVendorId()).isEqualTo(vendorId);
        assertThat(usages.get(0).isActive()).isTrue();
    }
}
