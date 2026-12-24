package com.hyperlocalmart.user.repository;

import com.hyperlocalmart.user.entity.ServiceTechnicianProfile;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface ServiceTechnicianProfileRepository extends JpaRepository<ServiceTechnicianProfile, UUID> {

    Optional<ServiceTechnicianProfile> findByUserId(UUID userId);

    boolean existsByUserId(UUID userId);

    boolean existsByAadhaarNumber(String aadhaarNumber);

    List<ServiceTechnicianProfile> findByTownIdOrderByDisplayNameAsc(UUID townId);

    @Query("""
            select p from ServiceTechnicianProfile p
            where p.townId = :townId
              and p.approvalStatus = com.hyperlocalmart.user.entity.ServiceTechnicianApprovalStatus.APPROVED
              and p.onlineStatus = true
            order by p.displayName
            """)
    List<ServiceTechnicianProfile> findAvailableInTown(@Param("townId") UUID townId);
}