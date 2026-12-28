package com.hyperlocalmart.catalog.repository;

import com.hyperlocalmart.catalog.entity.CategoryLine;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface CategoryLineRepository extends JpaRepository<CategoryLine, UUID> {

    List<CategoryLine> findAllByOrderBySortOrderAscNameAsc();

    boolean existsByNameIgnoreCase(String name);

    boolean existsByNameIgnoreCaseAndIdNot(String name, UUID id);

    Optional<CategoryLine> findByNameIgnoreCase(String name);
}