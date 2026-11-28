package com.hyperlocalmart.user.repository;

import com.hyperlocalmart.user.entity.HireDriverSubscriptionPurchase;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface HireDriverSubscriptionPurchaseRepository extends JpaRepository<HireDriverSubscriptionPurchase, UUID> {

    Optional<HireDriverSubscriptionPurchase> findByIdAndUserId(UUID id, UUID userId);

    Optional<HireDriverSubscriptionPurchase> findByGatewayOrderId(String gatewayOrderId);

    java.util.List<HireDriverSubscriptionPurchase> findByUserIdOrderByCreatedAtDesc(
            UUID userId, org.springframework.data.domain.Pageable pageable);

    List<HireDriverSubscriptionPurchase> findByStatusAndPaidAtGreaterThanEqualAndPaidAtLessThanOrderByPaidAtAsc(
            String status, Instant start, Instant endExclusive);
}