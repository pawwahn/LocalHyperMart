package com.hyperlocalmart.order.repository;

import com.hyperlocalmart.order.entity.HomeServiceOrderEvent;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface HomeServiceOrderEventRepository extends JpaRepository<HomeServiceOrderEvent, UUID> {

    List<HomeServiceOrderEvent> findByOrderIdOrderByCreatedAtAsc(UUID orderId);
}
