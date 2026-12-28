package com.hyperlocalmart.user.repository;

import com.hyperlocalmart.user.entity.HireDriverAcceptRechargePurchase;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface HireDriverAcceptRechargePurchaseRepository extends JpaRepository<HireDriverAcceptRechargePurchase, UUID> {

    Optional<HireDriverAcceptRechargePurchase> findByIdAndUserId(UUID id, UUID userId);

    Optional<HireDriverAcceptRechargePurchase> findByGatewayOrderId(String gatewayOrderId);

    List<HireDriverAcceptRechargePurchase> findByUserIdOrderByCreatedAtDesc(UUID userId, Pageable pageable);

    List<HireDriverAcceptRechargePurchase> findByStatusAndPaidAtGreaterThanEqualAndPaidAtLessThanOrderByPaidAtAsc(
            String status, Instant start, Instant endExclusive);
}