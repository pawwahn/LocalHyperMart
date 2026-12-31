package com.hyperlocalmart.order.repository;

import com.hyperlocalmart.order.entity.DriverHireOrderRating;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface DriverHireOrderRatingRepository extends JpaRepository<DriverHireOrderRating, UUID> {

    Optional<DriverHireOrderRating> findByOrderId(UUID orderId);

    List<DriverHireOrderRating> findByDriverUserIdOrderByCreatedAtDesc(UUID driverUserId);
}