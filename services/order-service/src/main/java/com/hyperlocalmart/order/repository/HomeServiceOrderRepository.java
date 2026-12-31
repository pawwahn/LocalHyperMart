package com.hyperlocalmart.order.repository;

import com.hyperlocalmart.order.entity.HomeServiceOrder;
import com.hyperlocalmart.order.homeservice.HomeServiceOrderStatus;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface HomeServiceOrderRepository extends JpaRepository<HomeServiceOrder, UUID> {

    Optional<HomeServiceOrder> findByIdAndBuyerId(UUID id, UUID buyerId);

    Optional<HomeServiceOrder> findByOrderNumber(String orderNumber);

    List<HomeServiceOrder> findByBuyerIdAndTownIdOrderByPlacedAtDesc(UUID buyerId, UUID townId);

    List<HomeServiceOrder> findByTownIdAndStatusOrderBySlotStartAsc(UUID townId, HomeServiceOrderStatus status);

    List<HomeServiceOrder> findByStatus(HomeServiceOrderStatus status);

    List<HomeServiceOrder> findByTechnicianUserIdAndStatusInOrderBySlotStartAsc(
            UUID technicianUserId, Collection<HomeServiceOrderStatus> statuses);

    List<HomeServiceOrder> findByTechnicianUserIdAndStatusOrderBySlotStartAsc(
            UUID technicianUserId, HomeServiceOrderStatus status);

    long countByTechnicianUserIdAndStatusIn(UUID technicianUserId, Collection<HomeServiceOrderStatus> statuses);

    @Query("""
            select count(o) from HomeServiceOrder o
            where o.technicianUserId = :technicianUserId
              and o.assignedAt is not null
              and o.enRouteAt is null
              and o.startedAt is null
              and o.status in (
                com.hyperlocalmart.order.homeservice.HomeServiceOrderStatus.NO_SHOW_TECH,
                com.hyperlocalmart.order.homeservice.HomeServiceOrderStatus.CANCELLED)
              and coalesce(o.cancelledAt, o.updatedAt, o.assignedAt) >= :from
              and coalesce(o.cancelledAt, o.updatedAt, o.assignedAt) < :toExclusive
            """)
    long countAcceptedNotAttendedForTechnician(
            @Param("technicianUserId") UUID technicianUserId,
            @Param("from") Instant from,
            @Param("toExclusive") Instant toExclusive);

    @Query("""
            select o from HomeServiceOrder o
            where o.technicianUserId = :technicianUserId
              and o.assignedAt is not null
              and o.enRouteAt is null
              and o.startedAt is null
              and o.status in (
                com.hyperlocalmart.order.homeservice.HomeServiceOrderStatus.NO_SHOW_TECH,
                com.hyperlocalmart.order.homeservice.HomeServiceOrderStatus.CANCELLED)
              and coalesce(o.cancelledAt, o.updatedAt, o.assignedAt) >= :from
              and coalesce(o.cancelledAt, o.updatedAt, o.assignedAt) < :toExclusive
            order by coalesce(o.cancelledAt, o.updatedAt, o.assignedAt) desc
            """)
    List<HomeServiceOrder> findAcceptedNotAttendedForTechnician(
            @Param("technicianUserId") UUID technicianUserId,
            @Param("from") Instant from,
            @Param("toExclusive") Instant toExclusive);

    List<HomeServiceOrder> findByTechnicianUserIdAndStatusAndCompletedAtGreaterThanEqualAndCompletedAtLessThanOrderByCompletedAtDesc(
            UUID technicianUserId,
            HomeServiceOrderStatus status,
            Instant from,
            Instant to);

    @Query("""
            select o from HomeServiceOrder o
            where o.technicianUserId is not null
              and (
                o.status = com.hyperlocalmart.order.homeservice.HomeServiceOrderStatus.COMPLETED
                or (
                  o.status in (
                    com.hyperlocalmart.order.homeservice.HomeServiceOrderStatus.ASSIGNED,
                    com.hyperlocalmart.order.homeservice.HomeServiceOrderStatus.EN_ROUTE,
                    com.hyperlocalmart.order.homeservice.HomeServiceOrderStatus.STARTED,
                    com.hyperlocalmart.order.homeservice.HomeServiceOrderStatus.QUOTE_PENDING,
                    com.hyperlocalmart.order.homeservice.HomeServiceOrderStatus.BALANCE_DUE,
                    com.hyperlocalmart.order.homeservice.HomeServiceOrderStatus.IN_PROGRESS,
                    com.hyperlocalmart.order.homeservice.HomeServiceOrderStatus.REVISIT)
                  and (
                    (o.paymentMethod = com.hyperlocalmart.order.homeservice.HomeServicePaymentMethod.ONLINE
                      and o.paymentStatus in (
                        com.hyperlocalmart.order.homeservice.HomeServicePaymentStatus.PAID,
                        com.hyperlocalmart.order.homeservice.HomeServicePaymentStatus.PARTIALLY_PAID))
                    or o.paymentStatus = com.hyperlocalmart.order.homeservice.HomeServicePaymentStatus.COD_COLLECTED
                  )
                )
              )
              and coalesce(o.completedAt, o.assignedAt, o.placedAt) >= :from
              and coalesce(o.completedAt, o.assignedAt, o.placedAt) < :to
              and (:townId is null or o.townId = :townId)
              and (:technicianUserId is null or o.technicianUserId = :technicianUserId)
            """)
    List<HomeServiceOrder> findSettlementCandidates(
            @Param("technicianUserId") UUID technicianUserId,
            @Param("townId") UUID townId,
            @Param("from") Instant from,
            @Param("to") Instant to);

    List<HomeServiceOrder> findByTechnicianUserIdAndIdIn(UUID technicianUserId, Collection<UUID> ids);

    @Query("""
            select o.technicianUserId, o.townId, o.id
            from HomeServiceOrder o
            where o.technicianUserId is not null
              and (
                o.status = com.hyperlocalmart.order.homeservice.HomeServiceOrderStatus.COMPLETED
                or (
                  o.status in (
                    com.hyperlocalmart.order.homeservice.HomeServiceOrderStatus.ASSIGNED,
                    com.hyperlocalmart.order.homeservice.HomeServiceOrderStatus.EN_ROUTE,
                    com.hyperlocalmart.order.homeservice.HomeServiceOrderStatus.STARTED,
                    com.hyperlocalmart.order.homeservice.HomeServiceOrderStatus.QUOTE_PENDING,
                    com.hyperlocalmart.order.homeservice.HomeServiceOrderStatus.BALANCE_DUE,
                    com.hyperlocalmart.order.homeservice.HomeServiceOrderStatus.IN_PROGRESS,
                    com.hyperlocalmart.order.homeservice.HomeServiceOrderStatus.REVISIT)
                  and (
                    (o.paymentMethod = com.hyperlocalmart.order.homeservice.HomeServicePaymentMethod.ONLINE
                      and o.paymentStatus in (
                        com.hyperlocalmart.order.homeservice.HomeServicePaymentStatus.PAID,
                        com.hyperlocalmart.order.homeservice.HomeServicePaymentStatus.PARTIALLY_PAID))
                    or o.paymentStatus = com.hyperlocalmart.order.homeservice.HomeServicePaymentStatus.COD_COLLECTED
                  )
                )
              )
              and coalesce(o.completedAt, o.assignedAt, o.placedAt) >= :start
              and coalesce(o.completedAt, o.assignedAt, o.placedAt) < :end
            """)
    List<Object[]> findSettlementKeys(@Param("start") Instant start, @Param("end") Instant end);

    @Query("""
            select distinct o.technicianUserId, o.townId
            from HomeServiceOrder o
            where o.technicianUserId is not null
              and (
                o.status = com.hyperlocalmart.order.homeservice.HomeServiceOrderStatus.COMPLETED
                or (
                  o.status in (
                    com.hyperlocalmart.order.homeservice.HomeServiceOrderStatus.ASSIGNED,
                    com.hyperlocalmart.order.homeservice.HomeServiceOrderStatus.EN_ROUTE,
                    com.hyperlocalmart.order.homeservice.HomeServiceOrderStatus.STARTED,
                    com.hyperlocalmart.order.homeservice.HomeServiceOrderStatus.QUOTE_PENDING,
                    com.hyperlocalmart.order.homeservice.HomeServiceOrderStatus.BALANCE_DUE,
                    com.hyperlocalmart.order.homeservice.HomeServiceOrderStatus.IN_PROGRESS,
                    com.hyperlocalmart.order.homeservice.HomeServiceOrderStatus.REVISIT)
                  and (
                    (o.paymentMethod = com.hyperlocalmart.order.homeservice.HomeServicePaymentMethod.ONLINE
                      and o.paymentStatus in (
                        com.hyperlocalmart.order.homeservice.HomeServicePaymentStatus.PAID,
                        com.hyperlocalmart.order.homeservice.HomeServicePaymentStatus.PARTIALLY_PAID))
                    or o.paymentStatus = com.hyperlocalmart.order.homeservice.HomeServicePaymentStatus.COD_COLLECTED
                  )
                )
              )
              and coalesce(o.completedAt, o.assignedAt, o.placedAt) >= :start
              and coalesce(o.completedAt, o.assignedAt, o.placedAt) < :end
            """)
    List<Object[]> findDeliveredPayeeTowns(@Param("start") Instant start, @Param("end") Instant end);

    @Query("""
            select o from HomeServiceOrder o
            where o.technicianUserId = :technicianUserId
              and o.status <> com.hyperlocalmart.order.homeservice.HomeServiceOrderStatus.CANCELLED
              and o.status <> com.hyperlocalmart.order.homeservice.HomeServiceOrderStatus.AWAITING_PAYMENT
              and o.status <> com.hyperlocalmart.order.homeservice.HomeServiceOrderStatus.DRAFT
              and coalesce(o.completedAt, o.updatedAt, o.placedAt) >= :start
              and coalesce(o.completedAt, o.updatedAt, o.placedAt) < :end
            order by coalesce(o.completedAt, o.updatedAt, o.placedAt) desc
            """)
    List<HomeServiceOrder> findSalesReportByTechnicianUserId(
            @Param("technicianUserId") UUID technicianUserId,
            @Param("start") Instant start,
            @Param("end") Instant end);

    @Query("""
            select o.technicianUserId, o.skillCode, count(o)
            from HomeServiceOrder o
            where o.status = com.hyperlocalmart.order.homeservice.HomeServiceOrderStatus.COMPLETED
              and o.technicianUserId is not null
              and (:townId is null or o.townId = :townId)
              and coalesce(o.completedAt, o.placedAt) >= :from
              and coalesce(o.completedAt, o.placedAt) < :to
            group by o.technicianUserId, o.skillCode
            """)
    List<Object[]> countCompletedGroupedByTechnicianAndSkill(
            @Param("townId") UUID townId,
            @Param("from") Instant from,
            @Param("to") Instant to);
}
