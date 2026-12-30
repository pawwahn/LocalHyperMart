package com.hyperlocalmart.order.repository;

import com.hyperlocalmart.order.entity.HomeServiceOrderRating;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface HomeServiceOrderRatingRepository extends JpaRepository<HomeServiceOrderRating, UUID> {

    Optional<HomeServiceOrderRating> findByOrderId(UUID orderId);

    List<HomeServiceOrderRating> findByOrderIdIn(Collection<UUID> orderIds);

    List<HomeServiceOrderRating> findByTechnicianUserIdOrderByCreatedAtDesc(UUID technicianUserId);
}