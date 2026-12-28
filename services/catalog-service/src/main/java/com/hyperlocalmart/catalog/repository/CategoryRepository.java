package com.hyperlocalmart.catalog.repository;

import com.hyperlocalmart.catalog.entity.CatalogItemStatus;
import com.hyperlocalmart.catalog.entity.Category;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.UUID;

public interface CategoryRepository extends JpaRepository<Category, UUID> {

    @Query("SELECT c FROM Category c LEFT JOIN FETCH c.parent WHERE c.status = :status ORDER BY c.name ASC")
    List<Category> findByStatusOrderByNameAsc(@Param("status") CatalogItemStatus status);

    @Query("""
            SELECT c FROM Category c
            LEFT JOIN FETCH c.parent p
            LEFT JOIN FETCH p.categoryLine
            LEFT JOIN FETCH c.categoryLine
            ORDER BY c.name ASC
            """)
    List<Category> findAllByOrderByNameAsc();

    boolean existsByNameIgnoreCase(String name);

    boolean existsByNameIgnoreCaseAndIdNot(String name, UUID id);

    boolean existsByParent_Id(UUID parentId);

    List<Category> findByParent_Id(UUID parentId);

    long countByCategoryLine_Id(UUID categoryLineId);

    long countByCategoryLine_IdAndParentIsNull(UUID categoryLineId);

    @Modifying(clearAutomatically = true)
    @Query("UPDATE Category c SET c.status = :status, c.updatedBy = :updatedBy")
    int updateAllStatuses(@Param("status") CatalogItemStatus status, @Param("updatedBy") UUID updatedBy);
}
