package com.hyperlocalmart.order.repository;

import com.hyperlocalmart.order.entity.HomeServiceQuoteLine;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface HomeServiceQuoteLineRepository extends JpaRepository<HomeServiceQuoteLine, UUID> {

    List<HomeServiceQuoteLine> findByOrderIdOrderByCreatedAtAsc(UUID orderId);

    void deleteByOrderId(UUID orderId);
}
