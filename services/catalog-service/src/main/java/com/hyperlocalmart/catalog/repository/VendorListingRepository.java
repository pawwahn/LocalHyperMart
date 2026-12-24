package com.hyperlocalmart.catalog.repository;

import com.hyperlocalmart.catalog.entity.VendorListing;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface VendorListingRepository extends JpaRepository<VendorListing, UUID> {

    Page<VendorListing> findByVendorIdOrderByCreatedAtDesc(UUID vendorId, Pageable pageable);

    List<VendorListing> findByVendorIdOrderByCreatedAtDesc(UUID vendorId);

    Optional<VendorListing> findByIdAndVendorId(UUID id, UUID vendorId);

    boolean existsByVendorIdAndMasterItemId(UUID vendorId, UUID masterItemId);

    Optional<VendorListing> findByVendorIdAndMasterItemId(UUID vendorId, UUID masterItemId);

    @Query("""
            select vl from VendorListing vl
            join fetch vl.masterItem mi
            join fetch mi.unit u
            join fetch mi.category cat
            where vl.townId = :townId
              and mi.id = :masterItemId
              and vl.id <> :excludeListingId
              and vl.active = true
              and mi.status = com.hyperlocalmart.catalog.entity.CatalogItemStatus.ACTIVE
            """)
    List<VendorListing> findActiveSiblings(
            @Param("townId") UUID townId,
            @Param("masterItemId") UUID masterItemId,
            @Param("excludeListingId") UUID excludeListingId);

    long countByMasterItem_Id(UUID masterItemId);

    List<VendorListing> findByMasterItem_IdOrderByCreatedAtDesc(UUID masterItemId);

    @Query(
            value = """
                    SELECT vl FROM VendorListing vl
                    JOIN FETCH vl.masterItem mi
                    JOIN FETCH mi.category cat
                    LEFT JOIN FETCH cat.parent
                    JOIN FETCH mi.unit u
                    WHERE vl.townId = :townId
                      AND vl.active = true
                      AND (vl.listingKind IS NULL OR vl.listingKind = com.hyperlocalmart.catalog.entity.ListingKind.GROCERY)
                      AND mi.status = com.hyperlocalmart.catalog.entity.CatalogItemStatus.ACTIVE
                      AND (
                            (
                              cat.status = com.hyperlocalmart.catalog.entity.CatalogItemStatus.ACTIVE
                              AND NOT EXISTS (
                                SELECT 1 FROM CategoryTownOverride o
                                WHERE o.categoryId = cat.id AND o.townId = :townId AND o.visible = false
                              )
                            )
                            OR (
                              cat.status = com.hyperlocalmart.catalog.entity.CatalogItemStatus.INACTIVE
                              AND EXISTS (
                                SELECT 1 FROM CategoryTownOverride o
                                WHERE o.categoryId = cat.id AND o.townId = :townId AND o.visible = true
                              )
                            )
                          )
                      AND (
                            cat.parent IS NULL
                            OR (
                              (
                                cat.parent.status = com.hyperlocalmart.catalog.entity.CatalogItemStatus.ACTIVE
                                AND NOT EXISTS (
                                  SELECT 1 FROM CategoryTownOverride po
                                  WHERE po.categoryId = cat.parent.id AND po.townId = :townId AND po.visible = false
                                )
                              )
                              OR (
                                cat.parent.status = com.hyperlocalmart.catalog.entity.CatalogItemStatus.INACTIVE
                                AND EXISTS (
                                  SELECT 1 FROM CategoryTownOverride po
                                  WHERE po.categoryId = cat.parent.id AND po.townId = :townId AND po.visible = true
                                )
                              )
                            )
                          )
                      AND (:categoryId IS NULL OR cat.id = :categoryId OR cat.parent.id = :categoryId)
                    """,
            countQuery = """
                    SELECT count(vl) FROM VendorListing vl
                    JOIN vl.masterItem mi
                    JOIN mi.category cat
                    WHERE vl.townId = :townId
                      AND vl.active = true
                      AND (vl.listingKind IS NULL OR vl.listingKind = com.hyperlocalmart.catalog.entity.ListingKind.GROCERY)
                      AND mi.status = com.hyperlocalmart.catalog.entity.CatalogItemStatus.ACTIVE
                      AND (
                            (
                              cat.status = com.hyperlocalmart.catalog.entity.CatalogItemStatus.ACTIVE
                              AND NOT EXISTS (
                                SELECT 1 FROM CategoryTownOverride o
                                WHERE o.categoryId = cat.id AND o.townId = :townId AND o.visible = false
                              )
                            )
                            OR (
                              cat.status = com.hyperlocalmart.catalog.entity.CatalogItemStatus.INACTIVE
                              AND EXISTS (
                                SELECT 1 FROM CategoryTownOverride o
                                WHERE o.categoryId = cat.id AND o.townId = :townId AND o.visible = true
                              )
                            )
                          )
                      AND (
                            cat.parent IS NULL
                            OR (
                              (
                                cat.parent.status = com.hyperlocalmart.catalog.entity.CatalogItemStatus.ACTIVE
                                AND NOT EXISTS (
                                  SELECT 1 FROM CategoryTownOverride po
                                  WHERE po.categoryId = cat.parent.id AND po.townId = :townId AND po.visible = false
                                )
                              )
                              OR (
                                cat.parent.status = com.hyperlocalmart.catalog.entity.CatalogItemStatus.INACTIVE
                                AND EXISTS (
                                  SELECT 1 FROM CategoryTownOverride po
                                  WHERE po.categoryId = cat.parent.id AND po.townId = :townId AND po.visible = true
                                )
                              )
                            )
                          )
                      AND (:categoryId IS NULL OR cat.id = :categoryId OR cat.parent.id = :categoryId)
                    """)
    Page<VendorListing> browseActive(
            @Param("townId") UUID townId,
            @Param("categoryId") UUID categoryId,
            Pageable pageable);

    @Query(
            value = """
                    SELECT vl FROM VendorListing vl
                    JOIN FETCH vl.masterItem mi
                    JOIN FETCH mi.category cat
                    LEFT JOIN FETCH cat.parent
                    JOIN FETCH mi.unit u
                    WHERE vl.townId = :townId
                      AND vl.active = true
                      AND (vl.listingKind IS NULL OR vl.listingKind = com.hyperlocalmart.catalog.entity.ListingKind.GROCERY)
                      AND mi.status = com.hyperlocalmart.catalog.entity.CatalogItemStatus.ACTIVE
                      AND (
                            (
                              cat.status = com.hyperlocalmart.catalog.entity.CatalogItemStatus.ACTIVE
                              AND NOT EXISTS (
                                SELECT 1 FROM CategoryTownOverride o
                                WHERE o.categoryId = cat.id AND o.townId = :townId AND o.visible = false
                              )
                            )
                            OR (
                              cat.status = com.hyperlocalmart.catalog.entity.CatalogItemStatus.INACTIVE
                              AND EXISTS (
                                SELECT 1 FROM CategoryTownOverride o
                                WHERE o.categoryId = cat.id AND o.townId = :townId AND o.visible = true
                              )
                            )
                          )
                      AND (
                            cat.parent IS NULL
                            OR (
                              (
                                cat.parent.status = com.hyperlocalmart.catalog.entity.CatalogItemStatus.ACTIVE
                                AND NOT EXISTS (
                                  SELECT 1 FROM CategoryTownOverride po
                                  WHERE po.categoryId = cat.parent.id AND po.townId = :townId AND po.visible = false
                                )
                              )
                              OR (
                                cat.parent.status = com.hyperlocalmart.catalog.entity.CatalogItemStatus.INACTIVE
                                AND EXISTS (
                                  SELECT 1 FROM CategoryTownOverride po
                                  WHERE po.categoryId = cat.parent.id AND po.townId = :townId AND po.visible = true
                                )
                              )
                            )
                          )
                      AND (:categoryId IS NULL OR cat.id = :categoryId OR cat.parent.id = :categoryId)
                      AND (
                            LOWER(mi.name) LIKE LOWER(CONCAT('%', :q, '%'))
                            OR LOWER(COALESCE(mi.searchNames, '')) LIKE LOWER(CONCAT('%', :q, '%'))
                            OR LOWER(COALESCE(vl.searchNames, '')) LIKE LOWER(CONCAT('%', :q, '%'))
                          )
                    """,
            countQuery = """
                    SELECT count(vl) FROM VendorListing vl
                    JOIN vl.masterItem mi
                    JOIN mi.category cat
                    WHERE vl.townId = :townId
                      AND vl.active = true
                      AND (vl.listingKind IS NULL OR vl.listingKind = com.hyperlocalmart.catalog.entity.ListingKind.GROCERY)
                      AND mi.status = com.hyperlocalmart.catalog.entity.CatalogItemStatus.ACTIVE
                      AND (
                            (
                              cat.status = com.hyperlocalmart.catalog.entity.CatalogItemStatus.ACTIVE
                              AND NOT EXISTS (
                                SELECT 1 FROM CategoryTownOverride o
                                WHERE o.categoryId = cat.id AND o.townId = :townId AND o.visible = false
                              )
                            )
                            OR (
                              cat.status = com.hyperlocalmart.catalog.entity.CatalogItemStatus.INACTIVE
                              AND EXISTS (
                                SELECT 1 FROM CategoryTownOverride o
                                WHERE o.categoryId = cat.id AND o.townId = :townId AND o.visible = true
                              )
                            )
                          )
                      AND (
                            cat.parent IS NULL
                            OR (
                              (
                                cat.parent.status = com.hyperlocalmart.catalog.entity.CatalogItemStatus.ACTIVE
                                AND NOT EXISTS (
                                  SELECT 1 FROM CategoryTownOverride po
                                  WHERE po.categoryId = cat.parent.id AND po.townId = :townId AND po.visible = false
                                )
                              )
                              OR (
                                cat.parent.status = com.hyperlocalmart.catalog.entity.CatalogItemStatus.INACTIVE
                                AND EXISTS (
                                  SELECT 1 FROM CategoryTownOverride po
                                  WHERE po.categoryId = cat.parent.id AND po.townId = :townId AND po.visible = true
                                )
                              )
                            )
                          )
                      AND (:categoryId IS NULL OR cat.id = :categoryId OR cat.parent.id = :categoryId)
                      AND (
                            LOWER(mi.name) LIKE LOWER(CONCAT('%', :q, '%'))
                            OR LOWER(COALESCE(mi.searchNames, '')) LIKE LOWER(CONCAT('%', :q, '%'))
                            OR LOWER(COALESCE(vl.searchNames, '')) LIKE LOWER(CONCAT('%', :q, '%'))
                          )
                    """)
    Page<VendorListing> searchActive(
            @Param("townId") UUID townId,
            @Param("categoryId") UUID categoryId,
            @Param("q") String q,
            Pageable pageable);

    @Query("""
            SELECT vl FROM VendorListing vl
            JOIN vl.masterItem mi
            WHERE vl.townId = :townId
              AND vl.active = true
              AND mi.status = com.hyperlocalmart.catalog.entity.CatalogItemStatus.ACTIVE
            ORDER BY mi.name ASC
            """)
    Page<VendorListing> findActiveByTown(@Param("townId") UUID townId, Pageable pageable);

    @Query("""
            SELECT vl FROM VendorListing vl
            JOIN vl.masterItem mi
            WHERE vl.townId = :townId
              AND vl.active = true
              AND mi.status = com.hyperlocalmart.catalog.entity.CatalogItemStatus.ACTIVE
              AND (
                    LOWER(mi.name) LIKE LOWER(CONCAT('%', :q, '%'))
                    OR LOWER(COALESCE(mi.searchNames, '')) LIKE LOWER(CONCAT('%', :q, '%'))
                    OR LOWER(COALESCE(vl.searchNames, '')) LIKE LOWER(CONCAT('%', :q, '%'))
                  )
            ORDER BY mi.name ASC
            """)
    Page<VendorListing> searchActiveByTown(@Param("townId") UUID townId, @Param("q") String q, Pageable pageable);

    @Query("""
            SELECT vl FROM VendorListing vl
            JOIN vl.masterItem mi
            WHERE (:townId IS NULL OR vl.townId = :townId)
              AND (:vendorId IS NULL OR vl.vendorId = :vendorId)
              AND (:active IS NULL OR vl.active = :active)
            ORDER BY mi.name ASC
            """)
    Page<VendorListing> findForAdmin(
            @Param("townId") UUID townId,
            @Param("vendorId") UUID vendorId,
            @Param("active") Boolean active,
            Pageable pageable);

    @Query(
            value = """
                    SELECT vl FROM VendorListing vl
                    JOIN FETCH vl.masterItem mi
                    JOIN FETCH mi.category cat
                    JOIN FETCH mi.unit u
                    WHERE vl.townId = :townId
                      AND vl.active = true
                      AND (vl.listingKind IS NULL OR vl.listingKind = com.hyperlocalmart.catalog.entity.ListingKind.GROCERY)
                      AND mi.status = com.hyperlocalmart.catalog.entity.CatalogItemStatus.ACTIVE
                      AND (
                            (
                              cat.status = com.hyperlocalmart.catalog.entity.CatalogItemStatus.ACTIVE
                              AND NOT EXISTS (
                                SELECT 1 FROM CategoryTownOverride o
                                WHERE o.categoryId = cat.id AND o.townId = :townId AND o.visible = false
                              )
                            )
                            OR (
                              cat.status = com.hyperlocalmart.catalog.entity.CatalogItemStatus.INACTIVE
                              AND EXISTS (
                                SELECT 1 FROM CategoryTownOverride o
                                WHERE o.categoryId = cat.id AND o.townId = :townId AND o.visible = true
                              )
                            )
                          )
                      AND (
                            cat.parent IS NULL
                            OR (
                              (
                                cat.parent.status = com.hyperlocalmart.catalog.entity.CatalogItemStatus.ACTIVE
                                AND NOT EXISTS (
                                  SELECT 1 FROM CategoryTownOverride po
                                  WHERE po.categoryId = cat.parent.id AND po.townId = :townId AND po.visible = false
                                )
                              )
                              OR (
                                cat.parent.status = com.hyperlocalmart.catalog.entity.CatalogItemStatus.INACTIVE
                                AND EXISTS (
                                  SELECT 1 FROM CategoryTownOverride po
                                  WHERE po.categoryId = cat.parent.id AND po.townId = :townId AND po.visible = true
                                )
                              )
                            )
                          )
                      AND (:excluded IS NULL OR vl.id NOT IN :excluded)
                      AND (
                            (vl.discountPrice IS NOT NULL AND vl.discountPrice < vl.price)
                            OR (
                              vl.specialDiscountPrice IS NOT NULL
                              AND (vl.specialDiscountValidFrom IS NULL OR vl.specialDiscountValidFrom <= :now)
                              AND (vl.specialDiscountValidTo IS NULL OR vl.specialDiscountValidTo >= :now)
                            )
                          )
                    """,
            countQuery = """
                    SELECT count(vl) FROM VendorListing vl
                    JOIN vl.masterItem mi
                    JOIN mi.category cat
                    WHERE vl.townId = :townId
                      AND vl.active = true
                      AND (vl.listingKind IS NULL OR vl.listingKind = com.hyperlocalmart.catalog.entity.ListingKind.GROCERY)
                      AND mi.status = com.hyperlocalmart.catalog.entity.CatalogItemStatus.ACTIVE
                      AND (
                            (
                              cat.status = com.hyperlocalmart.catalog.entity.CatalogItemStatus.ACTIVE
                              AND NOT EXISTS (
                                SELECT 1 FROM CategoryTownOverride o
                                WHERE o.categoryId = cat.id AND o.townId = :townId AND o.visible = false
                              )
                            )
                            OR (
                              cat.status = com.hyperlocalmart.catalog.entity.CatalogItemStatus.INACTIVE
                              AND EXISTS (
                                SELECT 1 FROM CategoryTownOverride o
                                WHERE o.categoryId = cat.id AND o.townId = :townId AND o.visible = true
                              )
                            )
                          )
                      AND (
                            cat.parent IS NULL
                            OR (
                              (
                                cat.parent.status = com.hyperlocalmart.catalog.entity.CatalogItemStatus.ACTIVE
                                AND NOT EXISTS (
                                  SELECT 1 FROM CategoryTownOverride po
                                  WHERE po.categoryId = cat.parent.id AND po.townId = :townId AND po.visible = false
                                )
                              )
                              OR (
                                cat.parent.status = com.hyperlocalmart.catalog.entity.CatalogItemStatus.INACTIVE
                                AND EXISTS (
                                  SELECT 1 FROM CategoryTownOverride po
                                  WHERE po.categoryId = cat.parent.id AND po.townId = :townId AND po.visible = true
                                )
                              )
                            )
                          )
                      AND (:excluded IS NULL OR vl.id NOT IN :excluded)
                      AND (
                            (vl.discountPrice IS NOT NULL AND vl.discountPrice < vl.price)
                            OR (
                              vl.specialDiscountPrice IS NOT NULL
                              AND (vl.specialDiscountValidFrom IS NULL OR vl.specialDiscountValidFrom <= :now)
                              AND (vl.specialDiscountValidTo IS NULL OR vl.specialDiscountValidTo >= :now)
                            )
                          )
                    """)
    Page<VendorListing> findDiscountedActiveInTown(
            @Param("townId") UUID townId,
            @Param("excluded") Collection<UUID> excluded,
            @Param("now") Instant now,
            Pageable pageable);

    @Query(
            value = """
                    SELECT vl FROM VendorListing vl
                    JOIN FETCH vl.masterItem mi
                    JOIN FETCH mi.category cat
                    JOIN FETCH mi.unit u
                    WHERE vl.townId = :townId
                      AND vl.active = true
                      AND (vl.listingKind IS NULL OR vl.listingKind = com.hyperlocalmart.catalog.entity.ListingKind.GROCERY)
                      AND mi.status = com.hyperlocalmart.catalog.entity.CatalogItemStatus.ACTIVE
                      AND (
                            (
                              cat.status = com.hyperlocalmart.catalog.entity.CatalogItemStatus.ACTIVE
                              AND NOT EXISTS (
                                SELECT 1 FROM CategoryTownOverride o
                                WHERE o.categoryId = cat.id AND o.townId = :townId AND o.visible = false
                              )
                            )
                            OR (
                              cat.status = com.hyperlocalmart.catalog.entity.CatalogItemStatus.INACTIVE
                              AND EXISTS (
                                SELECT 1 FROM CategoryTownOverride o
                                WHERE o.categoryId = cat.id AND o.townId = :townId AND o.visible = true
                              )
                            )
                          )
                      AND (
                            cat.parent IS NULL
                            OR (
                              (
                                cat.parent.status = com.hyperlocalmart.catalog.entity.CatalogItemStatus.ACTIVE
                                AND NOT EXISTS (
                                  SELECT 1 FROM CategoryTownOverride po
                                  WHERE po.categoryId = cat.parent.id AND po.townId = :townId AND po.visible = false
                                )
                              )
                              OR (
                                cat.parent.status = com.hyperlocalmart.catalog.entity.CatalogItemStatus.INACTIVE
                                AND EXISTS (
                                  SELECT 1 FROM CategoryTownOverride po
                                  WHERE po.categoryId = cat.parent.id AND po.townId = :townId AND po.visible = true
                                )
                              )
                            )
                          )
                      AND (:excluded IS NULL OR vl.id NOT IN :excluded)
                    ORDER BY COALESCE(vl.priceUpdatedAt, vl.updatedAt) DESC
                    """,
            countQuery = """
                    SELECT count(vl) FROM VendorListing vl
                    JOIN vl.masterItem mi
                    JOIN mi.category cat
                    WHERE vl.townId = :townId
                      AND vl.active = true
                      AND (vl.listingKind IS NULL OR vl.listingKind = com.hyperlocalmart.catalog.entity.ListingKind.GROCERY)
                      AND mi.status = com.hyperlocalmart.catalog.entity.CatalogItemStatus.ACTIVE
                      AND (
                            (
                              cat.status = com.hyperlocalmart.catalog.entity.CatalogItemStatus.ACTIVE
                              AND NOT EXISTS (
                                SELECT 1 FROM CategoryTownOverride o
                                WHERE o.categoryId = cat.id AND o.townId = :townId AND o.visible = false
                              )
                            )
                            OR (
                              cat.status = com.hyperlocalmart.catalog.entity.CatalogItemStatus.INACTIVE
                              AND EXISTS (
                                SELECT 1 FROM CategoryTownOverride o
                                WHERE o.categoryId = cat.id AND o.townId = :townId AND o.visible = true
                              )
                            )
                          )
                      AND (
                            cat.parent IS NULL
                            OR (
                              (
                                cat.parent.status = com.hyperlocalmart.catalog.entity.CatalogItemStatus.ACTIVE
                                AND NOT EXISTS (
                                  SELECT 1 FROM CategoryTownOverride po
                                  WHERE po.categoryId = cat.parent.id AND po.townId = :townId AND po.visible = false
                                )
                              )
                              OR (
                                cat.parent.status = com.hyperlocalmart.catalog.entity.CatalogItemStatus.INACTIVE
                                AND EXISTS (
                                  SELECT 1 FROM CategoryTownOverride po
                                  WHERE po.categoryId = cat.parent.id AND po.townId = :townId AND po.visible = true
                                )
                              )
                            )
                          )
                      AND (:excluded IS NULL OR vl.id NOT IN :excluded)
                    """)
    Page<VendorListing> findRecentlyUpdatedActiveInTown(
            @Param("townId") UUID townId,
            @Param("excluded") Collection<UUID> excluded,
            Pageable pageable);

    @Query(
            value = """
                    SELECT vl FROM VendorListing vl
                    JOIN FETCH vl.masterItem mi
                    JOIN FETCH mi.category cat
                    JOIN FETCH mi.unit u
                    WHERE vl.townId = :townId
                      AND vl.active = true
                      AND (vl.listingKind IS NULL OR vl.listingKind = com.hyperlocalmart.catalog.entity.ListingKind.GROCERY)
                      AND mi.status = com.hyperlocalmart.catalog.entity.CatalogItemStatus.ACTIVE
                      AND (
                            (
                              cat.status = com.hyperlocalmart.catalog.entity.CatalogItemStatus.ACTIVE
                              AND NOT EXISTS (
                                SELECT 1 FROM CategoryTownOverride o
                                WHERE o.categoryId = cat.id AND o.townId = :townId AND o.visible = false
                              )
                            )
                            OR (
                              cat.status = com.hyperlocalmart.catalog.entity.CatalogItemStatus.INACTIVE
                              AND EXISTS (
                                SELECT 1 FROM CategoryTownOverride o
                                WHERE o.categoryId = cat.id AND o.townId = :townId AND o.visible = true
                              )
                            )
                          )
                      AND (
                            cat.parent IS NULL
                            OR (
                              (
                                cat.parent.status = com.hyperlocalmart.catalog.entity.CatalogItemStatus.ACTIVE
                                AND NOT EXISTS (
                                  SELECT 1 FROM CategoryTownOverride po
                                  WHERE po.categoryId = cat.parent.id AND po.townId = :townId AND po.visible = false
                                )
                              )
                              OR (
                                cat.parent.status = com.hyperlocalmart.catalog.entity.CatalogItemStatus.INACTIVE
                                AND EXISTS (
                                  SELECT 1 FROM CategoryTownOverride po
                                  WHERE po.categoryId = cat.parent.id AND po.townId = :townId AND po.visible = true
                                )
                              )
                            )
                          )
                      AND (:excluded IS NULL OR vl.id NOT IN :excluded)
                    ORDER BY vl.createdAt DESC
                    """,
            countQuery = """
                    SELECT count(vl) FROM VendorListing vl
                    JOIN vl.masterItem mi
                    JOIN mi.category cat
                    WHERE vl.townId = :townId
                      AND vl.active = true
                      AND (vl.listingKind IS NULL OR vl.listingKind = com.hyperlocalmart.catalog.entity.ListingKind.GROCERY)
                      AND mi.status = com.hyperlocalmart.catalog.entity.CatalogItemStatus.ACTIVE
                      AND (
                            (
                              cat.status = com.hyperlocalmart.catalog.entity.CatalogItemStatus.ACTIVE
                              AND NOT EXISTS (
                                SELECT 1 FROM CategoryTownOverride o
                                WHERE o.categoryId = cat.id AND o.townId = :townId AND o.visible = false
                              )
                            )
                            OR (
                              cat.status = com.hyperlocalmart.catalog.entity.CatalogItemStatus.INACTIVE
                              AND EXISTS (
                                SELECT 1 FROM CategoryTownOverride o
                                WHERE o.categoryId = cat.id AND o.townId = :townId AND o.visible = true
                              )
                            )
                          )
                      AND (
                            cat.parent IS NULL
                            OR (
                              (
                                cat.parent.status = com.hyperlocalmart.catalog.entity.CatalogItemStatus.ACTIVE
                                AND NOT EXISTS (
                                  SELECT 1 FROM CategoryTownOverride po
                                  WHERE po.categoryId = cat.parent.id AND po.townId = :townId AND po.visible = false
                                )
                              )
                              OR (
                                cat.parent.status = com.hyperlocalmart.catalog.entity.CatalogItemStatus.INACTIVE
                                AND EXISTS (
                                  SELECT 1 FROM CategoryTownOverride po
                                  WHERE po.categoryId = cat.parent.id AND po.townId = :townId AND po.visible = true
                                )
                              )
                            )
                          )
                      AND (:excluded IS NULL OR vl.id NOT IN :excluded)
                    """)
    Page<VendorListing> findRecentlyAddedActiveInTown(
            @Param("townId") UUID townId,
            @Param("excluded") Collection<UUID> excluded,
            Pageable pageable);

    @Query("""
            SELECT vl FROM VendorListing vl
            JOIN FETCH vl.masterItem mi
            JOIN FETCH mi.category cat
            JOIN FETCH mi.unit u
            WHERE vl.townId = :townId
              AND vl.active = true
              AND vl.id IN :ids
              AND mi.status = com.hyperlocalmart.catalog.entity.CatalogItemStatus.ACTIVE
              AND (
                    (
                      cat.status = com.hyperlocalmart.catalog.entity.CatalogItemStatus.ACTIVE
                      AND NOT EXISTS (
                        SELECT 1 FROM CategoryTownOverride o
                        WHERE o.categoryId = cat.id AND o.townId = :townId AND o.visible = false
                      )
                    )
                    OR (
                      cat.status = com.hyperlocalmart.catalog.entity.CatalogItemStatus.INACTIVE
                      AND EXISTS (
                        SELECT 1 FROM CategoryTownOverride o
                        WHERE o.categoryId = cat.id AND o.townId = :townId AND o.visible = true
                      )
                    )
                  )
              AND (
                    cat.parent IS NULL
                    OR (
                      (
                        cat.parent.status = com.hyperlocalmart.catalog.entity.CatalogItemStatus.ACTIVE
                        AND NOT EXISTS (
                          SELECT 1 FROM CategoryTownOverride po
                          WHERE po.categoryId = cat.parent.id AND po.townId = :townId AND po.visible = false
                        )
                      )
                      OR (
                        cat.parent.status = com.hyperlocalmart.catalog.entity.CatalogItemStatus.INACTIVE
                        AND EXISTS (
                          SELECT 1 FROM CategoryTownOverride po
                          WHERE po.categoryId = cat.parent.id AND po.townId = :townId AND po.visible = true
                        )
                      )
                    )
                  )
            """)
    List<VendorListing> findActiveByTownAndIdIn(
            @Param("townId") UUID townId,
            @Param("ids") Collection<UUID> ids);

    @Query(
            value = """
                    SELECT vl FROM VendorListing vl
                    JOIN FETCH vl.masterItem mi
                    JOIN FETCH mi.category cat
                    JOIN FETCH mi.unit u
                    WHERE vl.townId = :townId
                      AND vl.active = true
                      AND (vl.listingKind IS NULL OR vl.listingKind = com.hyperlocalmart.catalog.entity.ListingKind.GROCERY)
                      AND mi.status = com.hyperlocalmart.catalog.entity.CatalogItemStatus.ACTIVE
                      AND mi.id IN :masterIds
                      AND (
                            (
                              cat.status = com.hyperlocalmart.catalog.entity.CatalogItemStatus.ACTIVE
                              AND NOT EXISTS (
                                SELECT 1 FROM CategoryTownOverride o
                                WHERE o.categoryId = cat.id AND o.townId = :townId AND o.visible = false
                              )
                            )
                            OR (
                              cat.status = com.hyperlocalmart.catalog.entity.CatalogItemStatus.INACTIVE
                              AND EXISTS (
                                SELECT 1 FROM CategoryTownOverride o
                                WHERE o.categoryId = cat.id AND o.townId = :townId AND o.visible = true
                              )
                            )
                          )
                      AND (
                            cat.parent IS NULL
                            OR (
                              (
                                cat.parent.status = com.hyperlocalmart.catalog.entity.CatalogItemStatus.ACTIVE
                                AND NOT EXISTS (
                                  SELECT 1 FROM CategoryTownOverride po
                                  WHERE po.categoryId = cat.parent.id AND po.townId = :townId AND po.visible = false
                                )
                              )
                              OR (
                                cat.parent.status = com.hyperlocalmart.catalog.entity.CatalogItemStatus.INACTIVE
                                AND EXISTS (
                                  SELECT 1 FROM CategoryTownOverride po
                                  WHERE po.categoryId = cat.parent.id AND po.townId = :townId AND po.visible = true
                                )
                              )
                            )
                          )
                    """)
    List<VendorListing> findActiveByTownAndMasterItemIdIn(
            @Param("townId") UUID townId, @Param("masterIds") Collection<UUID> masterIds);
}
