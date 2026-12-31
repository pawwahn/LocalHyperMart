package com.hyperlocalmart.payment.service;

import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;
import com.hyperlocalmart.payment.client.ServiceTechnicianClient;
import com.hyperlocalmart.payment.client.dto.ServiceTechnicianSecurityDepositRefundRow;
import com.hyperlocalmart.payment.dto.request.PayDriverSecurityDepositRefundRequest;
import com.hyperlocalmart.payment.dto.response.SettlementResponse;
import com.hyperlocalmart.payment.entity.Settlement;
import com.hyperlocalmart.payment.entity.SettlementDirection;
import com.hyperlocalmart.payment.entity.SettlementLineItem;
import com.hyperlocalmart.payment.entity.SettlementPayeeType;
import com.hyperlocalmart.payment.entity.SettlementPeriodType;
import com.hyperlocalmart.payment.entity.SettlementStatus;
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
import java.util.List;
import java.util.Locale;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class ServiceTechnicianSecurityDepositRefundService {

    private static final ZoneId IST = ZoneId.of("Asia/Kolkata");

    private final ServiceTechnicianClient serviceTechnicianClient;
    private final SettlementRepository settlementRepository;
    private final SettlementService settlementService;

    @Transactional(readOnly = true)
    public List<ServiceTechnicianSecurityDepositRefundRow> listPending(UUID townId) {
        return serviceTechnicianClient.listSecurityDepositRefundRequests(townId);
    }

    @Transactional
    public SettlementResponse pay(UUID actorId, PayDriverSecurityDepositRefundRequest request) {
        ServiceTechnicianSecurityDepositRefundRow row = serviceTechnicianClient.listSecurityDepositRefundRequests(null)
                .stream()
                .filter(r -> request.getRefundRequestId().equals(r.getId()))
                .findFirst()
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Refund request not found"));
        if (!"REQUESTED".equalsIgnoreCase(row.getStatus())) {
            throw new BusinessException(ErrorCode.CONFLICT, "Refund request is not pending payout");
        }
        BigDecimal balance = row.getCurrentDepositBalance() == null
                ? BigDecimal.ZERO
                : row.getCurrentDepositBalance();
        BigDecimal requested = row.getRequestedAmount() == null
                ? BigDecimal.ZERO
                : row.getRequestedAmount();
        BigDecimal payout = requested.min(balance).setScale(2, RoundingMode.HALF_UP);
        if (payout.signum() <= 0) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Technician security deposit balance is zero");
        }
        LocalDate day = LocalDate.now(IST);
        String payeeName = row.getDisplayName() == null || row.getDisplayName().isBlank()
                ? serviceTechnicianClient.displayName(row.getUserId()).orElse("Technician")
                : row.getDisplayName().trim();
        Settlement settlement = Settlement.builder()
                .townId(row.getTownId())
                .payeeType(SettlementPayeeType.SERVICE_TECHNICIAN)
                .direction(SettlementDirection.PAYOUT)
                .payeeId(row.getUserId())
                .payeeName(payeeName)
                .periodStart(day)
                .periodEnd(day)
                .periodType(SettlementPeriodType.CUSTOM)
                .grossAmount(payout)
                .commissionAmount(BigDecimal.ZERO)
                .netAmount(payout)
                .status(SettlementStatus.DRAFT)
                .build();
        settlement.setCreatedBy(actorId);
        settlement.setUpdatedBy(actorId);
        settlement.getLineItems().add(SettlementLineItem.builder()
                .settlement(settlement)
                .lineType("SECURITY_DEPOSIT_REFUND")
                .amount(payout)
                .description("Refundable security deposit — technician deregistration")
                .build());
        Settlement saved = settlementRepository.save(settlement);
        var markPaid = new com.hyperlocalmart.payment.dto.request.MarkSettlementPaidRequest();
        markPaid.setPayoutMethod(request.getPayoutMethod().trim().toUpperCase(Locale.ROOT));
        markPaid.setTransactionReference(request.getTransactionReference().trim());
        markPaid.setTransactionNotes(request.getTransactionNotes());
        SettlementResponse paid = settlementService.markPaid(actorId, saved.getId(), markPaid);
        serviceTechnicianClient.applySecurityDepositRefundPaid(row.getId(), saved.getId());
        return paid;
    }

    @Transactional(readOnly = true)
    public List<OpenAccountsService.Line> openAccountLines(UUID townFilter) {
        List<ServiceTechnicianSecurityDepositRefundRow> rows =
                serviceTechnicianClient.listSecurityDepositRefundRequests(townFilter);
        List<OpenAccountsService.Line> out = new ArrayList<>();
        for (ServiceTechnicianSecurityDepositRefundRow row : rows) {
            if (row == null || row.getTownId() == null || row.getUserId() == null || row.getId() == null) {
                continue;
            }
            BigDecimal balance = row.getCurrentDepositBalance() == null
                    ? row.getRequestedAmount()
                    : row.getCurrentDepositBalance();
            if (balance == null || balance.signum() <= 0) {
                continue;
            }
            LocalDate day = row.getRequestedAt() == null
                    ? LocalDate.now(IST)
                    : row.getRequestedAt().atZone(IST).toLocalDate();
            String name = row.getDisplayName() == null || row.getDisplayName().isBlank()
                    ? serviceTechnicianClient.displayName(row.getUserId()).orElse("Technician")
                    : row.getDisplayName().trim();
            String detail = row.getWorkerNote() == null || row.getWorkerNote().isBlank()
                    ? "Technician requested deposit refund before leaving duty"
                    : row.getWorkerNote().trim();
            out.add(OpenAccountsService.technicianSecurityDepositRefundLine(
                    row.getTownId(),
                    row.getUserId(),
                    name,
                    day,
                    balance.setScale(2, RoundingMode.HALF_UP),
                    row.getId().toString(),
                    detail));
        }
        return out;
    }

    public static boolean isSecurityDepositRefundSettlement(Settlement settlement) {
        if (settlement == null
                || settlement.getPayeeType() != SettlementPayeeType.SERVICE_TECHNICIAN
                || settlement.getDirection() != SettlementDirection.PAYOUT) {
            return false;
        }
        if (settlement.getLineItems() == null) {
            return false;
        }
        return settlement.getLineItems().stream()
                .anyMatch(l -> "SECURITY_DEPOSIT_REFUND".equalsIgnoreCase(l.getLineType()));
    }
}