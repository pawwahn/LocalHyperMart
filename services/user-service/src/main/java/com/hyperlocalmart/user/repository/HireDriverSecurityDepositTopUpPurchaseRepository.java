package com.hyperlocalmart.user.repository;

import com.hyperlocalmart.user.entity.HireDriverSecurityDepositTopUpPurchase;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface HireDriverSecurityDepositTopUpPurchaseRepository
        extends JpaRepository<HireDriverSecurityDepositTopUpPurchase, UUID> {

    Optional<HireDriverSecurityDepositTopUpPurchase> findByIdAndUserId(UUID id, UUID userId);

    Optional<HireDriverSecurityDepositTopUpPurchase> findByGatewayOrderId(String gatewayOrderId);

    List<HireDriverSecurityDepositTopUpPurchase> findByStatusAndPaidAtGreaterThanEqualAndPaidAtLessThanOrderByPaidAtAsc(
            String status, Instant from, Instant toExclusive);
}