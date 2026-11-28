package com.hyperlocalmart.payment.service;

import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;
import com.hyperlocalmart.payment.client.HireDriverClient;
import com.hyperlocalmart.payment.dto.request.SendDriverHireTripFeeBillRequest;
import com.hyperlocalmart.payment.entity.DriverHirePerRideFee;
import com.hyperlocalmart.payment.entity.Settlement;
import com.hyperlocalmart.payment.entity.SettlementDirection;
import com.hyperlocalmart.payment.entity.SettlementLineItem;
import com.hyperlocalmart.payment.entity.SettlementPayeeType;
import com.hyperlocalmart.payment.entity.SettlementPeriodType;
import com.hyperlocalmart.payment.entity.SettlementStatus;
import com.hyperlocalmart.payment.repository.DriverHirePerRideFeeRepository;
import com.hyperlocalmart.payment.repository.SettlementRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class DriverHireTripFeeBillService {

    private static final ZoneId IST = ZoneId.of("Asia/Kolkata");

    private final DriverHirePerRideFeeRepository feeRepository;
    private final SettlementRepository settlementRepository;
    private final ServiceInvoiceNumberService serviceInvoiceNumberService;
    private final HireDriverClient hireDriverClient;

    @Transactional(readOnly = true)
    public List<OpenAccountsService.Line> unbilledLines(LocalDate from, LocalDate to, UUID townFilter) {
        Instant start = from.atStartOfDay(IST).toInstant();
        Instant endExclusive = to.plusDays(1).atStartOfDay(IST).toInstant();
        List<DriverHirePerRideFee> fees =
                feeRepository.findUnbilledBetween(townFilter, start, endExclusive);
        if (fees.isEmpty()) {
            return List.of();
        }
        Map<String, List<DriverHirePerRideFee>> grouped = new LinkedHashMap<>();
        for (DriverHirePerRideFee fee : fees) {
            String key = fee.getTownId() + "|" + fee.getDriverUserId();
            grouped.computeIfAbsent(key, k -> new ArrayList<>()).add(fee);
        }
        List<OpenAccountsService.Line> out = new ArrayList<>();
        for (List<DriverHirePerRideFee> batch : grouped.values()) {
            if (batch.isEmpty()) {
                continue;
            }
            DriverHirePerRideFee first = batch.get(0);
            UUID townId = first.getTownId();
            UUID driverUserId = first.getDriverUserId();
            String name = hireDriverClient.displayName(driverUserId).orElse("Driver");
            BigDecimal total = batch.stream()
                    .map(DriverHirePerRideFee::getAmount)
                    .reduce(BigDecimal.ZERO, BigDecimal::add)
                    .setScale(2, RoundingMode.HALF_UP);
            if (total.signum() <= 0) {
                continue;
            }
            LocalDate periodStart = batch.stream()
                    .map(f -> LocalDate.ofInstant(f.getRecordedAt(), IST))
                    .min(LocalDate::compareTo)
                    .orElse(from);
            LocalDate periodEnd = batch.stream()
                    .map(f -> LocalDate.ofInstant(f.getRecordedAt(), IST))
                    .max(LocalDate::compareTo)
                    .orElse(to);
            String orders = batch.stream()
                    .map(DriverHirePerRideFee::getOrderNumber)
                    .distinct()
                    .collect(Collectors.joining(", "));
            String detail = batch.size() + " trip(s) · " + orders;
            out.add(OpenAccountsService.driverHireTripFeeLine(
                    townId,
                    driverUserId,
                    name,
                    periodStart,
                    periodEnd,
                    total,
                    batch.size(),
                    first.getOrderNumber(),
                    detail));
        }
        return out;
    }

    @Transactional
    public Settlement sendBill(UUID actorId, SendDriverHireTripFeeBillRequest request) {
        Instant start = request.getPeriodStart().atStartOfDay(IST).toInstant();
        Instant endExclusive = request.getPeriodEnd().plusDays(1).atStartOfDay(IST).toInstant();
        List<DriverHirePerRideFee> fees = feeRepository.findUnbilledBetween(request.getTownId(), start, endExclusive)
                .stream()
                .filter(f -> request.getDriverUserId().equals(f.getDriverUserId()))
                .toList();
        if (fees.isEmpty()) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "No unbilled trip fees for this driver in the period");
        }
        BigDecimal total = fees.stream()
                .map(DriverHirePerRideFee::getAmount)
                .reduce(BigDecimal.ZERO, BigDecimal::add)
                .setScale(2, RoundingMode.HALF_UP);
        if (total.signum() <= 0) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Nothing to bill");
        }
        String payeeName = request.getDriverName();
        if (payeeName == null || payeeName.isBlank()) {
            payeeName = hireDriverClient.displayName(request.getDriverUserId()).orElse("Driver");
        }
        Settlement settlement = Settlement.builder()
                .townId(request.getTownId())
                .payeeType(SettlementPayeeType.HIRE_DRIVER)
                .direction(SettlementDirection.COLLECTION)
                .payeeId(request.getDriverUserId())
                .payeeName(payeeName.trim())
                .periodStart(request.getPeriodStart())
                .periodEnd(request.getPeriodEnd())
                .periodType(SettlementPeriodType.CUSTOM)
                .grossAmount(BigDecimal.ZERO)
                .commissionAmount(total)
                .netAmount(total)
                .status(SettlementStatus.FINALIZED)
                .build();
        settlement.setCreatedBy(actorId);
        settlement.setUpdatedBy(actorId);
        Instant now = Instant.now();
        settlement.setBillSentAt(now);
        settlement.setServiceInvoiceNumber(serviceInvoiceNumberService.allocate(now));
        for (DriverHirePerRideFee fee : fees) {
            settlement.getLineItems().add(SettlementLineItem.builder()
                    .settlement(settlement)
                    .lineType("DRIVER_HIRE_TRIP_FEE")
                    .orderId(fee.getOrderId())
                    .amount(fee.getAmount())
                    .description("Trip " + fee.getOrderNumber())
                    .build());
        }
        Settlement saved = settlementRepository.save(settlement);
        for (DriverHirePerRideFee fee : fees) {
            fee.setSettlementId(saved.getId());
        }
        feeRepository.saveAll(fees);
        return saved;
    }
}