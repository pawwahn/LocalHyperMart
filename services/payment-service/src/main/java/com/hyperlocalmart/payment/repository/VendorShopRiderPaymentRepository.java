package com.hyperlocalmart.payment.repository;

import com.hyperlocalmart.payment.entity.VendorShopRiderPayment;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface VendorShopRiderPaymentRepository extends JpaRepository<VendorShopRiderPayment, UUID> {

    Optional<VendorShopRiderPayment> findByVendorIdAndOrderId(UUID vendorId, UUID orderId);

    List<VendorShopRiderPayment> findByAgentIdAndPaidAtGreaterThanEqualAndPaidAtLessThan(
            UUID agentId, Instant start, Instant end);

    List<VendorShopRiderPayment> findByVendorIdAndAgentIdAndPaidAtGreaterThanEqualAndPaidAtLessThan(
            UUID vendorId, UUID agentId, Instant start, Instant end);

    List<VendorShopRiderPayment> findByVendorIdAndOrderIdIn(UUID vendorId, Collection<UUID> orderIds);

    List<VendorShopRiderPayment> findByPaidAtGreaterThanEqualAndPaidAtLessThanOrderByPaidAtAsc(
            java.time.Instant start, java.time.Instant endExclusive);

    List<VendorShopRiderPayment> findByTownIdAndPaidAtGreaterThanEqualAndPaidAtLessThanOrderByPaidAtAsc(
            UUID townId, java.time.Instant start, java.time.Instant endExclusive);
}