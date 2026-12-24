package com.hyperlocalmart.catalog.repository;

import com.hyperlocalmart.catalog.entity.FoodMenuItem;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface FoodMenuItemRepository extends JpaRepository<FoodMenuItem, UUID> {

    List<FoodMenuItem> findByCategoryIdOrderBySortOrderAscNameAsc(UUID categoryId);

    List<FoodMenuItem> findByVendorIdOrderBySortOrderAsc(UUID vendorId);

    Optional<FoodMenuItem> findByIdAndVendorId(UUID id, UUID vendorId);

    long countByVendorIdAndActiveTrue(UUID vendorId);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("UPDATE FoodMenuItem f SET f.vendorListingId = null WHERE f.vendorListingId IN :listingIds")
    void clearVendorListingIds(@Param("listingIds") Collection<UUID> listingIds);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("UPDATE FoodMenuItem f SET f.masterItemId = null WHERE f.masterItemId = :masterItemId")
    void clearMasterItemId(@Param("masterItemId") UUID masterItemId);
}