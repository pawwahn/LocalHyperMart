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

    List<HireDriverSubscriptionPurchase> findByStatusAndPaidAtGreaterThanEqualAndPaidAtLessThanOrderByPaidAtAsc(
            String status, Instant start, Instant endExclusive);
}