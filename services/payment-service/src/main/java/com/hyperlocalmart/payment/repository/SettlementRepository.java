package com.hyperlocalmart.payment.repository;

import com.hyperlocalmart.payment.entity.Settlement;
import com.hyperlocalmart.payment.entity.SettlementPayeeType;
import com.hyperlocalmart.payment.entity.SettlementStatus;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface SettlementRepository extends JpaRepository<Settlement, UUID> {

    @Query("""
            SELECT DISTINCT s FROM Settlement s
            LEFT JOIN FETCH s.lineItems
            WHERE (:townId IS NULL OR s.townId = :townId)
              AND (:payeeType IS NULL OR s.payeeType = :payeeType)
              AND (:payeeId IS NULL OR s.payeeId = :payeeId)
              AND (:status IS NULL OR s.status = :status)
            ORDER BY s.periodEnd DESC, s.createdAt DESC
            """)
    List<Settlement> findFiltered(
            @Param("townId") UUID townId,
            @Param("payeeType") SettlementPayeeType payeeType,
            @Param("payeeId") UUID payeeId,
            @Param("status") SettlementStatus status);

    @Query("""
            SELECT s FROM Settlement s
            WHERE s.payeeType = :payeeType
              AND s.payeeId = :payeeId
              AND s.direction = com.hyperlocalmart.payment.entity.SettlementDirection.COLLECTION
              AND s.status IN :statuses
              AND s.periodStart = :periodStart
              AND s.periodEnd = :periodEnd
            """)
    List<Settlement> findFranchiseCollections(
            @Param("payeeType") SettlementPayeeType payeeType,
            @Param("payeeId") UUID payeeId,
            @Param("periodStart") java.time.LocalDate periodStart,
            @Param("periodEnd") java.time.LocalDate periodEnd,
            @Param("statuses") List<SettlementStatus> statuses);

    @Query("""
            SELECT s FROM Settlement s
            WHERE s.payeeType = :payeeType
              AND s.payeeId = :payeeId
              AND s.direction = com.hyperlocalmart.payment.entity.SettlementDirection.COLLECTION
              AND s.status IN :statuses
            """)
    List<Settlement> findAnyFranchiseCollections(
            @Param("payeeType") SettlementPayeeType payeeType,
            @Param("payeeId") UUID payeeId,
            @Param("statuses") List<SettlementStatus> statuses);

    /** Hub franchise months already drafted, finalized, or paid — not only issued hub bills. */
    @Query("""
            SELECT DISTINCT s.payeeId, s.periodStart
            FROM Settlement s
            JOIN s.lineItems l
            WHERE s.payeeType = com.hyperlocalmart.payment.entity.SettlementPayeeType.HUB
              AND s.direction = com.hyperlocalmart.payment.entity.SettlementDirection.COLLECTION
              AND s.status IN :statuses
              AND l.lineType = 'FRANCHISE'
              AND s.periodStart >= :from
              AND s.periodStart <= :to
            """)
    List<Object[]> findHubFranchisePeriodStarts(
            @Param("from") LocalDate from,
            @Param("to") LocalDate to,
            @Param("statuses") List<SettlementStatus> statuses);

    @Query("""
            SELECT s FROM Settlement s
            JOIN s.lineItems l
            WHERE s.payeeType = :payeeType
              AND s.payeeId = :payeeId
              AND s.direction = com.hyperlocalmart.payment.entity.SettlementDirection.PAYOUT
              AND s.status IN :statuses
              AND l.lineType = 'HUB_ALLOWANCE'
              AND s.periodStart = :periodStart
              AND s.periodEnd = :periodEnd
            """)
    List<Settlement> findHubAllowancePayouts(
            @Param("payeeType") SettlementPayeeType payeeType,
            @Param("payeeId") UUID payeeId,
            @Param("periodStart") LocalDate periodStart,
            @Param("periodEnd") LocalDate periodEnd,
            @Param("statuses") List<SettlementStatus> statuses);

    @Query("""
            SELECT s FROM Settlement s
            JOIN s.lineItems l
            WHERE s.payeeType = :payeeType
              AND s.payeeId = :payeeId
              AND s.direction = com.hyperlocalmart.payment.entity.SettlementDirection.PAYOUT
              AND s.status IN :statuses
              AND l.lineType = 'HUB_ALLOWANCE'
            """)
    List<Settlement> findAnyHubAllowancePayouts(
            @Param("payeeType") SettlementPayeeType payeeType,
            @Param("payeeId") UUID payeeId,
            @Param("statuses") List<SettlementStatus> statuses);

    @Query("""
            SELECT DISTINCT s.payeeId, s.periodStart
            FROM Settlement s
            JOIN s.lineItems l
            WHERE s.payeeType = com.hyperlocalmart.payment.entity.SettlementPayeeType.HUB
              AND s.direction = com.hyperlocalmart.payment.entity.SettlementDirection.PAYOUT
              AND s.status IN :statuses
              AND l.lineType = 'HUB_ALLOWANCE'
              AND s.periodStart >= :from
              AND s.periodStart <= :to
            """)
    List<Object[]> findHubAllowancePeriodStarts(
            @Param("from") LocalDate from,
            @Param("to") LocalDate to,
            @Param("statuses") List<SettlementStatus> statuses);

    @Query("SELECT DISTINCT s FROM Settlement s LEFT JOIN FETCH s.lineItems WHERE s.id = :id")
    Optional<Settlement> findDetailedById(@Param("id") UUID id);

    @Query("""
            SELECT DISTINCT s FROM Settlement s
            LEFT JOIN FETCH s.lineItems
            WHERE s.status = com.hyperlocalmart.payment.entity.SettlementStatus.PAID
              AND (
                (s.direction = com.hyperlocalmart.payment.entity.SettlementDirection.COLLECTION
                  AND (
                    (s.bankPaidOn IS NOT NULL AND s.bankPaidOn >= :bankFrom AND s.bankPaidOn < :bankTo)
                    OR (s.bankPaidOn IS NULL AND s.vendorPaidAt IS NOT NULL
                        AND s.vendorPaidAt >= :start AND s.vendorPaidAt < :endExclusive)
                  ))
                OR (
                  (s.vendorPaidAt IS NULL
                    OR s.direction <> com.hyperlocalmart.payment.entity.SettlementDirection.COLLECTION)
                  AND s.paidAt IS NOT NULL
                  AND s.paidAt >= :start AND s.paidAt < :endExclusive)
              )
              AND (:townId IS NULL OR s.townId = :townId)
            ORDER BY s.paidAt ASC
            """)
    List<Settlement> findPaidWithLinesBetween(
            @Param("townId") UUID townId,
            @Param("start") Instant start,
            @Param("endExclusive") Instant endExclusive,
            @Param("bankFrom") LocalDate bankFrom,
            @Param("bankTo") LocalDate bankTo);

    @Query("""
            SELECT s FROM Settlement s
            WHERE s.payeeType = com.hyperlocalmart.payment.entity.SettlementPayeeType.VENDOR
              AND s.status = com.hyperlocalmart.payment.entity.SettlementStatus.PAID
              AND (
                (s.direction = com.hyperlocalmart.payment.entity.SettlementDirection.COLLECTION
                  AND (
                    (s.bankPaidOn IS NOT NULL AND s.bankPaidOn >= :bankFrom AND s.bankPaidOn < :bankTo)
                    OR (s.bankPaidOn IS NULL AND s.vendorPaidAt IS NOT NULL
                        AND s.vendorPaidAt >= :start AND s.vendorPaidAt < :endExclusive)
                  ))
                OR (
                  (s.vendorPaidAt IS NULL
                    OR s.direction <> com.hyperlocalmart.payment.entity.SettlementDirection.COLLECTION)
                  AND s.paidAt IS NOT NULL
                  AND s.paidAt >= :start AND s.paidAt < :endExclusive)
              )
              AND (:townId IS NULL OR s.townId = :townId)
            ORDER BY s.paidAt ASC
            """)
    List<Settlement> findPaidVendorSettlementsBetween(
            @Param("townId") UUID townId,
            @Param("start") Instant start,
            @Param("endExclusive") Instant endExclusive,
            @Param("bankFrom") LocalDate bankFrom,
            @Param("bankTo") LocalDate bankTo);

    @Query("""
            SELECT s FROM Settlement s
            WHERE s.direction = com.hyperlocalmart.payment.entity.SettlementDirection.PAYOUT
              AND s.status <> com.hyperlocalmart.payment.entity.SettlementStatus.PAID
              AND (:townId IS NULL OR s.townId = :townId)
            ORDER BY s.createdAt ASC
            """)
    List<Settlement> findUnpaidPayouts(@Param("townId") UUID townId);

    @Query("""
            SELECT s FROM Settlement s
            WHERE s.payeeType = com.hyperlocalmart.payment.entity.SettlementPayeeType.VENDOR
              AND s.payeeId = :vendorId
              AND s.status = com.hyperlocalmart.payment.entity.SettlementStatus.PAID
              AND s.ackRemindedAt IS NOT NULL
              AND s.vendorAcknowledgedAt IS NULL
            ORDER BY s.ackRemindedAt DESC
            """)
    List<Settlement> findAckRemindersPending(@Param("vendorId") UUID vendorId);

    /** Shop-fee bills the admin has reminded the vendor to pay, still unpaid. */
    @Query("""
            SELECT DISTINCT s FROM Settlement s
            LEFT JOIN FETCH s.lineItems
            WHERE s.payeeType = com.hyperlocalmart.payment.entity.SettlementPayeeType.VENDOR
              AND s.payeeId = :vendorId
              AND s.direction = com.hyperlocalmart.payment.entity.SettlementDirection.COLLECTION
              AND s.status <> com.hyperlocalmart.payment.entity.SettlementStatus.PAID
              AND s.billSentAt IS NOT NULL
              AND s.vendorPaidAt IS NULL
              AND s.ackRemindedAt IS NOT NULL
            ORDER BY s.ackRemindedAt DESC
            """)
    List<Settlement> findBillRemindersPending(@Param("vendorId") UUID vendorId);

    @Query("""
            SELECT DISTINCT s FROM Settlement s
            JOIN s.lineItems l
            WHERE s.payeeType = com.hyperlocalmart.payment.entity.SettlementPayeeType.VENDOR
              AND s.payeeId = :vendorId
              AND s.direction = com.hyperlocalmart.payment.entity.SettlementDirection.COLLECTION
              AND l.lineType = 'SUBSCRIPTION'
            """)
    List<Settlement> findSubscriptionBills(@Param("vendorId") UUID vendorId);

    /** Driver trip-fee bills sent to the driver, still unpaid on KoyaKart's books. */
    @Query("""
            SELECT DISTINCT s FROM Settlement s
            LEFT JOIN FETCH s.lineItems
            WHERE s.payeeType = com.hyperlocalmart.payment.entity.SettlementPayeeType.HIRE_DRIVER
              AND s.payeeId = :driverUserId
              AND s.direction = com.hyperlocalmart.payment.entity.SettlementDirection.COLLECTION
              AND s.status <> com.hyperlocalmart.payment.entity.SettlementStatus.PAID
              AND s.billSentAt IS NOT NULL
            ORDER BY s.billSentAt DESC
            """)
    List<Settlement> findDriverTripFeeBills(@Param("driverUserId") UUID driverUserId);

    /**
     * Driver trip-fee bills they paid or Koyakart confirmed — excludes open bills still due.
     * Includes driver-reported payments awaiting admin confirmation ({@code vendorPaidAt}).
     */
    @Query("""
            SELECT DISTINCT s FROM Settlement s
            LEFT JOIN FETCH s.lineItems
            WHERE s.payeeType = com.hyperlocalmart.payment.entity.SettlementPayeeType.HIRE_DRIVER
              AND s.payeeId = :driverUserId
              AND s.direction = com.hyperlocalmart.payment.entity.SettlementDirection.COLLECTION
              AND s.billSentAt IS NOT NULL
              AND (
                s.status = com.hyperlocalmart.payment.entity.SettlementStatus.PAID
                OR s.vendorPaidAt IS NOT NULL
              )
            ORDER BY s.billSentAt DESC
            """)
    List<Settlement> findPaidDriverTripFeeBills(@Param("driverUserId") UUID driverUserId);

    @Query("""
            SELECT DISTINCT s FROM Settlement s
            LEFT JOIN FETCH s.lineItems
            WHERE s.status <> :status
            ORDER BY s.periodStart
            """)
    List<Settlement> findByStatusNotOrderByPeriodStartAsc(@Param("status") SettlementStatus status);

    @Query("""
            SELECT DISTINCT s FROM Settlement s
            LEFT JOIN FETCH s.lineItems
            WHERE s.status <> com.hyperlocalmart.payment.entity.SettlementStatus.PAID
              AND s.periodEnd >= :from
              AND s.periodStart <= :to
            ORDER BY s.periodStart
            """)
    List<Settlement> findOpenForDuesBetween(@Param("from") LocalDate from, @Param("to") LocalDate to);

    @Query("""
            SELECT DISTINCT s FROM Settlement s
            LEFT JOIN FETCH s.lineItems
            WHERE s.status = com.hyperlocalmart.payment.entity.SettlementStatus.PAID
              AND s.transactionReference IS NOT NULL
              AND UPPER(TRIM(s.transactionReference)) = :normalizedRef
            ORDER BY s.paidAt DESC
            """)
    List<Settlement> findPaidByNormalizedTxnReference(@Param("normalizedRef") String normalizedRef);
}
