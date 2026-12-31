package com.hyperlocalmart.payment.repository;

import com.hyperlocalmart.payment.entity.SettlementLineItem;
import com.hyperlocalmart.payment.entity.SettlementStatus;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.UUID;

public interface SettlementLineItemRepository extends JpaRepository<SettlementLineItem, UUID> {

    List<SettlementLineItem> findBySettlement_IdOrderByOrderNumberAsc(UUID settlementId);

    List<SettlementLineItem> findBySubOrderIdIn(Collection<UUID> subOrderIds);

    @Query("""
            SELECT li FROM SettlementLineItem li
            JOIN FETCH li.settlement s
            WHERE li.subOrderId IN :subOrderIds
              AND li.lineType = 'ORDER'
              AND s.payeeType = com.hyperlocalmart.payment.entity.SettlementPayeeType.VENDOR
              AND s.payeeId = :vendorId
            """)
    List<SettlementLineItem> findByVendorAndSubOrderIds(
            @Param("vendorId") UUID vendorId,
            @Param("subOrderIds") Collection<UUID> subOrderIds);

    @Query("""
            SELECT li.orderId FROM SettlementLineItem li
            JOIN li.settlement s
            WHERE li.orderId IN :orderIds
              AND li.lineType = 'DELIVERY_ORDER'
              AND s.payeeType = :payeeType
              AND s.payeeId = :payeeId
              AND s.status IN :statuses
            """)
    List<UUID> findSettledDeliveryOrderIds(
            @Param("orderIds") Collection<UUID> orderIds,
            @Param("payeeType") com.hyperlocalmart.payment.entity.SettlementPayeeType payeeType,
            @Param("payeeId") UUID payeeId,
            @Param("statuses") Collection<SettlementStatus> statuses);

    @Query("""
            SELECT li FROM SettlementLineItem li
            JOIN FETCH li.settlement s
            WHERE li.orderId IN :orderIds
              AND li.lineType = 'DELIVERY_ORDER'
              AND s.payeeType = :payeeType
              AND s.payeeId = :payeeId
              AND s.status IN :statuses
            """)
    List<SettlementLineItem> findSettledDeliveryLines(
            @Param("orderIds") Collection<UUID> orderIds,
            @Param("payeeType") com.hyperlocalmart.payment.entity.SettlementPayeeType payeeType,
            @Param("payeeId") UUID payeeId,
            @Param("statuses") Collection<SettlementStatus> statuses);

    @Query("""
            SELECT li FROM SettlementLineItem li
            JOIN FETCH li.settlement s
            WHERE li.orderId IN :orderIds
              AND li.lineType = 'ORDER'
              AND s.payeeType = com.hyperlocalmart.payment.entity.SettlementPayeeType.VENDOR
            """)
    List<SettlementLineItem> findVendorOrderLinesByOrderIds(@Param("orderIds") Collection<UUID> orderIds);

    @Query("""
            SELECT li.subOrderId FROM SettlementLineItem li
            JOIN li.settlement s
            WHERE li.subOrderId IN :subOrderIds
              AND li.lineType = 'ORDER'
              AND s.status IN :statuses
            """)
    List<UUID> findSettledSubOrderIds(
            @Param("subOrderIds") Collection<UUID> subOrderIds,
            @Param("statuses") Collection<SettlementStatus> statuses);

    @Query("""
            SELECT li.subOrderId FROM SettlementLineItem li
            JOIN li.settlement s
            WHERE li.subOrderId IN :subOrderIds
              AND li.lineType = 'VENDOR_AGENT_RIDER'
              AND s.status IN :statuses
            """)
    List<UUID> findRiderPassThroughSettledSubOrderIds(
            @Param("subOrderIds") Collection<UUID> subOrderIds,
            @Param("statuses") Collection<SettlementStatus> statuses);

    @Query("""
            SELECT li FROM SettlementLineItem li
            JOIN FETCH li.settlement s
            WHERE li.lineType = 'VENDOR_AGENT_RIDER'
              AND s.status = com.hyperlocalmart.payment.entity.SettlementStatus.PAID
              AND s.paidAt >= :start AND s.paidAt < :endExclusive
              AND (:townId IS NULL OR s.townId = :townId)
            """)
    List<SettlementLineItem> findPaidRiderPassThroughBetween(
            @Param("start") java.time.Instant start,
            @Param("endExclusive") java.time.Instant endExclusive,
            @Param("townId") UUID townId);

    @Query("""
            SELECT CASE WHEN COUNT(li) > 0 THEN true ELSE false END
            FROM SettlementLineItem li
            WHERE li.orderId = :orderId
              AND li.lineType = 'CANCELLATION_PENALTY'
            """)
    boolean existsCancellationPenaltyForOrder(@Param("orderId") UUID orderId);

    @Query("""
            SELECT DISTINCT li.orderId FROM SettlementLineItem li
            WHERE li.orderId IN :orderIds
              AND li.lineType = 'CANCELLATION_PENALTY'
            """)
    List<UUID> findCancellationPenaltyOrderIds(@Param("orderIds") Collection<UUID> orderIds);

    @Query("""
            SELECT DISTINCT li.description FROM SettlementLineItem li
            WHERE li.lineType = 'OTHER_CHARGE'
              AND li.description LIKE 'Cancel penalty · %'
            """)
    List<String> findLegacyCancellationPenaltyDescriptions();
}
