package com.hyperlocalmart.user.repository;

import com.hyperlocalmart.user.entity.HireDriverSecurityDepositRefundRequest;
import com.hyperlocalmart.user.entity.HireDriverSecurityDepositRefundStatus;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface HireDriverSecurityDepositRefundRequestRepository extends JpaRepository<HireDriverSecurityDepositRefundRequest, UUID> {

    Optional<HireDriverSecurityDepositRefundRequest> findFirstByUserIdAndStatus(
            UUID userId, HireDriverSecurityDepositRefundStatus status);

    List<HireDriverSecurityDepositRefundRequest> findByStatusOrderByRequestedAtAsc(
            HireDriverSecurityDepositRefundStatus status);

    List<HireDriverSecurityDepositRefundRequest> findByTownIdAndStatusOrderByRequestedAtAsc(
            UUID townId, HireDriverSecurityDepositRefundStatus status);
}