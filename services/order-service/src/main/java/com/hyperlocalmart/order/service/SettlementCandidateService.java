package com.hyperlocalmart.order.service;

import com.hyperlocalmart.order.beauty.BeautyOrderStatus;
import com.hyperlocalmart.order.beauty.BeautyPaymentMethod;
import com.hyperlocalmart.order.beauty.BeautyPaymentStatus;
import com.hyperlocalmart.order.beauty.BeautySettlementItems;
import com.hyperlocalmart.order.beauty.BeautySettlementMoney;
import com.hyperlocalmart.order.client.SuccessfulOnlineTotalLookup;
import com.hyperlocalmart.order.client.TownClient;
import com.hyperlocalmart.order.diagnostics.DiagnosticsPaymentStatus;
import com.hyperlocalmart.order.diagnostics.DiagnosticsSettlementMoney;
import com.hyperlocalmart.order.dto.response.DeliveredVendorTown;
import com.hyperlocalmart.order.dto.response.SettlementBagKey;
import com.hyperlocalmart.order.dto.response.SettlementCandidateResponse;
import com.hyperlocalmart.order.entity.BeautyOrder;
import com.hyperlocalmart.order.entity.DiagnosticsOrder;
import com.hyperlocalmart.order.entity.HomeServiceOrder;
import com.hyperlocalmart.order.entity.LaundryOrder;
import com.hyperlocalmart.order.entity.Order;
import com.hyperlocalmart.order.entity.PaymentMethod;
import com.hyperlocalmart.order.entity.PaymentStatus;
import com.hyperlocalmart.order.entity.VendorSubOrder;
import com.hyperlocalmart.order.entity.VendorSubOrderStatus;
import com.hyperlocalmart.order.homeservice.HomeServicePaymentMethod;
import com.hyperlocalmart.order.homeservice.HomeServicePaymentStatus;
import com.hyperlocalmart.order.homeservice.HomeServiceSettlementMoney;
import com.hyperlocalmart.order.laundry.LaundryOrderStatus;
import com.hyperlocalmart.order.laundry.LaundryPaymentStatus;
import com.hyperlocalmart.order.repository.BeautyOrderRepository;
import com.hyperlocalmart.order.repository.DiagnosticsOrderRepository;
import com.hyperlocalmart.order.repository.HomeServiceOrderRepository;
import com.hyperlocalmart.order.repository.LaundryOrderRepository;
import com.hyperlocalmart.order.repository.VendorSubOrderRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Single registry of completed work eligible for vendor settlement and Super Admin Accounts open scans.
 * Include every current and upcoming billable service (grocery bags, laundry, glam, future verticals).
 * Launch checklist for a new service: wire all four entry points below + unit test — see
 * {@code .cursor/rules/financial-accountability.mdc} ("New / upcoming service vertical").
 */
@Service
@RequiredArgsConstructor
public class SettlementCandidateService {

    private static final ZoneId IST = ZoneId.of("Asia/Kolkata");

    private final VendorSubOrderRepository vendorSubOrderRepository;
    private final LaundryOrderRepository laundryOrderRepository;
    private final BeautyOrderRepository beautyOrderRepository;
    private final DiagnosticsOrderRepository diagnosticsOrderRepository;
    private final HomeServiceOrderRepository homeServiceOrderRepository;
    private final SuccessfulOnlineTotalLookup onlinePayments;
    private final TownClient townClient;
    private final ShopRiderPaySnapshotService shopRiderPaySnapshotService;

    /**
     * Lists vendor bags eligible for payout: status must be {@code DELIVERED}
     * and placed date within {@code [from, to]} (IST calendar days).
     */
    @Transactional(readOnly = true)
    public SettlementCandidateResponse listCandidates(UUID vendorId, UUID townId, LocalDate from, LocalDate to) {
        // Match admin From/To calendar days in IST (not UTC midnight).
        Instant start = from.atStartOfDay(IST).toInstant();
        Instant end = to.plusDays(1).atStartOfDay(IST).toInstant();
        List<VendorSubOrder> rows = vendorSubOrderRepository.findSettlementCandidates(vendorId, townId, start, end);
        List<UUID> orderIds = OrderSiblingBags.distinctOrderIds(rows);
        if (!orderIds.isEmpty()) {
            OrderSiblingBags.attach(rows, vendorSubOrderRepository.findByOrderIdIn(orderIds));
        }
        List<SettlementCandidateResponse.Item> items = new ArrayList<>();
        rows.stream().map(this::toItem).forEach(items::add);
        laundryOrderRepository.findSettlementCandidates(vendorId, townId, start, end).stream()
                .map(this::toLaundryItem)
                .forEach(items::add);
        List<BeautyOrder> beautyOrders =
                beautyOrderRepository.findSettlementCandidates(vendorId, townId, start, end);
        onlinePayments.prefetch(beautyOrders.stream().map(BeautyOrder::getId).toList());
        beautyOrders.stream()
                .flatMap(order -> BeautySettlementItems.toItems(order, onlinePayments).stream())
                .forEach(items::add);
        diagnosticsOrderRepository.findSettlementCandidates(vendorId, townId, start, end).stream()
                .map(this::toDiagnosticsItem)
                .forEach(items::add);
        // Home services: payee is the technician user id (not a vendor shop).
        homeServiceOrderRepository.findSettlementCandidates(vendorId, townId, start, end).stream()
                .filter(HomeServiceSettlementMoney::settlementEligible)
                .map(this::toHomeServiceItem)
                .forEach(items::add);
        return SettlementCandidateResponse.builder()
                .vendorId(vendorId)
                .townId(townId)
                .from(from.toString())
                .to(to.toString())
                .items(items)
                .build();
    }

    @Transactional(readOnly = true)
    public List<SettlementBagKey> listBagKeys(LocalDate from, LocalDate to) {
        Instant start = from.atStartOfDay(IST).toInstant();
        Instant end = to.plusDays(1).atStartOfDay(IST).toInstant();
        List<SettlementBagKey> out = new ArrayList<>();
        for (Object[] row : vendorSubOrderRepository.findSettlementBagKeys(start, end)) {
            if (row == null || row.length < 3) {
                continue;
            }
            UUID vendorId = uuid(row[0]);
            UUID townId = uuid(row[1]);
            UUID subOrderId = uuid(row[2]);
            if (vendorId == null || townId == null || subOrderId == null) {
                continue;
            }
            out.add(new SettlementBagKey(vendorId, townId, subOrderId));
        }
        for (Object[] row : laundryOrderRepository.findSettlementKeys(start, end)) {
            if (row == null || row.length < 3) {
                continue;
            }
            UUID vendorId = uuid(row[0]);
            UUID townId = uuid(row[1]);
            UUID orderId = uuid(row[2]);
            if (vendorId == null || townId == null || orderId == null) {
                continue;
            }
            out.add(new SettlementBagKey(vendorId, townId, orderId));
        }
        for (Object[] row : diagnosticsOrderRepository.findSettlementKeys(start, end)) {
            if (row == null || row.length < 3) {
                continue;
            }
            UUID vendorId = uuid(row[0]);
            UUID townId = uuid(row[1]);
            UUID orderId = uuid(row[2]);
            if (vendorId == null || townId == null || orderId == null) {
                continue;
            }
            out.add(new SettlementBagKey(vendorId, townId, orderId));
        }
        for (Object[] row : homeServiceOrderRepository.findSettlementKeys(start, end)) {
            if (row == null || row.length < 3) {
                continue;
            }
            UUID technicianUserId = uuid(row[0]);
            UUID townId = uuid(row[1]);
            UUID orderId = uuid(row[2]);
            if (technicianUserId == null || townId == null || orderId == null) {
                continue;
            }
            out.add(new SettlementBagKey(technicianUserId, townId, orderId));
        }
        List<Object[]> beautyRows = beautyOrderRepository.findSettlementKeys(start, end);
        List<UUID> beautyOrderIds = new ArrayList<>();
        for (Object[] row : beautyRows) {
            if (row == null || row.length < 3) {
                continue;
            }
            UUID orderId = uuid(row[2]);
            if (orderId != null) {
                beautyOrderIds.add(orderId);
            }
        }
        Map<UUID, BeautyOrder> beautyById = new LinkedHashMap<>();
        if (!beautyOrderIds.isEmpty()) {
            for (BeautyOrder order : beautyOrderRepository.findAllById(beautyOrderIds)) {
                beautyById.put(order.getId(), order);
            }
            onlinePayments.prefetch(beautyOrderIds);
        }
        for (Object[] row : beautyRows) {
            if (row == null || row.length < 3) {
                continue;
            }
            UUID vendorId = uuid(row[0]);
            UUID townId = uuid(row[1]);
            UUID orderId = uuid(row[2]);
            if (vendorId == null || townId == null || orderId == null) {
                continue;
            }
            out.add(new SettlementBagKey(vendorId, townId, orderId));
            BeautyOrder order = beautyById.get(orderId);
            if (order == null || order.getStatus() != BeautyOrderStatus.COMPLETED) {
                continue;
            }
            BigDecimal online = onlinePayments.sumSuccessfulPaymentsForOrder(orderId);
            BigDecimal total = BeautySettlementMoney.orderTotal(order);
            if (BeautySettlementMoney.vendorHoldsVisitCash(order, online)
                    && online.signum() > 0
                    && online.compareTo(total) < 0) {
                out.add(new SettlementBagKey(
                        vendorId, townId, BeautySettlementItems.onlineSliceId(orderId)));
            }
        }
        return out;
    }

    @Transactional(readOnly = true)
    public List<DeliveredVendorTown> listDeliveredVendorTowns(LocalDate from, LocalDate to) {
        Instant start = from.atStartOfDay(IST).toInstant();
        Instant end = to.plusDays(1).atStartOfDay(IST).toInstant();
        Map<String, DeliveredVendorTown> towns = new LinkedHashMap<>();
        for (Object[] row : vendorSubOrderRepository.findDeliveredVendorTowns(start, end)) {
            addVendorTown(towns, row);
        }
        for (Object[] row : laundryOrderRepository.findDeliveredVendorTowns(start, end)) {
            addVendorTown(towns, row);
        }
        for (Object[] row : beautyOrderRepository.findDeliveredVendorTowns(start, end)) {
            addVendorTown(towns, row);
        }
        for (Object[] row : diagnosticsOrderRepository.findDeliveredVendorTowns(start, end)) {
            addVendorTown(towns, row);
        }
        for (Object[] row : homeServiceOrderRepository.findDeliveredPayeeTowns(start, end)) {
            addVendorTown(towns, row);
        }
        return new ArrayList<>(towns.values());
    }

    private static void addVendorTown(Map<String, DeliveredVendorTown> towns, Object[] row) {
        if (row == null || row.length < 2 || row[0] == null || row[1] == null) {
            return;
        }
        UUID vendorId = UUID.fromString(row[0].toString());
        UUID townId = UUID.fromString(row[1].toString());
        towns.putIfAbsent(vendorId + "|" + townId, new DeliveredVendorTown(vendorId, townId));
    }

    @Transactional(readOnly = true)
    public List<SettlementCandidateResponse.Item> resolveSubOrders(UUID vendorId, Collection<UUID> subOrderIds) {
        if (subOrderIds == null || subOrderIds.isEmpty()) {
            return List.of();
        }
        Set<UUID> wanted = new HashSet<>(subOrderIds);
        List<SettlementCandidateResponse.Item> items = new ArrayList<>();
        Set<UUID> matched = new HashSet<>();
        for (VendorSubOrder subOrder : vendorSubOrderRepository.findByVendorIdAndIdIn(vendorId, subOrderIds)) {
            items.add(toItem(subOrder));
            matched.add(subOrder.getId());
        }
        List<UUID> laundryIds = wanted.stream().filter(id -> !matched.contains(id)).toList();
        if (!laundryIds.isEmpty()) {
            for (LaundryOrder order : laundryOrderRepository.findByVendorIdAndIdIn(vendorId, laundryIds)) {
                if (order.getStatus() == LaundryOrderStatus.DELIVERED) {
                    items.add(toLaundryItem(order));
                    matched.add(order.getId());
                }
            }
        }
        List<UUID> beautyIds = wanted.stream().filter(id -> !matched.contains(id)).toList();
        if (!beautyIds.isEmpty()) {
            for (BeautyOrder order : beautyOrderRepository.findByVendorIdAndIdIn(vendorId, beautyIds)) {
                if (order.getStatus() == BeautyOrderStatus.COMPLETED) {
                    addBeautyItemsMatchingRequest(order, wanted, items, matched);
                }
            }
        }
        List<UUID> unresolved = wanted.stream().filter(id -> !matched.contains(id)).toList();
        if (!unresolved.isEmpty()) {
            Set<UUID> stillWanted = new HashSet<>(unresolved);
            for (BeautyOrder order : beautyOrderRepository.findByVendorIdOrderByPlacedAtDesc(vendorId)) {
                if (order.getStatus() != BeautyOrderStatus.COMPLETED) {
                    continue;
                }
                addBeautyItemsMatchingRequest(order, stillWanted, items, matched);
                if (matched.containsAll(stillWanted)) {
                    break;
                }
            }
        }
        List<UUID> diagnosticsIds = wanted.stream().filter(id -> !matched.contains(id)).toList();
        if (!diagnosticsIds.isEmpty()) {
            for (DiagnosticsOrder order : diagnosticsOrderRepository.findByVendorIdAndIdIn(vendorId, diagnosticsIds)) {
                if (DiagnosticsSettlementMoney.settlementEligible(order)) {
                    items.add(toDiagnosticsItem(order));
                    matched.add(order.getId());
                }
            }
        }
        List<UUID> homeServiceIds = wanted.stream().filter(id -> !matched.contains(id)).toList();
        if (!homeServiceIds.isEmpty()) {
            for (HomeServiceOrder order : homeServiceOrderRepository.findByTechnicianUserIdAndIdIn(vendorId, homeServiceIds)) {
                if (HomeServiceSettlementMoney.settlementEligible(order)) {
                    items.add(toHomeServiceItem(order));
                    matched.add(order.getId());
                }
            }
        }
        return items;
    }

  /**
     * Glam hybrid bookings expand to visit + UPI slices — return only the slices the caller selected.
     */
    private void addBeautyItemsMatchingRequest(
            BeautyOrder order,
            Set<UUID> wanted,
            List<SettlementCandidateResponse.Item> items,
            Set<UUID> matched) {
        for (SettlementCandidateResponse.Item item : BeautySettlementItems.toItems(order, onlinePayments)) {
            if (wanted.contains(item.getSubOrderId())) {
                items.add(item);
                matched.add(item.getSubOrderId());
            }
        }
    }

    private static UUID uuid(Object value) {
        if (value == null) {
            return null;
        }
        if (value instanceof UUID id) {
            return id;
        }
        return UUID.fromString(value.toString());
    }

    /** Shop-agent money follows this bag. A sibling bag on the same order can still be a hub bag. */
    private static boolean isShopAgentBag(VendorSubOrder subOrder) {
        if (subOrder.getVendorAgentDeliveryAt() != null) {
            return true;
        }
        Order order = subOrder.getOrder();
        if (order == null || !order.isVendorAgentDelivery() || order.getVendorSubOrders() == null) {
            return false;
        }
        long activeBags = order.getVendorSubOrders().stream()
                .filter(bag -> !bag.getStatus().isClosed())
                .count();
        return activeBags <= 1;
    }

    private SettlementCandidateResponse.Item toItem(VendorSubOrder subOrder) {
        BigDecimal shopRiderPay = isShopAgentBag(subOrder)
                ? shopRiderPaySnapshotService.resolveAmountForBag(subOrder)
                : BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        return SettlementCandidateResponse.Item.builder()
                .subOrderId(subOrder.getId())
                .orderId(subOrder.getOrder().getId())
                .orderNumber(subOrder.getOrder().getOrderNumber())
                .subOrderNumber(subOrder.getSubOrderNumber())
                .placedAt(subOrder.getOrder().getPlacedAt())
                .deliveredAt(subOrder.getOrder().getDeliveredAt())
                .status(subOrder.getStatus())
                .paymentStatus(subOrder.getOrder().getPaymentStatus())
                .paymentMethod(subOrder.getOrder().getPaymentMethod())
                .vendorAgentDelivery(isShopAgentBag(subOrder))
                .subtotal(subOrder.getSubtotal())
                .platformFee(OrderBuyerFeeShare.platformFee(subOrder))
                .codFee(OrderBuyerFeeShare.codFee(subOrder))
                .membershipFee(OrderBuyerFeeShare.membershipFee(subOrder))
                .parlourPaymentFee(null)
                .storeCreditApplied(OrderBuyerFeeShare.storeCreditApplied(subOrder))
                .shopRiderPayAmount(shopRiderPay)
                .buyerDeliveryFee(isShopAgentBag(subOrder)
                        ? OrderBuyerFeeShare.deliveryFee(subOrder)
                        : BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP))
                .build();
    }

    /** Laundry cash stays at the shop, so settlement bills the platform fee instead of paying the goods. */
    private SettlementCandidateResponse.Item toLaundryItem(LaundryOrder order) {
        boolean online = order.getPaymentMethod() == com.hyperlocalmart.order.laundry.LaundryPaymentMethod.UPI;
        return SettlementCandidateResponse.Item.builder()
                .subOrderId(order.getId())
                .orderId(order.getId())
                .orderNumber(order.getOrderNumber())
                .subOrderNumber(order.getOrderNumber())
                .placedAt(order.getPlacedAt())
                .deliveredAt(order.getDeliveredAt())
                .status(VendorSubOrderStatus.DELIVERED)
                .paymentStatus(laundryPayment(order.getPaymentStatus()))
                .paymentMethod(online ? PaymentMethod.ONLINE : PaymentMethod.COD)
                .vendorAgentDelivery(!online)
                .subtotal(order.getGoodsAmount())
                .pieceCount(order.getPieceCount())
                .platformFee(online || order.getPlatformFeeAmount() == null
                        ? BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP)
                        : order.getPlatformFeeAmount())
                .codFee(online || order.getCodFee() == null
                        ? BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP)
                        : order.getCodFee())
                .membershipFee(BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP))
                .parlourPaymentFee(null)
                .build();
    }

    private static PaymentStatus laundryPayment(LaundryPaymentStatus status) {
        if (status == LaundryPaymentStatus.COLLECTED) {
            return PaymentStatus.PAID;
        }
        if (status == LaundryPaymentStatus.REFUNDED || status == LaundryPaymentStatus.REFUND_DUE) {
            return PaymentStatus.REFUNDED;
        }
        return PaymentStatus.PENDING;
    }

    /**
     * Lab holds COD cash (no hub/agent payout). UPI is KoyaKart-pays-vendor on tests + home collection fee.
     */
    private SettlementCandidateResponse.Item toDiagnosticsItem(DiagnosticsOrder order) {
        boolean online = DiagnosticsSettlementMoney.online(order);
        Instant completed = DiagnosticsSettlementMoney.settlementInstant(order);
        return SettlementCandidateResponse.Item.builder()
                .subOrderId(order.getId())
                .orderId(order.getId())
                .orderNumber(order.getOrderNumber())
                .subOrderNumber(order.getOrderNumber())
                .placedAt(order.getPlacedAt())
                .deliveredAt(completed)
                .status(VendorSubOrderStatus.DELIVERED)
                .paymentStatus(diagnosticsPayment(order.getPaymentStatus()))
                .paymentMethod(online ? PaymentMethod.ONLINE : PaymentMethod.COD)
                .vendorAgentDelivery(!online)
                .subtotal(DiagnosticsSettlementMoney.goodsSubtotal(order))
                // One settlement row per booking; commercial terms (per piece / per order) consume this count.
                .pieceCount(1)
                .platformFee(diagnosticPlatformFeeOnCandidate(order))
                .codFee(DiagnosticsSettlementMoney.buyerCodFeeForSettlement(order))
                .membershipFee(BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP))
                .parlourPaymentFee(null)
                .build();
    }

    /**
     * Technician payout candidate. COD → Send bill (tech held cash). UPI → Pay technician labour net + parts.
     * Subtotal is labour net + parts reimbursement (what KoyaKart remits / nets against COD held).
     */
    private SettlementCandidateResponse.Item toHomeServiceItem(HomeServiceOrder order) {
        boolean heldCash = HomeServiceSettlementMoney.technicianHeldCash(order);
        Instant completed = order.getCompletedAt() != null ? order.getCompletedAt() : order.getPlacedAt();
        BigDecimal remittance = HomeServiceSettlementMoney.technicianLabourNet(order)
                .add(HomeServiceSettlementMoney.partsReimbursement(order))
                .setScale(2, RoundingMode.HALF_UP);
        boolean splitVisitCash = HomeServiceSettlementMoney.instaAssistVisitCashAtDoor(order);
        BigDecimal sendBillFees = HomeServiceSettlementMoney.technicianSendBillFees(order);
        BigDecimal labourCommission = heldCash && !splitVisitCash
                ? HomeServiceSettlementMoney.commissionAmount(order)
                : null;
        BigDecimal buyerUpiCheckout = heldCash && splitVisitCash
                ? HomeServiceSettlementMoney.onlineAmountDueBeforeWallet(order)
                : order.buyerPayableSnapshot();
        return SettlementCandidateResponse.Item.builder()
                .subOrderId(order.getId())
                .orderId(order.getId())
                .orderNumber(order.getOrderNumber())
                .subOrderNumber(order.getOrderNumber())
                .placedAt(order.getPlacedAt())
                .deliveredAt(completed)
                .status(VendorSubOrderStatus.DELIVERED)
                .paymentStatus(homeServicePayment(order.getPaymentStatus()))
                .paymentMethod(order.getPaymentMethod() == HomeServicePaymentMethod.COD
                        ? PaymentMethod.COD
                        : PaymentMethod.ONLINE)
                .vendorAgentDelivery(heldCash)
                .subtotal(remittance)
                .pieceCount(1)
                .platformFee(heldCash
                        ? sendBillFees
                        : money(order.getPlatformFeeAmount())
                                .add(money(order.getBookingFeeAmount()))
                                .add(money(order.getBuyerCommissionAmount())))
                .codFee(heldCash && !splitVisitCash
                        ? money(order.getCodFee())
                        : BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP))
                .membershipFee(BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP))
                .parlourPaymentFee(null)
                .onlineRemittanceAmount(heldCash ? null : remittance)
                .buyerPayableTotal(buyerUpiCheckout)
                .labourCommissionAmount(labourCommission)
                .build();
    }

    private static PaymentStatus homeServicePayment(HomeServicePaymentStatus status) {
        if (status == HomeServicePaymentStatus.PAID || status == HomeServicePaymentStatus.COD_COLLECTED) {
            return PaymentStatus.PAID;
        }
        if (status == HomeServicePaymentStatus.FAILED) {
            return PaymentStatus.FAILED;
        }
        if (status == HomeServicePaymentStatus.REFUNDED) {
            return PaymentStatus.REFUNDED;
        }
        return PaymentStatus.PENDING;
    }

    private static PaymentStatus diagnosticsPayment(DiagnosticsPaymentStatus status) {
        if (status == DiagnosticsPaymentStatus.PAID || status == DiagnosticsPaymentStatus.COLLECTED) {
            return PaymentStatus.PAID;
        }
        if (status == DiagnosticsPaymentStatus.FAILED) {
            return PaymentStatus.REFUNDED;
        }
        return PaymentStatus.PENDING;
    }

    private static BigDecimal money(BigDecimal value) {
        if (value == null) {
            return BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        }
        return value.setScale(2, RoundingMode.HALF_UP);
    }

  /** UPI: fee already with KoyaKart; COD: bill platform fee back to lab. */
    private static BigDecimal diagnosticPlatformFeeOnCandidate(DiagnosticsOrder order) {
        return DiagnosticsSettlementMoney.buyerPlatformFeeForSettlement(order);
    }
}
