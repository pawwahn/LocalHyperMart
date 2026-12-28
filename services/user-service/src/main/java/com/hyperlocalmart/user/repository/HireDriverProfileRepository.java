package com.hyperlocalmart.user.repository;

import com.hyperlocalmart.user.entity.HireDriverApprovalStatus;
import com.hyperlocalmart.user.entity.HireDriverProfile;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface HireDriverProfileRepository extends JpaRepository<HireDriverProfile, UUID> {

    Optional<HireDriverProfile> findByUserId(UUID userId);

    boolean existsByUserId(UUID userId);

    boolean existsByAadhaarNumber(String aadhaarNumber);

    Optional<HireDriverProfile> findByAadhaarNumber(String aadhaarNumber);

    List<HireDriverProfile> findByTownIdAndApprovalStatusOrderByDisplayNameAsc(
            UUID townId, HireDriverApprovalStatus approvalStatus);

    List<HireDriverProfile> findByApprovalStatusOrderByDisplayNameAsc(HireDriverApprovalStatus approvalStatus);

    @Query("""
            select p from HireDriverProfile p
            where p.townId = :townId
              and p.approvalStatus = com.hyperlocalmart.user.entity.HireDriverApprovalStatus.APPROVED
              and p.onlineStatus = true
              and p.subscriptionStatus = 'ACTIVE'
              and p.subscriptionValidUntil > :now
            """)
    List<HireDriverProfile> findBookableOnline(@Param("townId") UUID townId, @Param("now") Instant now);

    @Query("""
            select p from HireDriverProfile p
            where p.townId = :townId
              and p.approvalStatus = com.hyperlocalmart.user.entity.HireDriverApprovalStatus.APPROVED
              and p.onlineStatus = true
            """)
    List<HireDriverProfile> findBookableOnlineWithoutSubscription(@Param("townId") UUID townId);
}