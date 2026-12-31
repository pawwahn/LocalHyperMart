package com.hyperlocalmart.payment.service;

import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;
import com.hyperlocalmart.payment.client.DeliveryClient;
import com.hyperlocalmart.payment.client.DeliveryClient.AgentSummary;
import com.hyperlocalmart.payment.client.DeliveryClient.OrderLegs;
import com.hyperlocalmart.payment.client.TownClient;
import com.hyperlocalmart.payment.client.OrderClient;
import com.hyperlocalmart.payment.client.OrderClient.SettlementCandidateItem;
import com.hyperlocalmart.payment.client.VendorClient;
import com.hyperlocalmart.payment.dto.request.CollectSubscriptionBillRequest;
import com.hyperlocalmart.payment.dto.request.CorrectSubscriptionPaymentRequest;
import com.hyperlocalmart.payment.dto.request.CorrectVendorPayoutRequest;
import com.hyperlocalmart.payment.dto.request.RejectSubscriptionPaymentRequest;
import com.hyperlocalmart.payment.dto.request.SendSubscriptionBillRequest;
import com.hyperlocalmart.payment.dto.request.SubscriptionPaymentRequest;
import com.hyperlocalmart.payment.dto.request.CreateSettlementRequest;
import com.hyperlocalmart.payment.dto.response.SubscriptionBillView;
import com.hyperlocalmart.payment.dto.request.MarkSettlementPaidRequest;
import com.hyperlocalmart.payment.dto.response.AdminOrderSettlementResponse;
import com.hyperlocalmart.payment.dto.response.SettlementCandidateView;
import com.hyperlocalmart.payment.dto.response.SettlementResponse;
import com.hyperlocalmart.payment.dto.response.VendorCodCashHolderResponse;
import com.hyperlocalmart.payment.dto.response.VendorOrderPayoutResponse;
import com.hyperlocalmart.payment.entity.SettlementDirection;
import com.hyperlocalmart.payment.entity.VendorPayoutScope;
import com.hyperlocalmart.payment.entity.*;
import com.hyperlocalmart.payment.entity.CodAgentHandoverLine;
import com.hyperlocalmart.payment.entity.CodAgentHandoverStatus;
import com.hyperlocalmart.payment.entity.CodCustodianType;
import com.hyperlocalmart.payment.repository.CodAgentHandoverLineRepository;
import com.hyperlocalmart.payment.repository.CodCloseDayLineItemRepository;
import com.hyperlocalmart.payment.repository.SettlementLineItemRepository;
import com.hyperlocalmart.payment.repository.SettlementRepository;
import com.hyperlocalmart.payment.repository.VendorSettlementAdjustmentRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.*;
import java.util.function.Function;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class SettlementService {

    private static final List<SettlementStatus> BLOCKING_STATUSES =
            List.of(SettlementStatus.DRAFT, SettlementStatus.FINALIZED, SettlementStatus.PAID);

    private final SettlementRepository settlementRepository;
    private final SettlementLineItemRepository settlementLineItemRepository;
    private final CodCloseDayLineItemRepository codCloseDayLineItemRepository;
    private final CodAgentHandoverLineRepository codAgentHandoverLineRepository;
    private final VendorSettlementAdjustmentRepository vendorSettlementAdjustmentRepository;
    private final OrderClient orderClient;
    private final DeliveryClient deliveryClient;
    private final VendorClient vendorClient;
    private final TownClient townClient;
    private final ServiceInvoiceNumberService serviceInvoiceNumberService;
    private final HubCodCustodyService hubCodCustodyService;
    private final PayeeDisplayNameService payeeDisplayNameService;
    private final SettlementTxnReferenceService settlementTxnReferenceService;

    /** Ids already on a draft, finalized, or paid vendor settlement. Chunked so a long open window stays one scan. */
    public Set<UUID> settledSubOrderIds(Collection<UUID> subOrderIds) {
        if (subOrderIds == null || subOrderIds.isEmpty()) {
            return Set.of();
        }
        List<UUID> ids = subOrderIds.stream().filter(Objects::nonNull).distinct().toList();
        Set<UUID> settled = new HashSet<>();
        for (int i = 0; i < ids.size(); i += 400) {
            List<UUID> chunk = ids.subList(i, Math.min(i + 400, ids.size()));
            settled.addAll(settlementLineItemRepository.findSettledSubOrderIds(chunk, BLOCKING_STATUSES));
        }
        return settled;
    }

    public Set<UUID> settledRiderPassThroughSubOrderIds(Collection<UUID> subOrderIds) {
        if (subOrderIds == null || subOrderIds.isEmpty()) {
            return Set.of();
        }
        List<UUID> ids = subOrderIds.stream().filter(Objects::nonNull).distinct().toList();
        Set<UUID> settled = new HashSet<>();
        for (int i = 0; i < ids.size(); i += 400) {
            List<UUID> chunk = ids.subList(i, Math.min(i + 400, ids.size()));
            settled.addAll(settlementLineItemRepository.findRiderPassThroughSettledSubOrderIds(chunk, BLOCKING_STATUSES));
        }
        return settled;
    }

    /** Order lookup stays outside a DB transaction so a slow call cannot pin the pool. */
    public SettlementCandidateView listCandidates(UUID townId, UUID vendorId, LocalDate from, LocalDate to) {
        var candidates = orderClient.getSettlementCandidates(vendorId, townId, from, to);
        List<UUID> ids = candidates.items() == null ? List.of()
                : candidates.items().stream().map(SettlementCandidateItem::subOrderId).toList();
        Set<UUID> settled = ids.isEmpty() ? Set.of()
                : new HashSet<>(settlementLineItemRepository.findSettledSubOrderIds(ids, BLOCKING_STATUSES));
        Set<UUID> riderSettled = ids.isEmpty() ? Set.of() : settledRiderPassThroughSubOrderIds(ids);

        List<SettlementCandidateItem> rawItems =
                candidates.items() == null ? List.of() : candidates.items();
        List<UUID> codOrderIds = rawItems.stream()
                .filter(item -> isCod(item.paymentMethod()))
                .map(SettlementCandidateItem::orderId)
                .filter(Objects::nonNull)
                .distinct()
                .toList();
        Set<UUID> codRemittedOrderIds = codOrderIds.isEmpty()
                ? Set.of()
                : new HashSet<>(codCloseDayLineItemRepository.findClosedOrderIds(codOrderIds));
        Set<UUID> withCompany = hubCodCustodyService.ordersAlreadyWithCompany(codOrderIds);
        Map<UUID, CodAgentHandover> handoverByOrder = loadLatestHandovers(codOrderIds);

        Map<UUID, AgentRef> deliveringAgentByOrder = resolveDeliveringAgents(
                rawItems, codRemittedOrderIds, withCompany, handoverByOrder, vendorId);

        List<SettlementCandidateView.Item> items = rawItems.stream()
                .map(item -> {
                    boolean cod = isCod(item.paymentMethod());
                    String codLocation = null;
                    Boolean remittedHub = null;
                    if (cod) {
                        codLocation = resolveCodCashLocation(
                                item.orderId(), codRemittedOrderIds, withCompany, handoverByOrder);
                        remittedHub = "AT_HUB".equals(codLocation);
                        if (item.vendorAgentDelivery() && !"AT_HUB".equals(codLocation)) {
                            remittedHub = false;
                        }
                    }
                    AgentRef agent = "WITH_AGENT".equals(codLocation)
                            ? deliveringAgentByOrder.get(item.orderId())
                            : null;
                    return SettlementCandidateView.Item.builder()
                            .subOrderId(item.subOrderId())
                            .orderId(item.orderId())
                            .orderNumber(item.orderNumber())
                            .subOrderNumber(item.subOrderNumber())
                            .placedAt(item.placedAt())
                            .deliveredAt(item.deliveredAt())
                            .status(item.status())
                            .paymentStatus(item.paymentStatus())
                            .paymentMethod(item.paymentMethod())
                            .vendorAgentDelivery(item.vendorAgentDelivery())
                            .codRemittedToHub(remittedHub)
                            .codCashLocation(codLocation)
                            .codDeliveringAgentId(agent != null ? agent.agentId() : null)
                            .codDeliveringAgentName(agent != null ? agent.name() : null)
                            .codDeliveringAgentPhone(agent != null ? agent.phone() : null)
                            .subtotal(item.subtotal())
                            .pieceCount(com.hyperlocalmart.payment.settlement.SettlementPieceCount.forOrderItem(item))
                            .platformFee(item.platformFee())
                            .codFee(item.codFee())
                            .membershipFee(item.membershipFee())
                            .parlourPaymentFee(item.parlourPaymentFee())
                            .onlineRemittanceAmount(item.onlineRemittanceAmount())
                            .storeCreditApplied(item.storeCreditApplied())
                            .shopRiderPayAmount(item.shopRiderPayAmount())
                            .buyerDeliveryFee(item.buyerDeliveryFee())
                            .buyerPayableTotal(item.buyerPayableTotal())
                            .labourCommissionAmount(item.labourCommissionAmount())
                            .alreadySettled(settled.contains(item.subOrderId()))
                            .riderPassThroughSettled(riderSettled.contains(item.subOrderId()))
                            .build();
                })
                .toList();

        List<VendorSettlementAdjustment> pendingAdjustments =
                vendorSettlementAdjustmentRepository.findByVendorIdAndTownIdAndStatusOrderByCreatedAtAsc(
                        vendorId, townId, VendorSettlementAdjustmentStatus.PENDING);
        BigDecimal pendingClaimChargebacks = pendingAdjustments.stream()
                .map(VendorSettlementAdjustment::getAmount)
                .filter(Objects::nonNull)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        List<SettlementCandidateView.PendingClaim> pendingClaims = pendingAdjustments.stream()
                .map(adj -> SettlementCandidateView.PendingClaim.builder()
                        .claimId(adj.getClaimId())
                        .orderNumber(adj.getOrderNumber())
                        .amount(adj.getAmount())
                        .reason(adj.getReason())
                        .build())
                .toList();

        return SettlementCandidateView.builder()
                .vendorId(vendorId)
                .townId(townId)
                .from(from.toString())
                .to(to.toString())
                .pendingClaimChargebacks(pendingClaimChargebacks)
                .pendingClaimCount(pendingAdjustments.size())
                .pendingClaims(pendingClaims)
                .items(items)
                .build();
    }

    @Transactional
    public SettlementResponse create(UUID actorId, CreateSettlementRequest request) {
        requireVendorPayeeId(request.getVendorId());
        if (request.getPeriodEnd().isBefore(request.getPeriodStart())) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "periodEnd must be on or after periodStart");
        }
        SettlementDirection direction = request.getDirection() == null
                ? SettlementDirection.PAYOUT
                : request.getDirection();
        boolean collection = direction == SettlementDirection.COLLECTION;
        VendorPayoutScope payoutScope = request.getVendorPayoutScope() == null
                ? VendorPayoutScope.GOODS
                : request.getVendorPayoutScope();
        if (collection && payoutScope == VendorPayoutScope.DELIVERY_PARTNER) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR,
                    "Delivery-partner pass-through is only a KoyaKart payout to the shop");
        }
        if (!collection && payoutScope == VendorPayoutScope.DELIVERY_PARTNER) {
            return createDeliveryPartnerPassThrough(actorId, request);
        }
        List<UUID> requestedIds = request.getSubOrderIds() == null
                ? List.of()
                : request.getSubOrderIds().stream().filter(Objects::nonNull).distinct().toList();
        if (!collection && requestedIds.isEmpty()) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR,
                    "Select at least one bag to pay the vendor");
        }

        List<SettlementCandidateItem> resolved = requestedIds.isEmpty()
                ? List.of()
                : orderClient.resolveSettlementSubOrders(request.getVendorId(), requestedIds);
        if (resolved.size() != requestedIds.size()) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR,
                    "One or more orders are not eligible — only delivered bags can be settled");
        }

        if (!requestedIds.isEmpty()) {
            Set<UUID> already = new HashSet<>(
                    settlementLineItemRepository.findSettledSubOrderIds(requestedIds, BLOCKING_STATUSES));
            if (!already.isEmpty()) {
                throw new BusinessException(ErrorCode.CONFLICT,
                        "Some orders are already included in a settlement: " + already.size());
            }
        }

        Map<UUID, String> cashByOrder = cashLocationsFor(resolved);
        for (SettlementCandidateItem item : resolved) {
            boolean shopHolds = vendorHoldsBuyerCash(
                    item.vendorAgentDelivery(),
                    item.paymentMethod(),
                    cashByOrder.get(item.orderId()));
            if (!collection && shopHolds) {
                throw new BusinessException(ErrorCode.VALIDATION_ERROR,
                        "Bag " + item.orderNumber()
                                + " already holds COD at the shop. Collect fees on Vendor pays KoyaKart — do not pay GMV.");
            }
            if (collection && !shopHolds) {
                throw new BusinessException(ErrorCode.VALIDATION_ERROR,
                        "Bag " + item.orderNumber()
                                + " is online or cash is at hub. Pay the vendor on KoyaKart pays vendor.");
            }
        }

        BigDecimal gross = resolved.stream()
                .map(item -> collection ? vendorSettlementGross(item) : vendorPayoutGross(item))
                .reduce(BigDecimal.ZERO, BigDecimal::add)
                .setScale(2, RoundingMode.HALF_UP);

        List<VendorClient.OrderLine> orderLines = resolved.stream()
                .filter(item -> !isHomeServiceOrder(item.orderNumber()))
                .map(item -> new VendorClient.OrderLine(
                        item.subtotal() == null ? BigDecimal.ZERO : item.subtotal(),
                        item.placedAt(),
                        com.hyperlocalmart.payment.settlement.SettlementPieceCount.forOrderItem(item)))
                .toList();
        VendorClient.CommercialTermsQuote feeQuote = vendorClient.quoteCommercialTerms(
                request.getVendorId(),
                request.getPeriodStart(),
                request.getPeriodEnd(),
                orderLines,
                false,
                collection);
        BigDecimal labourCommission = collection
                ? resolved.stream()
                .filter(item -> isHomeServiceOrder(item.orderNumber()))
                .map(item -> nz(item.labourCommissionAmount()))
                .reduce(BigDecimal.ZERO, BigDecimal::add)
                .setScale(2, RoundingMode.HALF_UP)
                : BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        BigDecimal commission = (feeQuote.totalFeeAmount() == null
                ? BigDecimal.ZERO
                : feeQuote.totalFeeAmount().setScale(2, RoundingMode.HALF_UP))
                .add(labourCommission)
                .setScale(2, RoundingMode.HALF_UP);
        if (commission.compareTo(BigDecimal.ZERO) < 0) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Billing fees cannot be negative");
        }
        if (!collection && commission.compareTo(gross) > 0) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR,
                    "Billing fees (₹" + commission.toPlainString()
                            + ") are invalid for gross ₹" + gross.toPlainString());
        }

        List<VendorSettlementAdjustment> pendingAdjustments = collection
                ? List.of()
                : vendorSettlementAdjustmentRepository.findByVendorIdAndTownIdAndStatusOrderByCreatedAtAsc(
                        request.getVendorId(), request.getTownId(), VendorSettlementAdjustmentStatus.PENDING);
        BigDecimal claimChargebacks = pendingAdjustments.stream()
                .map(VendorSettlementAdjustment::getAmount)
                .filter(Objects::nonNull)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal otherCharges = request.getOtherChargesAmount() == null
                ? BigDecimal.ZERO
                : request.getOtherChargesAmount().setScale(2, RoundingMode.HALF_UP);
        if (otherCharges.compareTo(BigDecimal.ZERO) < 0) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Other charges cannot be negative");
        }
        if (otherCharges.compareTo(BigDecimal.ZERO) > 0
                && (request.getOtherChargesReason() == null || request.getOtherChargesReason().isBlank())) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR,
                    "Reason is required when adding a penalty or other charge");
        }

        BigDecimal platformFees = collection
                ? resolved.stream()
                .map(item -> item.platformFee() == null ? BigDecimal.ZERO : item.platformFee())
                .reduce(BigDecimal.ZERO, BigDecimal::add)
                .setScale(2, RoundingMode.HALF_UP)
                : BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        if (platformFees.signum() < 0) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Platform fee cannot be negative");
        }
        BigDecimal codFees = collection
                ? resolved.stream()
                .map(item -> item.codFee() == null ? BigDecimal.ZERO : item.codFee())
                .reduce(BigDecimal.ZERO, BigDecimal::add)
                .setScale(2, RoundingMode.HALF_UP)
                : BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        if (codFees.signum() < 0) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "COD charge cannot be negative");
        }
        BigDecimal membershipFees = collection
                ? resolved.stream()
                .map(item -> item.membershipFee() == null ? BigDecimal.ZERO : item.membershipFee())
                .reduce(BigDecimal.ZERO, BigDecimal::add)
                .setScale(2, RoundingMode.HALF_UP)
                : BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        if (membershipFees.signum() < 0) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Membership charge cannot be negative");
        }
        BigDecimal parlourFees = collection
                ? resolved.stream()
                .map(item -> item.parlourPaymentFee() == null ? BigDecimal.ZERO : item.parlourPaymentFee())
                .reduce(BigDecimal.ZERO, BigDecimal::add)
                .setScale(2, RoundingMode.HALF_UP)
                : BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        if (parlourFees.signum() < 0) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Parlour booking fee cannot be negative");
        }
        BigDecimal net;
        if (collection) {
            net = commission.add(platformFees).add(codFees).add(membershipFees).add(parlourFees).add(otherCharges);
            if (net.compareTo(BigDecimal.ZERO) <= 0) {
                throw new BusinessException(ErrorCode.VALIDATION_ERROR,
                        "Nothing to collect — no commission, platform fee, or extra charge on this batch. Monthly subscription is billed on the Subscription tab.");
            }
        } else {
            BigDecimal retainedFromRemittance = resolved.stream()
                    .map(SettlementService::vendorPayoutBuyerPassThrough)
                    .reduce(BigDecimal.ZERO, BigDecimal::add);
            net = gross.subtract(commission)
                    .subtract(retainedFromRemittance)
                    .subtract(claimChargebacks)
                    .subtract(otherCharges);
            if (net.compareTo(BigDecimal.ZERO) < 0) {
                throw new BusinessException(ErrorCode.VALIDATION_ERROR,
                        "Deductions (claims ₹" + claimChargebacks.toPlainString()
                                + " + other ₹" + otherCharges.toPlainString()
                                + " + fees ₹" + commission.toPlainString()
                                + " + app pass-through ₹" + retainedFromRemittance.toPlainString()
                                + ") exceed gross ₹" + gross.toPlainString()
                                + ". Lower charges or include more orders.");
            }
        }

        Settlement settlement = Settlement.builder()
                .townId(request.getTownId())
                .payeeType(SettlementPayeeType.VENDOR)
                .direction(direction)
                .payeeId(request.getVendorId())
                .payeeName(request.getVendorName())
                .periodStart(request.getPeriodStart())
                .periodEnd(request.getPeriodEnd())
                .periodType(request.getPeriodType() == null
                        ? SettlementPeriodType.CUSTOM : request.getPeriodType())
                .grossAmount(gross)
                .commissionAmount(collection
                        ? commission.add(platformFees).add(codFees).add(membershipFees).add(parlourFees)
                        : commission)
                .netAmount(net)
                .status(SettlementStatus.DRAFT)
                .build();
        settlement.setCreatedBy(actorId);
        settlement.setUpdatedBy(actorId);

        for (SettlementCandidateItem item : resolved) {
            SettlementLineItem line = SettlementLineItem.builder()
                    .settlement(settlement)
                    .orderId(item.orderId())
                    .subOrderId(item.subOrderId())
                    .orderNumber(item.orderNumber())
                    .subOrderNumber(item.subOrderNumber())
                    .lineType("ORDER")
                    .amount(item.subtotal())
                    .description(collection
                            ? "Shop-held COD — bag closed, cash stayed at vendor"
                            : "Vendor sub-order payout")
                    .build();
            line.setCreatedBy(actorId);
            line.setUpdatedBy(actorId);
            settlement.getLineItems().add(line);
        }

        if (collection && commission.compareTo(BigDecimal.ZERO) > 0) {
            SettlementLineItem feeLine = SettlementLineItem.builder()
                    .settlement(settlement)
                    .orderId(null)
                    .subOrderId(null)
                    .orderNumber(null)
                    .subOrderNumber(null)
                    .lineType("COMMISSION")
                    .amount(commission)
                    .description(feeQuote.subscriptionIncluded()
                            ? "Commission / monthly fee collected from vendor"
                            : "Commission collected from vendor")
                    .build();
            feeLine.setCreatedBy(actorId);
            feeLine.setUpdatedBy(actorId);
            settlement.getLineItems().add(feeLine);
        }

        if (collection && platformFees.signum() > 0) {
            SettlementLineItem platformLine = SettlementLineItem.builder()
                    .settlement(settlement)
                    .lineType("PLATFORM_FEE")
                    .amount(platformFees)
                    .description("Platform fee collected from shop-held cash")
                    .build();
            platformLine.setCreatedBy(actorId);
            platformLine.setUpdatedBy(actorId);
            settlement.getLineItems().add(platformLine);
        }

        if (collection && codFees.signum() > 0) {
            SettlementLineItem codLine = SettlementLineItem.builder()
                    .settlement(settlement)
                    .lineType("COD_FEE")
                    .amount(codFees)
                    .description("COD charge collected from shop-held cash")
                    .build();
            codLine.setCreatedBy(actorId);
            codLine.setUpdatedBy(actorId);
            settlement.getLineItems().add(codLine);
        }

        if (collection && membershipFees.signum() > 0) {
            SettlementLineItem membershipLine = SettlementLineItem.builder()
                    .settlement(settlement)
                    .lineType("MEMBERSHIP_FEE")
                    .amount(membershipFees)
                    .description("Buyer membership / delivery plan collected from shop-held cash")
                    .build();
            membershipLine.setCreatedBy(actorId);
            membershipLine.setUpdatedBy(actorId);
            settlement.getLineItems().add(membershipLine);
        }

        if (collection && parlourFees.signum() > 0) {
            SettlementLineItem parlourLine = SettlementLineItem.builder()
                    .settlement(settlement)
                    .lineType("PARLOUR_FEE")
                    .amount(parlourFees)
                    .description("Pay-at-parlour booking fee collected from shop-held cash")
                    .build();
            parlourLine.setCreatedBy(actorId);
            parlourLine.setUpdatedBy(actorId);
            settlement.getLineItems().add(parlourLine);
        }

        for (VendorSettlementAdjustment adj : pendingAdjustments) {
            SettlementLineItem line = SettlementLineItem.builder()
                    .settlement(settlement)
                    .orderId(adj.getOrderId())
                    .subOrderId(adj.getSubOrderId())
                    .orderNumber(null)
                    .subOrderNumber(null)
                    .lineType("ADJUSTMENT")
                    .amount(adj.getAmount().negate())
                    .description(adj.getReason() != null && !adj.getReason().isBlank()
                            ? adj.getReason()
                            : "Claim chargeback — buyer credited")
                    .build();
            line.setCreatedBy(actorId);
            line.setUpdatedBy(actorId);
            settlement.getLineItems().add(line);
        }

        if (otherCharges.compareTo(BigDecimal.ZERO) > 0) {
            String reason = request.getOtherChargesReason().trim();
            UUID penaltyOrderId = request.getCancellationPenaltyOrderId();
            if (penaltyOrderId != null) {
                if (settlementLineItemRepository.existsCancellationPenaltyForOrder(penaltyOrderId)) {
                    throw new BusinessException(ErrorCode.CONFLICT,
                            "A cancellation penalty was already sent for this order");
                }
            }
            String lineType = penaltyOrderId != null ? "CANCELLATION_PENALTY" : "OTHER_CHARGE";
            SettlementLineItem line = SettlementLineItem.builder()
                    .settlement(settlement)
                    .orderId(penaltyOrderId)
                    .subOrderId(null)
                    .orderNumber(null)
                    .subOrderNumber(null)
                    .lineType(lineType)
                    .amount(collection ? otherCharges : otherCharges.negate())
                    .description(reason)
                    .build();
            line.setCreatedBy(actorId);
            line.setUpdatedBy(actorId);
            settlement.getLineItems().add(line);
        }

        boolean billSent = false;
        if (request.isMarkPaid()) {
            applyPaid(settlement, actorId, request.getPayoutMethod(), request.getTransactionReference(),
                    request.getTransactionNotes(), request.getPaidAt());
        } else if (collection && request.isSendBill()) {
            Instant now = Instant.now();
            settlement.setStatus(SettlementStatus.FINALIZED);
            settlement.setBillSentAt(now);
            settlement.setServiceInvoiceNumber(serviceInvoiceNumberService.allocate(now));
            billSent = true;
        }

        Settlement saved = settlementRepository.save(settlement);
        for (VendorSettlementAdjustment adj : pendingAdjustments) {
            adj.setStatus(VendorSettlementAdjustmentStatus.APPLIED);
            adj.setAppliedSettlementId(saved.getId());
            adj.setUpdatedAt(java.time.Instant.now());
        }
        if (!pendingAdjustments.isEmpty()) {
            vendorSettlementAdjustmentRepository.saveAll(pendingAdjustments);
        }
        String payeeLabel = saved.getPayeeName() == null ? "" : saved.getPayeeName();
        townClient.appendAdminAudit(
                "settlements",
                billSent ? "VENDOR_BILL_SENT" : collection ? "VENDOR_COLLECTION" : "VENDOR_PAYOUT",
                billSent
                        ? "Bill sent to vendor " + payeeLabel + " ₹" + saved.getNetAmount()
                        : collection
                        ? "Collected from vendor " + payeeLabel + " ₹" + saved.getNetAmount()
                        : "Paid vendor " + payeeLabel + " ₹" + saved.getNetAmount(),
                actorId,
                saved.getTownId(),
                saved.getId());
        if (request.isMarkPaid() && saved.getStatus() == SettlementStatus.PAID) {
            auditTxnRefReuse(actorId, saved);
        }
        return toResponse(saved);
    }

    private SettlementResponse createDeliveryPartnerPassThrough(UUID actorId, CreateSettlementRequest request) {
        List<UUID> requestedIds = request.getSubOrderIds() == null
                ? List.of()
                : request.getSubOrderIds().stream().filter(Objects::nonNull).distinct().toList();
        if (requestedIds.isEmpty()) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR,
                    "Select at least one vendor-agent bag for delivery-partner pass-through");
        }
        List<SettlementCandidateItem> resolved =
                orderClient.resolveSettlementSubOrders(request.getVendorId(), requestedIds);
        if (resolved.size() != requestedIds.size()) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR,
                    "One or more bags are not eligible for delivery-partner payout");
        }
        Set<UUID> riderSettled = new HashSet<>(
                settlementLineItemRepository.findRiderPassThroughSettledSubOrderIds(requestedIds, BLOCKING_STATUSES));
        if (!riderSettled.isEmpty()) {
            throw new BusinessException(ErrorCode.CONFLICT,
                    "Rider pass-through already paid for some bags: " + riderSettled.size());
        }
        Map<UUID, String> cashByOrder = cashLocationsFor(resolved);
        BigDecimal gross = BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        for (SettlementCandidateItem item : resolved) {
            if (!item.vendorAgentDelivery()) {
                throw new BusinessException(ErrorCode.VALIDATION_ERROR,
                        "Bag " + item.orderNumber() + " is not a vendor-agent delivery");
            }
            boolean shopHolds = vendorHoldsBuyerCash(
                    item.vendorAgentDelivery(), item.paymentMethod(), cashByOrder.get(item.orderId()));
            if (shopHolds) {
                throw new BusinessException(ErrorCode.VALIDATION_ERROR,
                        "Bag " + item.orderNumber()
                                + " is shop-held COD — pay the rider in cash; no KoyaKart pass-through.");
            }
            BigDecimal rider = riderPassThroughAmount(item);
            if (rider.signum() <= 0) {
                throw new BusinessException(ErrorCode.VALIDATION_ERROR,
                        "Bag " + item.orderNumber() + " has no rider pass-through amount");
            }
            gross = gross.add(rider);
        }
        Settlement settlement = Settlement.builder()
                .townId(request.getTownId())
                .payeeType(SettlementPayeeType.VENDOR)
                .direction(SettlementDirection.PAYOUT)
                .payeeId(request.getVendorId())
                .payeeName(request.getVendorName())
                .periodStart(request.getPeriodStart())
                .periodEnd(request.getPeriodEnd())
                .periodType(request.getPeriodType() == null
                        ? SettlementPeriodType.CUSTOM : request.getPeriodType())
                .grossAmount(gross)
                .commissionAmount(BigDecimal.ZERO)
                .netAmount(gross)
                .status(SettlementStatus.DRAFT)
                .build();
        settlement.setCreatedBy(actorId);
        settlement.setUpdatedBy(actorId);
        for (SettlementCandidateItem item : resolved) {
            BigDecimal rider = riderPassThroughAmount(item);
            SettlementLineItem line = SettlementLineItem.builder()
                    .settlement(settlement)
                    .orderId(item.orderId())
                    .subOrderId(item.subOrderId())
                    .orderNumber(item.orderNumber())
                    .subOrderNumber(item.subOrderNumber())
                    .lineType("VENDOR_AGENT_RIDER")
                    .amount(rider)
                    .description("Delivery partner pass-through — shop pays rider")
                    .build();
            line.setCreatedBy(actorId);
            line.setUpdatedBy(actorId);
            settlement.getLineItems().add(line);
        }
        if (request.isMarkPaid()) {
            applyPaid(settlement, actorId, request.getPayoutMethod(), request.getTransactionReference(),
                    request.getTransactionNotes(), request.getPaidAt());
        }
        Settlement saved = settlementRepository.save(settlement);
        String payeeLabel = saved.getPayeeName() == null ? "" : saved.getPayeeName();
        townClient.appendAdminAudit(
                "settlements",
                "VENDOR_DELIVERY_PARTNER_PAYOUT",
                "Paid shop delivery partner pass-through " + payeeLabel + " ₹" + saved.getNetAmount(),
                actorId,
                saved.getTownId(),
                saved.getId());
        if (request.isMarkPaid()) {
            auditTxnRefReuse(actorId, saved);
        }
        return toResponse(saved);
    }

    private static BigDecimal riderPassThroughAmount(SettlementCandidateItem item) {
        if (item.shopRiderPayAmount() == null) {
            return BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        }
        return item.shopRiderPayAmount().max(BigDecimal.ZERO).setScale(2, RoundingMode.HALF_UP);
    }

    @Transactional
    public SettlementResponse markPaid(UUID actorId, UUID settlementId, MarkSettlementPaidRequest request) {
        Settlement settlement = settlementRepository.findDetailedById(settlementId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Settlement not found"));
        if (settlement.getStatus() == SettlementStatus.PAID) {
            throw new BusinessException(ErrorCode.CONFLICT, "Settlement is already paid");
        }
        if (settlement.getPayeeType() == SettlementPayeeType.VENDOR
                && settlement.getDirection() == SettlementDirection.PAYOUT) {
            requireVendorPayeeId(settlement.getPayeeId());
        } else if (settlement.getPayeeType() == SettlementPayeeType.AGENT
                && settlement.getDirection() == SettlementDirection.PAYOUT) {
            requireAgentPayeeId(settlement.getPayeeId());
        }
        applyPaid(settlement, actorId, request.getPayoutMethod(), request.getTransactionReference(),
                request.getTransactionNotes(), request.getPaidAt());
        settlement.setUpdatedBy(actorId);
        Settlement saved = settlementRepository.save(settlement);
        String who = saved.getPayeeName() == null ? "" : saved.getPayeeName();
        boolean collection = saved.getDirection() == SettlementDirection.COLLECTION;
        String auditAction = switch (saved.getPayeeType()) {
            case VENDOR -> collection ? "VENDOR_COLLECTION" : "VENDOR_PAYOUT";
            case HUB -> collection ? "HUB_COLLECTION" : "HUB_PAYOUT";
            case AGENT -> "AGENT_PAYOUT";
            case HIRE_DRIVER -> collection ? "DRIVER_COLLECTION" : "DRIVER_PAYOUT";
            case SERVICE_TECHNICIAN -> "TECHNICIAN_PAYOUT";
        };
        townClient.appendAdminAudit(
                "settlements",
                auditAction,
                (collection ? "Collected from " : "Paid ") + who + " ₹" + saved.getNetAmount()
                        + " · " + saved.getPayoutMethod()
                        + " · ref " + saved.getTransactionReference(),
                actorId,
                saved.getTownId(),
                saved.getId());
        auditTxnRefReuse(actorId, saved);
        return toResponse(saved);
    }

    private void auditTxnRefReuse(UUID actorId, Settlement saved) {
        if (saved.getTransactionReference() == null || saved.getTransactionReference().isBlank()) {
            return;
        }
        var check = settlementTxnReferenceService.uses(saved.getTransactionReference(), saved.getId());
        if (check.getUseCount() <= 0) {
            return;
        }
        String others = check.getUses().stream()
                .map(use -> use.getSettlementId() + " (" + use.getPayoutScopeHint() + ")")
                .limit(8)
                .reduce((a, b) -> a + ", " + b)
                .orElse("");
        townClient.appendAdminAudit(
                "settlements",
                "TXN_REF_REUSE",
                "Txn ref " + saved.getTransactionReference().trim() + " is already on "
                        + check.getUseCount() + " other paid settlement(s): " + others
                        + " — link both settlements in books if one UTR covers multiple payouts.",
                actorId,
                saved.getTownId(),
                saved.getId());
    }

    @Transactional(readOnly = true)
    public List<SettlementResponse> list(
            UUID townId,
            SettlementPayeeType payeeType,
            UUID payeeId,
            SettlementStatus status) {
        return settlementRepository.findFiltered(townId, payeeType, payeeId, status).stream()
                .map(this::toResponse)
                .toList();
    }

    @Transactional(readOnly = true)
    public SettlementResponse get(UUID settlementId) {
        Settlement settlement = settlementRepository.findDetailedById(settlementId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Settlement not found"));
        return toResponse(settlement);
    }

    @Transactional(readOnly = true)
    public SettlementResponse getForVendor(UUID vendorId, UUID settlementId) {
        SettlementResponse response = get(settlementId);
        if (response.getPayeeType() != SettlementPayeeType.VENDOR
                || !response.getPayeeId().equals(vendorId)) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "Settlement does not belong to vendor");
        }
        return response;
    }

    @Transactional
    public SettlementResponse acknowledgeByVendor(UUID actorId, UUID vendorId, UUID settlementId) {
        Settlement settlement = settlementRepository.findDetailedById(settlementId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Settlement not found"));
        if (settlement.getPayeeType() != SettlementPayeeType.VENDOR
                || !settlement.getPayeeId().equals(vendorId)) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "Settlement does not belong to vendor");
        }
        if (settlement.getStatus() != SettlementStatus.PAID) {
            throw new BusinessException(ErrorCode.CONFLICT, "Only paid settlements can be acknowledged");
        }
        if (settlement.getVendorAcknowledgedAt() == null) {
            settlement.setVendorAcknowledgedAt(Instant.now());
            settlement.setVendorAcknowledgedBy(actorId);
            settlement.setVendorNotReceivedAt(null);
            settlement.setVendorNotReceivedNote(null);
            settlement.setUpdatedBy(actorId);
            settlement = settlementRepository.save(settlement);
        }
        return toResponse(settlement);
    }

    @Transactional
    public SettlementResponse reportNotReceived(UUID actorId, UUID vendorId, UUID settlementId, String note) {
        Settlement settlement = loadVendorPayout(vendorId, settlementId);
        if (settlement.getStatus() != SettlementStatus.PAID) {
            throw new BusinessException(ErrorCode.CONFLICT, "Only a paid payout can be marked not received");
        }
        if (settlement.getVendorAcknowledgedAt() != null) {
            throw new BusinessException(ErrorCode.CONFLICT, "You already confirmed this payout");
        }
        String trimmed = requiredPayerNote(note);
        settlement.setVendorNotReceivedAt(Instant.now());
        settlement.setVendorNotReceivedNote(trimmed);
        settlement.setUpdatedBy(actorId);
        Settlement saved = settlementRepository.save(settlement);
        String shop = saved.getPayeeName() == null ? "" : saved.getPayeeName();
        townClient.appendAdminAudit(
                "settlements",
                "VENDOR_NOT_RECEIVED",
                "Vendor not received payout " + shop + " ₹" + saved.getNetAmount()
                        + (trimmed.isEmpty() ? "" : " — " + trimmed),
                actorId,
                saved.getTownId(),
                saved.getId());
        return toResponse(saved);
    }

    /**
     * Removes a mistaken shop payout that reused a delivery-agent UTR (shop Payouts showed “Received” though
     * only the agent was paid). Keeps the agent settlement; deletes this vendor settlement and its lines.
     */
    @Transactional
    public void adminAnnulDuplicateShopPayoutWithAgentUtr(
            UUID actorId, UUID vendorSettlementId, String reason) {
        Settlement vendor = settlementRepository.findDetailedById(vendorSettlementId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Settlement not found"));
        if (vendor.getPayeeType() != SettlementPayeeType.VENDOR
                || vendor.getDirection() != SettlementDirection.PAYOUT) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Only a shop payout can be annulled here");
        }
        if (vendor.getStatus() != SettlementStatus.PAID) {
            throw new BusinessException(ErrorCode.CONFLICT, "Only a paid shop payout can be annulled");
        }
        String ref = vendor.getTransactionReference();
        if (ref == null || ref.isBlank()) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Settlement has no txn ref");
        }
        String norm = SettlementTxnReferenceService.normalize(ref);
        boolean agentShare = settlementRepository.findPaidByNormalizedTxnReference(norm).stream()
                .anyMatch(row -> row.getPayeeType() == SettlementPayeeType.AGENT
                        && row.getDirection() == SettlementDirection.PAYOUT
                        && !row.getId().equals(vendorSettlementId));
        if (!agentShare) {
            throw new BusinessException(
                    ErrorCode.CONFLICT,
                    "No paid delivery-agent settlement shares this UTR — annul only when agent and shop were double-booked");
        }
        String trimmed = reason == null ? "" : reason.trim();
        if (trimmed.isEmpty()) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Reason is required");
        }
        String shop = vendor.getPayeeName() == null ? "" : vendor.getPayeeName();
        UUID townId = vendor.getTownId();
        BigDecimal amount = vendor.getNetAmount();
        settlementRepository.delete(vendor);
        townClient.appendAdminAudit(
                "settlements",
                "VENDOR_PAYOUT_ANNULLED",
                "Annulled duplicate shop payout " + shop + " ₹" + amount + " · agent already paid on UTR "
                        + ref.trim() + " — " + trimmed,
                actorId,
                townId,
                vendorSettlementId);
    }

    /** Admin fixes mode / UTR / note after the vendor says the money did not arrive, then asks them to check again. */
    @Transactional
    public SettlementResponse correctVendorPayout(UUID actorId, UUID settlementId, CorrectVendorPayoutRequest request) {
        Settlement settlement = settlementRepository.findDetailedById(settlementId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Settlement not found"));
        if ((settlement.getPayeeType() != SettlementPayeeType.VENDOR
                && settlement.getPayeeType() != SettlementPayeeType.HUB
                && settlement.getPayeeType() != SettlementPayeeType.AGENT)
                || settlement.getDirection() == SettlementDirection.COLLECTION) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Only a shop, hub, or agent payout can be corrected");
        }
        if (settlement.getStatus() != SettlementStatus.PAID) {
            throw new BusinessException(ErrorCode.CONFLICT, "Mark the payout paid before correcting it");
        }
        if (settlement.getVendorAcknowledgedAt() != null) {
            throw new BusinessException(ErrorCode.CONFLICT, "Vendor already confirmed this payout");
        }
        if (settlement.getVendorNotReceivedAt() == null) {
            throw new BusinessException(ErrorCode.CONFLICT, "Vendor has not reported this payout as missing");
        }
        settlement.setPayoutMethod(request.getPayoutMethod().trim());
        settlement.setTransactionReference(request.getTransactionReference().trim());
        String notes = request.getTransactionNotes() == null ? "" : request.getTransactionNotes().trim();
        settlement.setTransactionNotes(notes.isEmpty() ? null : notes);
        if (request.getPaidAt() != null) {
            settlement.setPaidAt(request.getPaidAt());
        }
        settlement.setVendorNotReceivedAt(null);
        settlement.setVendorNotReceivedNote(null);
        settlement.setAckReminderCount(settlement.getAckReminderCount() + 1);
        settlement.setAckRemindedAt(Instant.now());
        settlement.setUpdatedBy(actorId);
        Settlement saved = settlementRepository.save(settlement);
        String shop = saved.getPayeeName() == null ? "" : saved.getPayeeName();
        townClient.appendAdminAudit(
                "settlements",
                "VENDOR_PAYOUT_CORRECTED",
                "Corrected vendor payout " + shop + " ₹" + saved.getNetAmount()
                        + " · " + saved.getPayoutMethod() + " · ref " + saved.getTransactionReference(),
                actorId,
                saved.getTownId(),
                saved.getId());
        return toResponse(saved);
    }

    /** Paid hub payouts get a bill number before hub or KoyaKart opens the statement. */
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void ensureHubPayoutInvoices(UUID townId, UUID hubId) {
        List<Settlement> rows = settlementRepository.findFiltered(
                townId, SettlementPayeeType.HUB, hubId, SettlementStatus.PAID);
        for (Settlement row : rows) {
            if (row.getDirection() != SettlementDirection.PAYOUT) {
                continue;
            }
            if (row.getServiceInvoiceNumber() != null && !row.getServiceInvoiceNumber().isBlank()) {
                continue;
            }
            row.setServiceInvoiceNumber(serviceInvoiceNumberService.allocate(
                    row.getPaidAt() != null ? row.getPaidAt() : Instant.now()));
        }
    }

    @Transactional
    public SettlementResponse hubPayout(UUID hubId, UUID settlementId) {
        Settlement settlement = loadHubPayout(hubId, settlementId);
        if (settlement.getStatus() == SettlementStatus.PAID
                && (settlement.getServiceInvoiceNumber() == null
                || settlement.getServiceInvoiceNumber().isBlank())) {
            settlement.setServiceInvoiceNumber(serviceInvoiceNumberService.allocate(
                    settlement.getPaidAt() != null ? settlement.getPaidAt() : Instant.now()));
            settlement = settlementRepository.save(settlement);
        }
        return toResponse(settlement);
    }

    @Transactional
    public SettlementResponse acknowledgeByHub(UUID actorId, UUID hubId, UUID settlementId) {
        Settlement settlement = loadHubPayout(hubId, settlementId);
        if (settlement.getStatus() != SettlementStatus.PAID) {
            throw new BusinessException(ErrorCode.CONFLICT, "Only a paid payout can be confirmed");
        }
        if (settlement.getVendorNotReceivedAt() != null) {
            throw new BusinessException(ErrorCode.CONFLICT, "You already told KoyaKart this payout did not arrive");
        }
        if (settlement.getVendorAcknowledgedAt() == null) {
            settlement.setVendorAcknowledgedAt(Instant.now());
            settlement.setVendorAcknowledgedBy(actorId);
            settlement.setVendorNotReceivedAt(null);
            settlement.setVendorNotReceivedNote(null);
            settlement.setUpdatedBy(actorId);
            settlement = settlementRepository.save(settlement);
        }
        return toResponse(settlement);
    }

    @Transactional
    public SettlementResponse reportHubNotReceived(UUID actorId, UUID hubId, UUID settlementId, String note) {
        Settlement settlement = loadHubPayout(hubId, settlementId);
        if (settlement.getStatus() != SettlementStatus.PAID) {
            throw new BusinessException(ErrorCode.CONFLICT, "Only a paid payout can be marked not received");
        }
        if (settlement.getVendorAcknowledgedAt() != null) {
            throw new BusinessException(ErrorCode.CONFLICT, "You already confirmed this payout");
        }
        String trimmed = requiredPayerNote(note);
        settlement.setVendorNotReceivedAt(Instant.now());
        settlement.setVendorNotReceivedNote(trimmed);
        settlement.setUpdatedBy(actorId);
        Settlement saved = settlementRepository.save(settlement);
        String hub = saved.getPayeeName() == null ? "" : saved.getPayeeName();
        townClient.appendAdminAudit(
                "settlements",
                "HUB_NOT_RECEIVED",
                "Hub not received payout " + hub + " ₹" + saved.getNetAmount()
                        + (trimmed.isEmpty() ? "" : " — " + trimmed),
                actorId,
                saved.getTownId(),
                saved.getId());
        return toResponse(saved);
    }

    @Transactional
    public SettlementResponse acknowledgeByAgent(UUID actorId, UUID agentId, UUID settlementId) {
        Settlement settlement = loadAgentPayout(agentId, settlementId);
        if (settlement.getStatus() != SettlementStatus.PAID) {
            throw new BusinessException(ErrorCode.CONFLICT, "Only a paid payout can be confirmed");
        }
        if (settlement.getVendorAcknowledgedAt() == null) {
            settlement.setVendorAcknowledgedAt(Instant.now());
            settlement.setVendorAcknowledgedBy(actorId);
            settlement.setVendorNotReceivedAt(null);
            settlement.setVendorNotReceivedNote(null);
            settlement.setUpdatedBy(actorId);
            settlement = settlementRepository.save(settlement);
        }
        return toResponse(settlement);
    }

    @Transactional
    public SettlementResponse reportAgentNotReceived(UUID actorId, UUID agentId, UUID settlementId, String note) {
        Settlement settlement = loadAgentPayout(agentId, settlementId);
        if (settlement.getStatus() != SettlementStatus.PAID) {
            throw new BusinessException(ErrorCode.CONFLICT, "Only a paid payout can be marked not received");
        }
        if (settlement.getVendorAcknowledgedAt() != null) {
            throw new BusinessException(ErrorCode.CONFLICT, "You already confirmed this payout");
        }
        String trimmed = requiredPayerNote(note);
        settlement.setVendorNotReceivedAt(Instant.now());
        settlement.setVendorNotReceivedNote(trimmed);
        settlement.setUpdatedBy(actorId);
        Settlement saved = settlementRepository.save(settlement);
        String agent = saved.getPayeeName() == null ? "" : saved.getPayeeName();
        townClient.appendAdminAudit(
                "settlements",
                "AGENT_NOT_RECEIVED",
                "Agent not received payout " + agent + " ₹" + saved.getNetAmount()
                        + (trimmed.isEmpty() ? "" : " — " + trimmed),
                actorId,
                saved.getTownId(),
                saved.getId());
        return toResponse(saved);
    }

    private Settlement loadAgentPayout(UUID agentId, UUID settlementId) {
        Settlement settlement = settlementRepository.findDetailedById(settlementId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Settlement not found"));
        if (settlement.getPayeeType() != SettlementPayeeType.AGENT
                || !settlement.getPayeeId().equals(agentId)
                || settlement.getDirection() != SettlementDirection.PAYOUT) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "Settlement does not belong to this agent");
        }
        return settlement;
    }

    private Settlement loadHubPayout(UUID hubId, UUID settlementId) {
        Settlement settlement = settlementRepository.findDetailedById(settlementId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Settlement not found"));
        if (settlement.getPayeeType() != SettlementPayeeType.HUB
                || !settlement.getPayeeId().equals(hubId)
                || settlement.getDirection() != SettlementDirection.PAYOUT) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "Settlement does not belong to this hub");
        }
        return settlement;
    }

    private Settlement loadVendorPayout(UUID vendorId, UUID settlementId) {
        Settlement settlement = settlementRepository.findDetailedById(settlementId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Settlement not found"));
        if (settlement.getPayeeType() != SettlementPayeeType.VENDOR
                || !settlement.getPayeeId().equals(vendorId)
                || settlement.getDirection() == SettlementDirection.COLLECTION) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "Settlement does not belong to vendor");
        }
        return settlement;
    }

    @Transactional
    public SettlementResponse remindVendorAck(UUID actorId, UUID settlementId) {
        Settlement settlement = settlementRepository.findDetailedById(settlementId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Settlement not found"));
        if ((settlement.getPayeeType() != SettlementPayeeType.VENDOR
                && settlement.getPayeeType() != SettlementPayeeType.HUB)
                || settlement.getDirection() == SettlementDirection.COLLECTION) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Only shop or hub payouts need a receipt ack");
        }
        if (settlement.getStatus() != SettlementStatus.PAID) {
            throw new BusinessException(ErrorCode.CONFLICT, "Mark the payout paid before reminding");
        }
        if (settlement.getVendorAcknowledgedAt() != null) {
            throw new BusinessException(ErrorCode.CONFLICT, "Vendor already acknowledged this payout");
        }
        settlement.setAckReminderCount(settlement.getAckReminderCount() + 1);
        settlement.setAckRemindedAt(Instant.now());
        settlement.setUpdatedBy(actorId);
        return toResponse(settlementRepository.save(settlement));
    }

    /** Issue a draft shop-fee collection that was saved without sending the bill yet. */
    @Transactional
    public SettlementResponse sendVendorCollectionBill(UUID actorId, UUID settlementId) {
        Settlement settlement = loadVendorBill(settlementId);
        if (settlement.getPayeeType() != SettlementPayeeType.VENDOR) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Use hub billing for hub collection drafts");
        }
        if (settlement.getLineItems().stream().anyMatch(l -> "SUBSCRIPTION".equals(l.getLineType()))) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Send subscription bills from Accounts or Payouts subscription tab");
        }
        if (settlement.getBillSentAt() != null) {
            throw new BusinessException(ErrorCode.CONFLICT, "This bill was already sent");
        }
        if (settlement.getStatus() == SettlementStatus.PAID) {
            throw new BusinessException(ErrorCode.CONFLICT, "This bill is already paid");
        }
        if (settlement.getNetAmount() == null || settlement.getNetAmount().signum() <= 0) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Nothing to bill on this settlement");
        }
        Instant now = Instant.now();
        settlement.setStatus(SettlementStatus.FINALIZED);
        settlement.setBillSentAt(now);
        if (settlement.getServiceInvoiceNumber() == null || settlement.getServiceInvoiceNumber().isBlank()) {
            settlement.setServiceInvoiceNumber(serviceInvoiceNumberService.allocate(now));
        }
        settlement.setUpdatedBy(actorId);
        Settlement saved = settlementRepository.save(settlement);
        String shop = saved.getPayeeName() == null ? "" : saved.getPayeeName();
        townClient.appendAdminAudit(
                "settlements",
                "VENDOR_BILL_SENT",
                "Bill sent to vendor " + shop + " ₹" + saved.getNetAmount(),
                actorId,
                saved.getTownId(),
                saved.getId());
        return toResponse(saved);
    }

    /** Ask the vendor again to pay a shop-fee bill that was sent and is still unpaid. */
    @Transactional
    public SettlementResponse remindVendorBill(UUID actorId, UUID settlementId) {
        Settlement settlement = loadVendorBill(settlementId);
        if (settlement.getLineItems().stream().anyMatch(l -> "SUBSCRIPTION".equals(l.getLineType()))) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Subscription bills are reminded from the Subscription bill tab");
        }
        if (settlement.getBillSentAt() == null) {
            throw new BusinessException(ErrorCode.CONFLICT, "Send the bill before reminding the vendor");
        }
        if (settlement.getStatus() == SettlementStatus.PAID) {
            throw new BusinessException(ErrorCode.CONFLICT, "This bill is already received");
        }
        if (settlement.getVendorPaidAt() != null) {
            throw new BusinessException(ErrorCode.CONFLICT, "Vendor already sent payment details — confirm or reject them");
        }
        settlement.setAckReminderCount(settlement.getAckReminderCount() + 1);
        settlement.setAckRemindedAt(Instant.now());
        settlement.setUpdatedBy(actorId);
        Settlement saved = settlementRepository.save(settlement);
        String shop = saved.getPayeeName() == null ? "" : saved.getPayeeName();
        townClient.appendAdminAudit(
                "settlements",
                "VENDOR_BILL_REMINDED",
                "Vendor bill reminder " + shop + " ₹" + saved.getNetAmount(),
                actorId,
                saved.getTownId(),
                saved.getId());
        return toResponse(saved);
    }

    @Transactional(readOnly = true)
    public List<SettlementResponse> pendingBillReminders(UUID vendorId) {
        return settlementRepository.findBillRemindersPending(vendorId).stream()
                .filter(s -> s.getLineItems().stream().noneMatch(l -> "SUBSCRIPTION".equals(l.getLineType())))
                .map(this::toResponse)
                .toList();
    }

    private static final java.time.format.DateTimeFormatter YM = java.time.format.DateTimeFormatter.ofPattern("yyyy-MM");

    /**
     * Monthly subscription bills for the last 12 months: one row per month that is due under the vendor's terms
     * or already billed. Order-fee collections never include the subscription.
     * Not transactional: up to 12 vendor-service calls must not pin a DB connection.
     */
    public List<SubscriptionBillView> listSubscriptionBills(UUID vendorId) {
        return listSubscriptionBills(vendorId, true);
    }

    /** Vendors only see bills that were sent, so skip the per-month terms lookup for them. */
    public List<SubscriptionBillView> listSentSubscriptionBills(UUID vendorId) {
        return listSubscriptionBills(vendorId, false);
    }

    private List<SubscriptionBillView> listSubscriptionBills(UUID vendorId, boolean includeUnsent) {
        if (includeUnsent) {
            VendorClient.VendorShopContext shop = vendorClient.getVendorShopContext(vendorId);
            UUID townId = shop == null ? null : shop.townId();
            if (!townClient.acceptingOrders(townId)) {
                includeUnsent = false;
            }
        }
        Map<String, Settlement> billed = new HashMap<>();
        for (Settlement s : settlementRepository.findSubscriptionBills(vendorId)) {
            billed.putIfAbsent(s.getPeriodStart().format(YM), s);
        }
        LocalDate today = LocalDate.now(java.time.ZoneId.of("Asia/Kolkata"));
        List<LocalDate> monthStarts = new ArrayList<>();
        List<Settlement> saved = new ArrayList<>();
        List<LocalDate> unbilledRefs = new ArrayList<>();
        for (int back = 11; back >= 0; back--) {
            LocalDate monthStart = today.withDayOfMonth(1).minusMonths(back);
            monthStarts.add(monthStart);
            Settlement bill = billed.get(monthStart.format(YM));
            saved.add(bill);
            if (bill == null && includeUnsent) {
                LocalDate monthEnd = monthStart.withDayOfMonth(monthStart.lengthOfMonth());
                unbilledRefs.add(monthEnd.isAfter(today) ? today : monthEnd);
            }
        }
        Map<LocalDate, BigDecimal> quoted = includeUnsent ? subscriptionAmounts(vendorId, unbilledRefs) : Map.of();
        List<SubscriptionBillView> out = new ArrayList<>();
        for (int i = 0; i < monthStarts.size(); i++) {
            Settlement bill = saved.get(i);
            if (bill != null) {
                out.add(toSubscriptionView(bill));
                continue;
            }
            if (!includeUnsent) {
                continue;
            }
            LocalDate monthStart = monthStarts.get(i);
            LocalDate monthEnd = monthStart.withDayOfMonth(monthStart.lengthOfMonth());
            LocalDate ref = monthEnd.isAfter(today) ? today : monthEnd;
            BigDecimal amount = quoted.getOrDefault(ref, BigDecimal.ZERO);
            if (amount.compareTo(BigDecimal.ZERO) <= 0) {
                continue;
            }
            out.add(SubscriptionBillView.builder()
                    .month(monthStart.format(YM))
                    .periodStart(monthStart)
                    .periodEnd(monthEnd)
                    .amount(amount.setScale(2, RoundingMode.HALF_UP))
                    .status("NOT_SENT")
                    .build());
        }
        return out;
    }

    /** One vendor call for every open month. Falls back to a call per month if that route is down. */
    private Map<LocalDate, BigDecimal> subscriptionAmounts(UUID vendorId, List<LocalDate> refs) {
        if (refs.isEmpty()) {
            return Map.of();
        }
        try {
            return vendorClient.subscriptionForMonths(vendorId, refs);
        } catch (RuntimeException ex) {
            Map<LocalDate, BigDecimal> fallback = new LinkedHashMap<>();
            for (LocalDate ref : refs) {
                fallback.put(ref, vendorClient.subscriptionForMonth(vendorId, ref.withDayOfMonth(1), ref));
            }
            return fallback;
        }
    }

    private static SubscriptionBillView toSubscriptionView(Settlement bill) {
        String status = bill.getStatus() == SettlementStatus.PAID ? "PAID"
                : bill.getVendorPaidAt() != null ? "PAYMENT_SUBMITTED"
                : bill.getVendorPaymentRejectedAt() != null ? "REJECTED"
                : "SENT";
        return SubscriptionBillView.builder()
                .month(bill.getPeriodStart().format(YM))
                .periodStart(bill.getPeriodStart())
                .periodEnd(bill.getPeriodEnd())
                .amount(bill.getNetAmount())
                .status(status)
                .settlementId(bill.getId())
                .billSentAt(bill.getBillSentAt() != null ? bill.getBillSentAt() : bill.getCreatedAt())
                .vendorPaidAt(bill.getVendorPaidAt())
                .bankPaidOn(bill.getBankPaidOn())
                .vendorPaymentMethod(bill.getVendorPaymentMethod())
                .vendorPaymentReference(bill.getVendorPaymentReference())
                .vendorPaymentNotes(bill.getVendorPaymentNotes())
                .rejectedAt(bill.getVendorPaymentRejectedAt())
                .rejectReason(bill.getVendorPaymentRejectReason())
                .paidAt(bill.getPaidAt())
                .payoutMethod(bill.getPayoutMethod())
                .transactionReference(bill.getTransactionReference())
                .invoiceNumber(bill.getServiceInvoiceNumber())
                .build();
    }

    /** Existing bill for the month, or a new FINALIZED one (not yet saved) when none exists. */
    private Settlement subscriptionBillFor(UUID actorId, UUID townId, UUID vendorId, String vendorName, String month) {
        Settlement existing = settlementRepository.findSubscriptionBills(vendorId).stream()
                .filter(s -> s.getPeriodStart().format(YM).equals(month))
                .findFirst()
                .orElse(null);
        if (existing != null) {
            return existing;
        }
        if (!townClient.acceptingOrders(townId)) {
            throw new BusinessException(ErrorCode.TOWN_DISABLED,
                    "Town is disabled — enable it before issuing a new subscription bill");
        }
        LocalDate monthStart = LocalDate.parse(month + "-01");
        LocalDate monthEnd = monthStart.withDayOfMonth(monthStart.lengthOfMonth());
        LocalDate today = LocalDate.now(java.time.ZoneId.of("Asia/Kolkata"));
        if (monthStart.isAfter(today)) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Cannot bill a future month");
        }
        LocalDate ref = monthEnd.isAfter(today) ? today : monthEnd;
        BigDecimal amount = vendorClient.subscriptionForMonth(vendorId, monthStart, ref)
                .setScale(2, RoundingMode.HALF_UP);
        if (amount.compareTo(BigDecimal.ZERO) <= 0) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR,
                    "No monthly subscription due for " + month + " under this vendor's terms");
        }
        String monthLabel = monthStart.getMonth().getDisplayName(java.time.format.TextStyle.SHORT, Locale.ENGLISH)
                + " " + monthStart.getYear();
        Settlement settlement = Settlement.builder()
                .townId(townId)
                .payeeType(SettlementPayeeType.VENDOR)
                .direction(SettlementDirection.COLLECTION)
                .payeeId(vendorId)
                .payeeName(vendorName)
                .periodStart(monthStart)
                .periodEnd(monthEnd)
                .periodType(SettlementPeriodType.MONTH)
                .grossAmount(BigDecimal.ZERO)
                .commissionAmount(amount)
                .netAmount(amount)
                .status(SettlementStatus.FINALIZED)
                .build();
        settlement.setCreatedBy(actorId);
        settlement.setUpdatedBy(actorId);
        settlement.getLineItems().add(SettlementLineItem.builder()
                .settlement(settlement)
                .lineType("SUBSCRIPTION")
                .amount(amount)
                .description("Monthly subscription · " + monthLabel)
                .build());
        return settlement;
    }

    /** Admin issues the month's bill to the vendor. The KK invoice number is fixed at issue. */
    @Transactional
    public SubscriptionBillView sendSubscriptionBill(UUID actorId, SendSubscriptionBillRequest request) {
        Settlement bill = subscriptionBillFor(actorId, request.getTownId(), request.getVendorId(),
                request.getVendorName(), request.getMonth());
        if (bill.getId() != null) {
            throw new BusinessException(ErrorCode.CONFLICT, "Bill for " + request.getMonth() + " was already sent");
        }
        Instant now = Instant.now();
        bill.setBillSentAt(now);
        bill.setServiceInvoiceNumber(serviceInvoiceNumberService.allocate(now));
        return toSubscriptionView(settlementRepository.save(bill));
    }

    /** Vendor reports they paid a sent bill. Admin confirms it separately. */
    @Transactional
    public SubscriptionBillView submitSubscriptionPayment(
            UUID actorId, UUID vendorId, UUID settlementId, SubscriptionPaymentRequest request) {
        return toSubscriptionView(submitPayment(loadSubscriptionBill(settlementId), actorId, vendorId, request));
    }

    /** Admin could not find the money: send it back to the vendor with a reason. They can pay / resubmit. */
    @Transactional
    public SubscriptionBillView rejectSubscriptionPayment(
            UUID actorId, UUID settlementId, RejectSubscriptionPaymentRequest request) {
        return toSubscriptionView(rejectPayment(loadSubscriptionBill(settlementId), actorId, request));
    }

    /** Admin confirms the money arrived; blank fields use what the vendor submitted. */
    @Transactional
    public SubscriptionBillView confirmSubscriptionPayment(
            UUID actorId, UUID settlementId, SubscriptionPaymentRequest request) {
        return toSubscriptionView(confirmPayment(loadSubscriptionBill(settlementId), actorId, request));
    }

    /** Correct mode, UTR, and the bank-statement date. The vendor ack time stays as they submitted it. */
    @Transactional
    public SubscriptionBillView correctSubscriptionPayment(
            UUID actorId, UUID settlementId, CorrectSubscriptionPaymentRequest request) {
        Settlement bill = loadSubscriptionBill(settlementId);
        if (bill.getStatus() != SettlementStatus.PAID && bill.getVendorPaidAt() == null) {
            throw new BusinessException(ErrorCode.CONFLICT, "Record the vendor payment before correcting the bank date");
        }
        LocalDate bankDay = request.getBankPaidOn();
        if (bankDay.isAfter(LocalDate.now(ZoneId.of("Asia/Kolkata")))) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Bank date cannot be in the future");
        }
        String method = request.getPayoutMethod().trim().toUpperCase(java.util.Locale.ROOT);
        String ref = request.getTransactionReference().trim();
        String notes = request.getTransactionNotes() == null ? null : request.getTransactionNotes().trim();
        bill.setBankPaidOn(bankDay);
        bill.setVendorPaymentMethod(method);
        bill.setVendorPaymentReference(ref);
        bill.setVendorPaymentNotes(notes == null || notes.isEmpty() ? bill.getVendorPaymentNotes() : notes);
        if (bill.getStatus() == SettlementStatus.PAID) {
            bill.setPayoutMethod(method);
            bill.setTransactionReference(ref);
            if (notes != null && !notes.isEmpty()) {
                bill.setTransactionNotes(notes);
            }
        }
        bill.setUpdatedBy(actorId);
        return toSubscriptionView(settlementRepository.save(bill));
    }

    /** Vendor reports payment for any bill they owe KoyaKart (commission on shop cash, extra charges). */
    @Transactional
    public SettlementResponse submitVendorBillPayment(
            UUID actorId, UUID vendorId, UUID settlementId, SubscriptionPaymentRequest request) {
        return toResponse(submitPayment(loadVendorBill(settlementId), actorId, vendorId, request));
    }

    @Transactional(readOnly = true)
    public List<SettlementResponse> pendingDriverBills(UUID driverUserId) {
        return settlementRepository.findDriverTripFeeBills(driverUserId).stream()
                .map(this::toResponse)
                .toList();
    }

    @Transactional(readOnly = true)
    public List<SettlementResponse> paidDriverTripFeeBills(UUID driverUserId) {
        return settlementRepository.findPaidDriverTripFeeBills(driverUserId).stream()
                .map(this::toResponse)
                .toList();
    }

    /** Hire driver reports payment for a Koyakart trip-fee bill. */
    @Transactional
    public SettlementResponse submitDriverBillPayment(
            UUID actorId, UUID driverUserId, UUID settlementId, SubscriptionPaymentRequest request) {
        Settlement bill = loadVendorBill(settlementId);
        if (bill.getPayeeType() != SettlementPayeeType.HIRE_DRIVER) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Not a driver trip fee bill");
        }
        return toResponse(submitPayment(bill, actorId, driverUserId, request));
    }

    @Transactional
    public SettlementResponse rejectVendorBillPayment(
            UUID actorId, UUID settlementId, RejectSubscriptionPaymentRequest request) {
        return toResponse(rejectPayment(loadVendorBill(settlementId), actorId, request));
    }

    @Transactional
    public SettlementResponse confirmVendorBillPayment(
            UUID actorId, UUID settlementId, SubscriptionPaymentRequest request) {
        return toResponse(confirmPayment(loadVendorBill(settlementId), actorId, request));
    }

    private Settlement submitPayment(Settlement bill, UUID actorId, UUID vendorId, SubscriptionPaymentRequest request) {
        if (!bill.getPayeeId().equals(vendorId)) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "Bill does not belong to you");
        }
        if (bill.getStatus() == SettlementStatus.PAID) {
            throw new BusinessException(ErrorCode.CONFLICT, "This bill is already confirmed as paid");
        }
        if (bill.getBillSentAt() == null) {
            throw new BusinessException(ErrorCode.CONFLICT, "KoyaKart has not sent this bill yet");
        }
        String method = request.getPayoutMethod() == null ? "" : request.getPayoutMethod().trim();
        String ref = request.getTransactionReference() == null ? "" : request.getTransactionReference().trim();
        if (method.isBlank() || ref.isBlank()) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Payment mode and UTR / UPI reference are required");
        }
        bill.setVendorPaidAt(Instant.now());
        bill.setVendorPaymentMethod(method.toUpperCase(Locale.ROOT));
        bill.setVendorPaymentReference(ref);
        bill.setVendorPaymentNotes(request.getTransactionNotes() == null ? null : request.getTransactionNotes().trim());
        bill.setVendorPaymentRejectedAt(null);
        bill.setVendorPaymentRejectedBy(null);
        bill.setVendorPaymentRejectReason(null);
        bill.setUpdatedBy(actorId);
        return settlementRepository.save(bill);
    }

    private Settlement rejectPayment(Settlement bill, UUID actorId, RejectSubscriptionPaymentRequest request) {
        if (bill.getStatus() == SettlementStatus.PAID) {
            throw new BusinessException(ErrorCode.CONFLICT, "This bill is already confirmed as paid");
        }
        if (bill.getVendorPaidAt() == null) {
            throw new BusinessException(ErrorCode.CONFLICT, "No vendor payment is waiting for confirmation");
        }
        bill.setVendorPaidAt(null);
        bill.setVendorPaymentRejectedAt(Instant.now());
        bill.setVendorPaymentRejectedBy(actorId);
        bill.setVendorPaymentRejectReason(request.getReason().trim());
        bill.setUpdatedBy(actorId);
        return settlementRepository.save(bill);
    }

    private Settlement confirmPayment(Settlement bill, UUID actorId, SubscriptionPaymentRequest request) {
        if (bill.getStatus() == SettlementStatus.PAID) {
            throw new BusinessException(ErrorCode.CONFLICT, "This bill is already confirmed as paid");
        }
        if (request == null) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Bank statement date is required");
        }
        LocalDate bankDay = request.getBankPaidOn();
        if (bankDay == null) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Bank statement date is required");
        }
        if (bankDay.isAfter(LocalDate.now(ZoneId.of("Asia/Kolkata")))) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Bank date cannot be in the future");
        }
        String method = firstNonBlank(request.getPayoutMethod(), bill.getVendorPaymentMethod());
        String ref = firstNonBlank(request.getTransactionReference(), bill.getVendorPaymentReference());
        String notes = firstNonBlank(request.getTransactionNotes(), bill.getVendorPaymentNotes());
        bill.setBankPaidOn(bankDay);
        applyPaid(bill, actorId, method, ref, notes, null);
        bill.setUpdatedBy(actorId);
        return settlementRepository.save(bill);
    }

    /** Admin records payment directly (vendor paid offline) — sends the bill first if it was never sent. */
    @Transactional
    public SettlementResponse collectSubscriptionBill(UUID actorId, CollectSubscriptionBillRequest request) {
        Settlement bill = subscriptionBillFor(actorId, request.getTownId(), request.getVendorId(),
                request.getVendorName(), request.getMonth());
        if (bill.getStatus() == SettlementStatus.PAID) {
            throw new BusinessException(ErrorCode.CONFLICT, "Subscription for " + request.getMonth() + " is already paid");
        }
        if (bill.getBillSentAt() == null) {
            bill.setBillSentAt(Instant.now());
        }
        LocalDate bankDay = request.getBankPaidOn();
        if (bankDay == null) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Bank statement date is required");
        }
        if (bankDay.isAfter(LocalDate.now(ZoneId.of("Asia/Kolkata")))) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Bank date cannot be in the future");
        }
        bill.setBankPaidOn(bankDay);
        applyPaid(bill, actorId, request.getPayoutMethod(), request.getTransactionReference(),
                request.getTransactionNotes(), null);
        bill.setUpdatedBy(actorId);
        return toResponse(settlementRepository.save(bill));
    }

    private Settlement loadSubscriptionBill(UUID settlementId) {
        Settlement bill = settlementRepository.findDetailedById(settlementId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Bill not found"));
        boolean subscription = bill.getDirection() == SettlementDirection.COLLECTION
                && bill.getLineItems().stream().anyMatch(l -> "SUBSCRIPTION".equals(l.getLineType()));
        if (bill.getPayeeType() != SettlementPayeeType.VENDOR || !subscription) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Not a subscription bill");
        }
        return bill;
    }

    private Settlement loadVendorBill(UUID settlementId) {
        Settlement bill = settlementRepository.findDetailedById(settlementId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Bill not found"));
        if (bill.getDirection() != SettlementDirection.COLLECTION
                || (bill.getPayeeType() != SettlementPayeeType.VENDOR
                && bill.getPayeeType() != SettlementPayeeType.HUB
                && bill.getPayeeType() != SettlementPayeeType.AGENT
                && bill.getPayeeType() != SettlementPayeeType.HIRE_DRIVER)) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Not a payment to KoyaKart");
        }
        return bill;
    }

    private static String firstNonBlank(String a, String b) {
        return a != null && !a.isBlank() ? a.trim() : b;
    }

    /** Paid payouts admin has reminded about that the vendor has not acknowledged yet. */
    @Transactional(readOnly = true)
    public List<SettlementResponse> pendingAckReminders(UUID vendorId) {
        return settlementRepository.findAckRemindersPending(vendorId).stream()
                .map(this::toResponse)
                .toList();
    }

    @Transactional(readOnly = true)
    public VendorOrderPayoutResponse lookupVendorPayouts(UUID vendorId, List<UUID> subOrderIds) {
        List<UUID> ids = subOrderIds.stream().filter(Objects::nonNull).distinct().toList();
        if (ids.isEmpty()) {
            return VendorOrderPayoutResponse.builder().items(List.of()).build();
        }
        List<SettlementLineItem> lines =
                settlementLineItemRepository.findByVendorAndSubOrderIds(vendorId, ids);
        Map<UUID, SettlementLineItem> bySubOrder = lines.stream()
                .collect(Collectors.toMap(SettlementLineItem::getSubOrderId, Function.identity(), (a, b) -> a));

        List<VendorOrderPayoutResponse.Item> items = ids.stream().map(id -> {
            SettlementLineItem line = bySubOrder.get(id);
            if (line == null) {
                return VendorOrderPayoutResponse.Item.builder()
                        .subOrderId(id)
                        .paid(false)
                        .build();
            }
            Settlement s = line.getSettlement();
            boolean paid = s.getStatus() == SettlementStatus.PAID;
            return VendorOrderPayoutResponse.Item.builder()
                    .subOrderId(line.getSubOrderId())
                    .orderId(line.getOrderId())
                    .orderNumber(line.getOrderNumber())
                    .subOrderNumber(line.getSubOrderNumber())
                    .amount(line.getAmount())
                    .paid(paid)
                    .settlementStatus(s.getStatus())
                    .settlementId(s.getId())
                    .paidAt(s.getPaidAt())
                    .payoutMethod(s.getPayoutMethod())
                    .transactionReference(s.getTransactionReference())
                    .transactionNotes(s.getTransactionNotes())
                    .periodStart(s.getPeriodStart() == null ? null : s.getPeriodStart().toString())
                    .periodEnd(s.getPeriodEnd() == null ? null : s.getPeriodEnd().toString())
                    .build();
        }).toList();

        return VendorOrderPayoutResponse.builder().items(items).build();
    }

    /**
     * Per-bag COD custodian for the vendor portal unpaid list.
     * Only returns bags owned by {@code vendorId}.
     */
    public VendorCodCashHolderResponse lookupVendorCashHolders(UUID vendorId, List<UUID> subOrderIds) {
        List<UUID> ids = subOrderIds == null
                ? List.of()
                : subOrderIds.stream().filter(Objects::nonNull).distinct().toList();
        if (ids.isEmpty()) {
            return VendorCodCashHolderResponse.builder().items(List.of()).build();
        }
        List<SettlementCandidateItem> items;
        try {
            items = orderClient.resolveSettlementSubOrders(vendorId, ids);
        } catch (RuntimeException ex) {
            items = List.of();
        }
        Map<UUID, SettlementCandidateItem> bySubOrder = items.stream()
                .collect(Collectors.toMap(SettlementCandidateItem::subOrderId, Function.identity(), (a, b) -> a));

        List<UUID> codOrderIds = items.stream()
                .filter(item -> isCod(item.paymentMethod()))
                .map(SettlementCandidateItem::orderId)
                .filter(Objects::nonNull)
                .distinct()
                .toList();
        Set<UUID> remitted = codOrderIds.isEmpty()
                ? Set.of()
                : new HashSet<>(codCloseDayLineItemRepository.findClosedOrderIds(codOrderIds));
        Set<UUID> withCompany = hubCodCustodyService.ordersAlreadyWithCompany(codOrderIds);
        Map<UUID, CodAgentHandover> handoverByOrder = loadLatestHandovers(codOrderIds);
        Map<UUID, AgentRef> deliveringAgentByOrder = safeDeliveringAgents(
                items, remitted, withCompany, handoverByOrder, vendorId);

        Map<UUID, UUID> orderHubIds = new HashMap<>();
        for (Map.Entry<UUID, CodAgentHandover> entry : handoverByOrder.entrySet()) {
            if (entry.getValue() != null && entry.getValue().getHubId() != null) {
                orderHubIds.put(entry.getKey(), entry.getValue().getHubId());
            }
        }
        for (OrderLegs leg : safeDeliveryLegs(codOrderIds)) {
            if (leg.orderId() != null && leg.hubId() != null) {
                orderHubIds.putIfAbsent(leg.orderId(), leg.hubId());
            }
        }
        Map<UUID, String> hubNames = new HashMap<>();
        for (UUID hubId : new HashSet<>(orderHubIds.values())) {
            String name = safeHubDisplayName(hubId);
            if (name != null && !name.isBlank()) {
                hubNames.put(hubId, name.trim());
            }
        }

        List<VendorCodCashHolderResponse.Item> out = ids.stream()
                .map(subOrderId -> {
                    SettlementCandidateItem item = bySubOrder.get(subOrderId);
                    if (item == null) {
                        return VendorCodCashHolderResponse.Item.builder()
                                .subOrderId(subOrderId)
                                .holderRole("UNKNOWN")
                                .holderLabel("—")
                                .build();
                    }
                    boolean cod = isCod(item.paymentMethod());
                    String location = cod
                            ? resolveCodCashLocation(item.orderId(), remitted, withCompany, handoverByOrder)
                            : "ONLINE";
                    AgentRef agent = "WITH_AGENT".equals(location)
                            ? deliveringAgentByOrder.get(item.orderId())
                            : null;
                    UUID hubId = orderHubIds.get(item.orderId());
                    String hubName = hubId == null ? null : hubNames.get(hubId);
                    VendorCodCashHolderLabels.View view = VendorCodCashHolderLabels.describe(
                            item.paymentMethod(),
                            item.vendorAgentDelivery(),
                            location,
                            agent != null ? agent.name() : null,
                            hubName);
                    return VendorCodCashHolderResponse.Item.builder()
                            .subOrderId(item.subOrderId())
                            .orderId(item.orderId())
                            .paymentMethod(item.paymentMethod())
                            .vendorAgentDelivery(item.vendorAgentDelivery())
                            .codCashLocation(location)
                            .holderRole(view.holderRole())
                            .holderLabel(view.holderLabel())
                            .holderDetail(view.holderDetail())
                            .agentId(agent != null ? agent.agentId() : null)
                            .agentName(agent != null ? agent.name() : null)
                            .agentPhone(agent != null ? agent.phone() : null)
                            .hubId(hubId)
                            .hubName(hubName)
                            .build();
                })
                .toList();
        return VendorCodCashHolderResponse.builder().items(out).build();
    }

    /**
     * Whether each order is already on a vendor settlement, and whether that money has moved.
     * COLLECTION means the shop owes commission. PAYOUT means KoyaKart owes the shop its share.
     */
    @Transactional(readOnly = true)
    public AdminOrderSettlementResponse lookupAdminOrderSettlements(List<UUID> orderIds) {
        List<UUID> ids = orderIds == null
                ? List.of()
                : orderIds.stream().filter(Objects::nonNull).distinct().toList();
        if (ids.isEmpty()) {
            return AdminOrderSettlementResponse.builder().items(List.of()).build();
        }
        Map<UUID, SettlementLineItem> best = new HashMap<>();
        for (SettlementLineItem line : settlementLineItemRepository.findVendorOrderLinesByOrderIds(ids)) {
            if (line.getOrderId() == null || line.getSettlement() == null) {
                continue;
            }
            SettlementLineItem current = best.get(line.getOrderId());
            if (current == null || settlementRank(line) > settlementRank(current)) {
                best.put(line.getOrderId(), line);
            }
        }
        List<AdminOrderSettlementResponse.Item> items = best.values().stream()
                .map(line -> {
                    Settlement settlement = line.getSettlement();
                    return AdminOrderSettlementResponse.Item.builder()
                            .orderId(line.getOrderId())
                            .direction(settlement.getDirection() == null
                                    ? SettlementDirection.PAYOUT : settlement.getDirection())
                            .status(settlement.getStatus())
                            .paid(settlement.getStatus() == SettlementStatus.PAID)
                            .build();
                })
                .toList();
        return AdminOrderSettlementResponse.builder().items(items).build();
    }

    private static int settlementRank(SettlementLineItem line) {
        Settlement settlement = line.getSettlement();
        if (settlement != null && settlement.getStatus() == SettlementStatus.PAID) {
            return 2;
        }
        return 1;
    }

    /** Super-admin orders list: who holds buyer COD cash per order. */
    public VendorCodCashHolderResponse lookupAdminCashHolders(List<UUID> orderIds) {
        List<UUID> ids = orderIds == null
                ? List.of()
                : orderIds.stream().filter(Objects::nonNull).distinct().toList();
        if (ids.isEmpty()) {
            return VendorCodCashHolderResponse.builder().items(List.of()).build();
        }
        List<OrderClient.CashHolderContext> contexts;
        try {
            contexts = orderClient.resolveCashHolderContext(ids);
        } catch (RuntimeException ex) {
            contexts = List.of();
        }
        List<SettlementCandidateItem> pseudo = contexts.stream()
                .map(ctx -> new SettlementCandidateItem(
                        null,
                        ctx.orderId(),
                        null,
                        null,
                        null,
                        null,
                        null,
                        ctx.paymentMethod(),
                        ctx.vendorAgentDelivery(),
                        BigDecimal.ZERO,
                        null,
                        null,
                        null,
                        null,
                        null,
                        null,
                        null,
                        null,
                        null,
                        null,
                        null,
                        null))
                .toList();

        List<UUID> codOrderIds = pseudo.stream()
                .filter(item -> isCod(item.paymentMethod()))
                .map(SettlementCandidateItem::orderId)
                .filter(Objects::nonNull)
                .distinct()
                .toList();
        Set<UUID> remitted = codOrderIds.isEmpty()
                ? Set.of()
                : new HashSet<>(codCloseDayLineItemRepository.findClosedOrderIds(codOrderIds));
        Set<UUID> withCompany = hubCodCustodyService.ordersAlreadyWithCompany(codOrderIds);
        Map<UUID, CodAgentHandover> handoverByOrder = loadLatestHandovers(codOrderIds);

        Map<UUID, UUID> orderVendorIds = new HashMap<>();
        for (OrderClient.CashHolderContext ctx : contexts) {
            if (ctx.orderId() != null && ctx.vendorId() != null) {
                orderVendorIds.put(ctx.orderId(), ctx.vendorId());
            }
        }
        Map<UUID, List<SettlementCandidateItem>> withAgentByVendor = new HashMap<>();
        List<SettlementCandidateItem> withAgentNoVendor = new ArrayList<>();
        for (SettlementCandidateItem item : pseudo) {
            if (!isCod(item.paymentMethod()) || item.orderId() == null) {
                continue;
            }
            if (!"WITH_AGENT".equals(resolveCodCashLocation(
                    item.orderId(), remitted, withCompany, handoverByOrder))) {
                continue;
            }
            UUID vendorId = orderVendorIds.get(item.orderId());
            if (vendorId == null) {
                withAgentNoVendor.add(item);
            } else {
                withAgentByVendor.computeIfAbsent(vendorId, ignored -> new ArrayList<>()).add(item);
            }
        }
        Map<UUID, AgentRef> deliveringAgentByOrder = new HashMap<>();
        for (Map.Entry<UUID, List<SettlementCandidateItem>> entry : withAgentByVendor.entrySet()) {
            deliveringAgentByOrder.putAll(safeDeliveringAgents(
                    entry.getValue(), remitted, withCompany, handoverByOrder, entry.getKey()));
        }
        if (!withAgentNoVendor.isEmpty()) {
            deliveringAgentByOrder.putAll(safeDeliveringAgents(
                    withAgentNoVendor, remitted, withCompany, handoverByOrder, null));
        }

        Map<UUID, UUID> orderHubIds = new HashMap<>();
        for (Map.Entry<UUID, CodAgentHandover> entry : handoverByOrder.entrySet()) {
            if (entry.getValue() != null && entry.getValue().getHubId() != null) {
                orderHubIds.put(entry.getKey(), entry.getValue().getHubId());
            }
        }
        for (OrderLegs leg : safeDeliveryLegs(codOrderIds)) {
            if (leg.orderId() != null && leg.hubId() != null) {
                orderHubIds.putIfAbsent(leg.orderId(), leg.hubId());
            }
        }
        Map<UUID, String> hubNames = new HashMap<>();
        for (UUID hubId : new HashSet<>(orderHubIds.values())) {
            String name = safeHubDisplayName(hubId);
            if (name != null && !name.isBlank()) {
                hubNames.put(hubId, name.trim());
            }
        }

        List<VendorCodCashHolderResponse.Item> out = contexts.stream()
                .map(ctx -> {
                    if (ctx.orderId() == null) {
                        return null;
                    }
                    boolean cod = isCod(ctx.paymentMethod());
                    String location = cod
                            ? resolveCodCashLocation(ctx.orderId(), remitted, withCompany, handoverByOrder)
                            : "ONLINE";
                    AgentRef agent = "WITH_AGENT".equals(location)
                            ? deliveringAgentByOrder.get(ctx.orderId())
                            : null;
                    UUID hubId = orderHubIds.get(ctx.orderId());
                    String hubName = hubId == null ? null : hubNames.get(hubId);
                    VendorCodCashHolderLabels.View view = VendorCodCashHolderLabels.describe(
                            ctx.paymentMethod(),
                            ctx.vendorAgentDelivery(),
                            location,
                            agent != null ? agent.name() : null,
                            hubName);
                    return VendorCodCashHolderResponse.Item.builder()
                            .subOrderId(null)
                            .orderId(ctx.orderId())
                            .paymentMethod(ctx.paymentMethod())
                            .vendorAgentDelivery(ctx.vendorAgentDelivery())
                            .codCashLocation(location)
                            .holderRole(view.holderRole())
                            .holderLabel(view.holderLabel())
                            .holderDetail(view.holderDetail())
                            .agentId(agent != null ? agent.agentId() : null)
                            .agentName(agent != null ? agent.name() : null)
                            .agentPhone(agent != null ? agent.phone() : null)
                            .hubId(hubId)
                            .hubName(hubName)
                            .build();
                })
                .filter(Objects::nonNull)
                .toList();
        return VendorCodCashHolderResponse.builder().items(out).build();
    }

    private static String requiredPayerNote(String note) {
        String trimmed = note == null ? "" : note.trim();
        if (trimmed.isEmpty()) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Write what KoyaKart should check");
        }
        return trimmed;
    }

    private void applyPaid(
            Settlement settlement,
            UUID actorId,
            String payoutMethod,
            String transactionReference,
            String transactionNotes,
            Instant paidAt) {
        if (payoutMethod == null || payoutMethod.isBlank()) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "payoutMethod is required when marking paid");
        }
        if (transactionReference == null || transactionReference.isBlank()) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR,
                    "Txn ref is required when marking paid (UTR / UPI / cheque number)");
        }
        settlementTxnReferenceService.assertOutgoingPayoutTxnRefAllowed(
                settlement, transactionReference, settlement.getId());
        settlement.setStatus(SettlementStatus.PAID);
        settlement.setPayoutMethod(payoutMethod.trim().toUpperCase(Locale.ROOT));
        settlement.setTransactionReference(transactionReference.trim());
        settlement.setTransactionNotes(transactionNotes);
        settlement.setPaidAt(paidAt == null ? Instant.now() : paidAt);
        settlement.setPaidBy(actorId);
        if ((settlement.getPayeeType() == SettlementPayeeType.VENDOR
                || settlement.getPayeeType() == SettlementPayeeType.HUB)
                && (settlement.getServiceInvoiceNumber() == null
                || settlement.getServiceInvoiceNumber().isBlank())) {
            settlement.setServiceInvoiceNumber(serviceInvoiceNumberService.allocate(settlement.getPaidAt()));
        }
    }

    private SettlementResponse toResponse(Settlement settlement) {
        List<SettlementResponse.Line> lines = settlement.getLineItems() == null ? List.of()
                : settlement.getLineItems().stream()
                .sorted(Comparator.comparing(SettlementLineItem::getSubOrderNumber,
                        Comparator.nullsLast(String::compareTo)))
                .map(line -> SettlementResponse.Line.builder()
                        .id(line.getId())
                        .orderId(line.getOrderId())
                        .subOrderId(line.getSubOrderId())
                        .orderNumber(line.getOrderNumber())
                        .subOrderNumber(line.getSubOrderNumber())
                        .lineType(line.getLineType())
                        .amount(line.getAmount())
                        .description(line.getDescription())
                        .build())
                .toList();

        BigDecimal commission = settlement.getCommissionAmount() == null
                ? BigDecimal.ZERO : settlement.getCommissionAmount();
        BigDecimal gross = settlement.getGrossAmount() == null
                ? BigDecimal.ZERO : settlement.getGrossAmount();
        BigDecimal net = settlement.getNetAmount() == null
                ? BigDecimal.ZERO : settlement.getNetAmount();
        BigDecimal claimFromLines = sumAbsByLineType(lines, "ADJUSTMENT");
        BigDecimal otherFromLines = sumAbsByLineType(lines, "OTHER_CHARGE")
                .add(sumAbsByLineType(lines, "PENALTY"))
                .add(sumAbsByLineType(lines, "CANCELLATION_PENALTY"));
        BigDecimal claimChargebacks = claimFromLines;
        boolean collection = settlement.getDirection() == SettlementDirection.COLLECTION;
        if (!collection
                && claimFromLines.compareTo(BigDecimal.ZERO) == 0
                && otherFromLines.compareTo(BigDecimal.ZERO) == 0) {
            // Payouts only. A collection's net is the fee the shop pays, so bag − fee − net
            // is cash the shop already kept, not a buyer-credit clawback.
            claimChargebacks = gross.subtract(commission).subtract(net).max(BigDecimal.ZERO);
        }

        return SettlementResponse.builder()
                .id(settlement.getId())
                .townId(settlement.getTownId())
                .payeeType(settlement.getPayeeType())
                .direction(settlement.getDirection() == null
                        ? SettlementDirection.PAYOUT : settlement.getDirection())
                .payeeId(settlement.getPayeeId())
                .payeeName(payeeDisplayNameService.forSettlement(settlement))
                .periodStart(settlement.getPeriodStart())
                .periodEnd(settlement.getPeriodEnd())
                .periodType(settlement.getPeriodType())
                .grossAmount(settlement.getGrossAmount())
                .commissionAmount(settlement.getCommissionAmount())
                .claimChargebacksAmount(claimChargebacks)
                .otherChargesAmount(otherFromLines)
                .netAmount(settlement.getNetAmount())
                .status(settlement.getStatus())
                .payoutMethod(settlement.getPayoutMethod())
                .transactionReference(settlement.getTransactionReference())
                .transactionNotes(settlement.getTransactionNotes())
                .paidAt(settlement.getPaidAt())
                .paidBy(settlement.getPaidBy())
                .serviceInvoiceNumber(settlement.getServiceInvoiceNumber())
                .vendorAcknowledgedAt(settlement.getVendorAcknowledgedAt())
                .ackReminderCount(settlement.getAckReminderCount())
                .ackRemindedAt(settlement.getAckRemindedAt())
                .vendorNotReceivedAt(settlement.getVendorNotReceivedAt())
                .vendorNotReceivedNote(settlement.getVendorNotReceivedNote())
                .billSentAt(settlement.getBillSentAt())
                .vendorPaidAt(settlement.getVendorPaidAt())
                .bankPaidOn(settlement.getBankPaidOn())
                .vendorPaymentMethod(settlement.getVendorPaymentMethod())
                .vendorPaymentReference(settlement.getVendorPaymentReference())
                .vendorPaymentNotes(settlement.getVendorPaymentNotes())
                .vendorPaymentRejectedAt(settlement.getVendorPaymentRejectedAt())
                .vendorPaymentRejectReason(settlement.getVendorPaymentRejectReason())
                .createdAt(settlement.getCreatedAt())
                .lines(lines)
                .build();
    }

    private static BigDecimal sumAbsByLineType(List<SettlementResponse.Line> lines, String lineType) {
        return lines.stream()
                .filter(line -> lineType.equalsIgnoreCase(line.getLineType()))
                .map(SettlementResponse.Line::getAmount)
                .filter(Objects::nonNull)
                .map(BigDecimal::abs)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    private Map<UUID, CodAgentHandover> loadLatestHandovers(Collection<UUID> orderIds) {
        if (orderIds == null || orderIds.isEmpty()) {
            return Map.of();
        }
        Map<UUID, CodAgentHandover> latest = new HashMap<>();
        for (CodAgentHandoverLine line : codAgentHandoverLineRepository.findWithHandoverForOrders(orderIds)) {
            if (line.getOrderId() == null || line.getHandover() == null) {
                continue;
            }
            latest.merge(line.getOrderId(), line.getHandover(), (a, b) -> {
                Instant at = a.getCreatedAt() != null ? a.getCreatedAt() : Instant.EPOCH;
                Instant bt = b.getCreatedAt() != null ? b.getCreatedAt() : Instant.EPOCH;
                return bt.isAfter(at) ? b : a;
            });
        }
        return latest;
    }

    private static String resolveCodCashLocation(
            UUID orderId,
            Set<UUID> codRemittedOrderIds,
            Set<UUID> withCompany,
            Map<UUID, CodAgentHandover> handoverByOrder) {
        if (orderId == null) {
            return "WITH_AGENT";
        }
        if (withCompany.contains(orderId)) {
            return "WITH_COMPANY";
        }
        CodAgentHandover handover = handoverByOrder.get(orderId);
        if (handover != null) {
            CodAgentHandoverStatus status = handover.getStatus();
            CodCustodianType custodian = handover.getCustodianType();
            if (status == CodAgentHandoverStatus.CONFIRMED) {
                return custodian == CodCustodianType.VENDOR ? "WITH_VENDOR" : "AT_HUB";
            }
            if (status == CodAgentHandoverStatus.DECLARED || status == CodAgentHandoverStatus.DISCREPANCY) {
                return custodian == CodCustodianType.VENDOR ? "DECLARED_TO_VENDOR" : "DECLARED_TO_HUB";
            }
        }
        if (codRemittedOrderIds.contains(orderId)) {
            return "AT_HUB";
        }
        return "WITH_AGENT";
    }

    private Map<UUID, AgentRef> safeDeliveringAgents(
            List<SettlementCandidateItem> rawItems,
            Set<UUID> codRemittedOrderIds,
            Set<UUID> withCompany,
            Map<UUID, CodAgentHandover> handoverByOrder,
            UUID vendorId) {
        try {
            return resolveDeliveringAgents(rawItems, codRemittedOrderIds, withCompany, handoverByOrder, vendorId);
        } catch (RuntimeException ex) {
            return Map.of();
        }
    }

    private List<OrderLegs> safeDeliveryLegs(Collection<UUID> orderIds) {
        try {
            return deliveryClient.resolveDeliveryLegs(orderIds);
        } catch (RuntimeException ex) {
            return List.of();
        }
    }

    private String safeHubDisplayName(UUID hubId) {
        try {
            return deliveryClient.getHubDisplayName(hubId);
        } catch (RuntimeException ex) {
            return null;
        }
    }

    private Map<UUID, AgentRef> resolveDeliveringAgents(
            List<SettlementCandidateItem> rawItems,
            Set<UUID> codRemittedOrderIds,
            Set<UUID> withCompany,
            Map<UUID, CodAgentHandover> handoverByOrder,
            UUID vendorId) {
        List<UUID> withAgentOrders = rawItems.stream()
                .filter(item -> isCod(item.paymentMethod()))
                .filter(item -> "WITH_AGENT".equals(resolveCodCashLocation(
                        item.orderId(), codRemittedOrderIds, withCompany, handoverByOrder)))
                .map(SettlementCandidateItem::orderId)
                .filter(Objects::nonNull)
                .distinct()
                .toList();
        if (withAgentOrders.isEmpty()) {
            return Map.of();
        }

        List<OrderLegs> legs = deliveryClient.resolveDeliveryLegs(withAgentOrders);
        Map<UUID, UUID> orderToAgentId = new HashMap<>();
        for (OrderLegs leg : legs) {
            if (leg.agentId() == null) {
                continue;
            }
            orderToAgentId.putIfAbsent(leg.orderId(), leg.agentId());
        }

        Map<UUID, AgentSummary> agentById = new HashMap<>();
        if (vendorId != null) {
            for (AgentSummary summary : deliveryClient.listVendorAgents(vendorId)) {
                if (summary.agentId() != null) {
                    agentById.put(summary.agentId(), summary);
                }
            }
        }
        legs.stream()
                .map(OrderLegs::hubId)
                .filter(Objects::nonNull)
                .distinct()
                .forEach(hubId -> {
                    for (AgentSummary summary : deliveryClient.listHubAgents(hubId)) {
                        if (summary.agentId() != null) {
                            agentById.putIfAbsent(summary.agentId(), summary);
                        }
                    }
                });

        Map<UUID, AgentRef> out = new HashMap<>();
        for (UUID orderId : withAgentOrders) {
            UUID agentId = orderToAgentId.get(orderId);
            if (agentId == null) {
                continue;
            }
            AgentSummary summary = agentById.get(agentId);
            String name = summary != null ? summary.name() : null;
            String phone = summary != null ? summary.phone() : null;
            out.put(
                    orderId,
                    new AgentRef(
                            agentId,
                            name != null && !name.isBlank() ? name : "Delivery agent",
                            phone != null && !phone.isBlank() ? phone.trim() : null));
        }
        return out;
    }

    private record AgentRef(UUID agentId, String name, String phone) {
    }

    private Map<UUID, String> cashLocationsFor(List<SettlementCandidateItem> items) {
        List<UUID> codOrderIds = items.stream()
                .filter(item -> isCod(item.paymentMethod()))
                .map(SettlementCandidateItem::orderId)
                .filter(Objects::nonNull)
                .distinct()
                .toList();
        if (codOrderIds.isEmpty()) {
            return Map.of();
        }
        Set<UUID> remitted = new HashSet<>(codCloseDayLineItemRepository.findClosedOrderIds(codOrderIds));
        Set<UUID> withCompany = hubCodCustodyService.ordersAlreadyWithCompany(codOrderIds);
        Map<UUID, CodAgentHandover> handoverByOrder = loadLatestHandovers(codOrderIds);
        Map<UUID, String> out = new HashMap<>();
        for (UUID orderId : codOrderIds) {
            out.put(orderId, resolveCodCashLocation(orderId, remitted, withCompany, handoverByOrder));
        }
        return out;
    }

    /**
     * Shop (or shop staff) already holds buyer COD — do not pay GMV; collect fees instead.
     * Online, hub-held, and hub-agent COD stay on KoyaKart-pays-vendor.
     */
    static boolean vendorHoldsBuyerCash(
            boolean vendorAgentDelivery, String paymentMethod, String cashLocation) {
        if (!isCod(paymentMethod)) {
            return false;
        }
        String loc = cashLocation == null || cashLocation.isBlank() ? "WITH_AGENT" : cashLocation;
        if ("WITH_COMPANY".equals(loc)) {
            return false;
        }
        if (vendorAgentDelivery) {
            // Super-admin accounts: shop-route COD is fee-bill work regardless of agent handover state.
            return true;
        }
        if ("WITH_VENDOR".equals(loc) || "DECLARED_TO_VENDOR".equals(loc)) {
            return true;
        }
        return false;
    }

    private static BigDecimal vendorSettlementGross(SettlementCandidateItem item) {
        return item.subtotal() == null
                ? BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP)
                : item.subtotal().setScale(2, RoundingMode.HALF_UP);
    }

    /** Glam partial prepay: {@code subtotal} on the UPI slice equals SUCCESS UPI held (same as remittance). */
    private static BigDecimal vendorPayoutGross(SettlementCandidateItem item) {
        if (item.onlineRemittanceAmount() != null && item.onlineRemittanceAmount().signum() > 0) {
            return item.onlineRemittanceAmount().setScale(2, RoundingMode.HALF_UP);
        }
        return vendorSettlementGross(item);
    }

    /** Buyer app fees in the UPI bucket that are not paid out to the shop (glam full-UPI rows). */
    private static BigDecimal vendorPayoutBuyerPassThrough(SettlementCandidateItem item) {
        if (item.onlineRemittanceAmount() == null || item.onlineRemittanceAmount().signum() <= 0) {
            return BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        }
        return nz(item.platformFee())
                .add(nz(item.codFee()))
                .add(nz(item.parlourPaymentFee()))
                .add(nz(item.membershipFee()))
                .setScale(2, RoundingMode.HALF_UP);
    }

    private static BigDecimal nz(BigDecimal value) {
        return value == null ? BigDecimal.ZERO : value;
    }

    private static boolean isCod(String paymentMethod) {
        if (paymentMethod == null || paymentMethod.isBlank()) {
            return false;
        }
        String key = paymentMethod.trim().toUpperCase();
        return "COD".equals(key) || "CASH".equals(key);
    }

    private static boolean isHomeServiceOrder(String orderNumber) {
        return orderNumber != null && orderNumber.startsWith("HS");
    }

    private void requireVendorPayeeId(UUID vendorId) {
        if (vendorId == null) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Shop vendor id is required");
        }
        String shop = vendorClient.getVendorShopDisplayName(vendorId);
        if (shop != null && !shop.isBlank()) {
            return;
        }
        String agent = deliveryClient.getAgentDisplayName(vendorId);
        if (agent != null && !agent.isBlank()) {
            throw new BusinessException(
                    ErrorCode.VALIDATION_ERROR,
                    "Payee is delivery agent “"
                            + agent
                            + "”, not a shop. Use the agent row on Accounts — it must not post to shop Payouts.");
        }
        throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Shop vendor not found for payout");
    }

    private void requireAgentPayeeId(UUID agentId) {
        if (agentId == null) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Delivery agent id is required");
        }
        String agent = deliveryClient.getAgentDisplayName(agentId);
        if (agent != null && !agent.isBlank()) {
            return;
        }
        String shop = vendorClient.getVendorShopDisplayName(agentId);
        if (shop != null && !shop.isBlank()) {
            throw new BusinessException(
                    ErrorCode.VALIDATION_ERROR,
                    "Payee is shop “"
                            + shop
                            + "”, not a delivery agent. Use the shop row on Accounts — that shows on shop Payouts.");
        }
        throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Delivery agent not found for payout");
    }
}
