package com.hyperlocalmart.catalog.repository;

import com.hyperlocalmart.catalog.entity.CatalogItemStatus;
import com.hyperlocalmart.catalog.entity.MasterItem;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface MasterItemRepository extends JpaRepository<MasterItem, UUID> {

    @Query("""
            SELECT m FROM MasterItem m
            WHERE m.status = :status
              AND (:#{#categoryId == null} = true
                   OR m.category.id = :categoryId
                   OR m.category.parent.id = :categoryId)
              AND (:#{#unitId == null} = true OR m.unit.id = :unitId)
              AND (:gstPercent IS NULL OR m.gstPercent = :gstPercent)
              AND (:#{#q == null || #q.isBlank()} = true OR LOWER(m.name) LIKE LOWER(CONCAT('%', :q, '%'))
                   OR LOWER(COALESCE(m.searchNames, '')) LIKE LOWER(CONCAT('%', :q, '%'))
                   OR COALESCE(m.barcode, '') LIKE CONCAT('%', :q, '%')
                   OR LOWER(COALESCE(m.productCode, '')) LIKE LOWER(CONCAT('%', :q, '%'))
                   OR LOWER(CAST(m.id AS string)) LIKE LOWER(CONCAT('%', :q, '%')))
              AND (
                :hasImages IS NULL
                OR (
                  :hasImages = TRUE AND EXISTS (
                    SELECT 1 FROM MasterItemImage img WHERE img.masterItemId = m.id
                  )
                )
                OR (
                  :hasImages = FALSE AND NOT EXISTS (
                    SELECT 1 FROM MasterItemImage img WHERE img.masterItemId = m.id
                  )
                )
              )
            """)
    Page<MasterItem> searchActive(
            @Param("status") CatalogItemStatus status,
            @Param("categoryId") UUID categoryId,
            @Param("unitId") UUID unitId,
            @Param("gstPercent") BigDecimal gstPercent,
            @Param("q") String q,
            @Param("hasImages") Boolean hasImages,
            Pageable pageable);

    Optional<MasterItem> findByBarcode(String barcode);

    Optional<MasterItem> findByIdAndStatus(UUID id, CatalogItemStatus status);

    long countByCategory_Id(UUID categoryId);

    interface CategoryCountRow {
        UUID getCategoryId();

        long getCnt();
    }

    @Query("""
            SELECT m.category.id AS categoryId, COUNT(m) AS cnt
            FROM MasterItem m
            GROUP BY m.category.id
            """)
    List<CategoryCountRow> countGroupedByCategory();
}
