package com.hyperlocalmart.user.repository;

import com.hyperlocalmart.user.entity.HireDriverSecurityLedgerEntry;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface HireDriverSecurityLedgerRepository extends JpaRepository<HireDriverSecurityLedgerEntry, UUID> {

    Optional<HireDriverSecurityLedgerEntry> findFirstByOrderIdAndEntryType(UUID orderId, String entryType);

    List<HireDriverSecurityLedgerEntry> findByUserIdOrderByCreatedAtDesc(UUID userId, Pageable pageable);
}