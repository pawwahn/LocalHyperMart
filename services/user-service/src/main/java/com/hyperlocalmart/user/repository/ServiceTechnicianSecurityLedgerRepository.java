package com.hyperlocalmart.user.repository;

import com.hyperlocalmart.user.entity.ServiceTechnicianSecurityLedgerEntry;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface ServiceTechnicianSecurityLedgerRepository extends JpaRepository<ServiceTechnicianSecurityLedgerEntry, UUID> {

    Optional<ServiceTechnicianSecurityLedgerEntry> findFirstByOrderIdAndEntryType(UUID orderId, String entryType);

    List<ServiceTechnicianSecurityLedgerEntry> findByUserIdOrderByCreatedAtDesc(UUID userId, Pageable pageable);
}