package com.hyperlocalmart.payment.repository;

import com.hyperlocalmart.payment.entity.BuyerWalletLoadRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface BuyerWalletLoadRequestRepository extends JpaRepository<BuyerWalletLoadRequest, UUID> {

    Optional<BuyerWalletLoadRequest> findByIdAndUserId(UUID id, UUID userId);

    List<BuyerWalletLoadRequest> findByUserIdAndTownIdOrderByCreatedAtDesc(
            UUID userId, UUID townId, Pageable pageable);
}