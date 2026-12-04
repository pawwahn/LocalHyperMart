package com.hyperlocalmart.payment.service;

import com.hyperlocalmart.payment.client.OrderClient;
import com.hyperlocalmart.payment.dto.response.DeliveryPartnerReconciliationResponse;
import com.hyperlocalmart.payment.entity.SettlementLineItem;
import com.hyperlocalmart.payment.entity.SettlementStatus;
import com.hyperlocalmart.payment.entity.VendorShopRiderPayment;
import com.hyperlocalmart.payment.repository.SettlementLineItemRepository;
import com.hyperlocalmart.payment.repository.VendorShopRiderPaymentRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class DeliveryPartnerReconciliationService {

    private static final ZoneId IST = ZoneId.of("Asia/Kolkata");
    private static final int MAX_ISSUES = 200;

    private final SettlementLineItemRepository settlementLineItemRepository;
    private final VendorShopRiderPaymentRepository vendorShopRiderPaymentRepository;
    private final PayeeDisplayNameService payeeDisplayNameService;
    private final OrderClient orderClient;

    @Transactional(readOnly = true)
    public DeliveryPartnerReconciliationResponse reconcile(UUID townIdFilter, LocalDate from, LocalDate to) {
        Instant start = from.atStartOfDay(IST).toInstant();
        Instant endExclusive = to.plusDays(1).atStartOfDay(IST).toInstant();

        List<SettlementLineItem> passLines = settlementLineItemRepository.findPaidRiderPassThroughBetween(
                start, endExclusive, townIdFilter);
        List<VendorShopRiderPayment> shopPays = townIdFilter == null
                ? vendorShopRiderPaymentRepository.findByPaidAtGreaterThanEqualAndPaidAtLessThanOrderByPaidAtAsc(
                        start, endExclusive)
                : vendorShopRiderPaymentRepository.findByTownIdAndPaidAtGreaterThanEqualAndPaidAtLessThanOrderByPaidAtAsc(
                        townIdFilter, start, endExclusive);

        Map<UUID, PassThroughAgg> passByOrder = new HashMap<>();
        Map<UUID, UUID> vendorByOrder = new HashMap<>();
        for (SettlementLineItem line : passLines) {
            if (line.getOrderId() == null) {
                continue;
            }
            UUID vendorId = line.getSettlement() == null ? null : line.getSettlement().getPayeeId();
            if (vendorId != null) {
                vendorByOrder.put(line.getOrderId(), vendorId);
            }
            passByOrder.merge(
                    line.getOrderId(),
                    new PassThroughAgg(money(line.getAmount()), line.getOrderNumber()),
                    (a, b) -> new PassThroughAgg(a.amount().add(b.amount()), firstNonBlank(a.orderNumber(), b.orderNumber())));
        }

        Map<UUID, VendorShopRiderPayment> shopByOrder = new HashMap<>();
        for (VendorShopRiderPayment payment : shopPays) {
            shopByOrder.put(payment.getOrderId(), payment);
            vendorByOrder.putIfAbsent(payment.getOrderId(), payment.getVendorId());
        }

        Set<UUID> allOrderIds = new HashSet<>();
        allOrderIds.addAll(passByOrder.keySet());
        allOrderIds.addAll(shopByOrder.keySet());
        Map<UUID, OrderClient.CashHolderContext> contextByOrder = new HashMap<>();
        if (!allOrderIds.isEmpty()) {
            for (OrderClient.CashHolderContext ctx : orderClient.resolveCashHolderContext(allOrderIds)) {
                if (ctx.orderId() != null) {
                    contextByOrder.put(ctx.orderId(), ctx);
                }
            }
        }

        Map<UUID, OrderClient.ShopRiderEconomics> economicsByOrder = new HashMap<>();
        Map<UUID, List<UUID>> ordersByVendor = new HashMap<>();
        for (UUID orderId : allOrderIds) {
            UUID vendorId = vendorByOrder.get(orderId);
            if (vendorId == null) {
                continue;
            }
            ordersByVendor.computeIfAbsent(vendorId, ignored -> new ArrayList<>()).add(orderId);
        }
        for (Map.Entry<UUID, List<UUID>> vendorOrders : ordersByVendor.entrySet()) {
            economicsByOrder.putAll(
                    orderClient.shopRiderEconomicsByOrders(vendorOrders.getKey(), vendorOrders.getValue()));
        }

        Map<UUID, VendorAccumulator> vendorAcc = new HashMap<>();
        BigDecimal platformPass = BigDecimal.ZERO;
        BigDecimal shopsPaid = BigDecimal.ZERO;
        BigDecimal marginTotal = BigDecimal.ZERO;

        for (SettlementLineItem line : passLines) {
            if (line.getSettlement() == null || line.getSettlement().getPayeeId() == null) {
                continue;
            }
            UUID vendorId = line.getSettlement().getPayeeId();
            BigDecimal amt = money(line.getAmount());
            platformPass = platformPass.add(amt);
            vendorAcc.computeIfAbsent(vendorId, VendorAccumulator::new).passPaid = vendorAcc
                    .get(vendorId).passPaid.add(amt);
            vendorAcc.get(vendorId).passTrips++;
        }
        for (VendorShopRiderPayment payment : shopPays) {
            BigDecimal amt = money(payment.getAmount());
            shopsPaid = shopsPaid.add(amt);
            VendorAccumulator acc = vendorAcc.computeIfAbsent(payment.getVendorId(), VendorAccumulator::new);
            acc.shopPaid = acc.shopPaid.add(amt);
            acc.shopTrips++;
        }

        List<DeliveryPartnerReconciliationResponse.IssueRow> issues = new ArrayList<>();
        for (Map.Entry<UUID, PassThroughAgg> entry : passByOrder.entrySet()) {
            UUID orderId = entry.getKey();
            PassThroughAgg pass = entry.getValue();
            VendorShopRiderPayment shop = shopByOrder.get(orderId);
            OrderClient.CashHolderContext ctx = contextByOrder.get(orderId);
            UUID vendorId = vendorByOrder.get(orderId);
            String vendorName = payeeDisplayNameService.forVendor(vendorId);
            String payMethod = ctx == null ? null : ctx.paymentMethod();
            boolean upi = isUpi(payMethod);
            BigDecimal rider = pass.amount();
            BigDecimal shopAmt = shop == null ? null : money(shop.getAmount());
            OrderClient.ShopRiderEconomics econ = economicsByOrder.get(orderId);
            BigDecimal buyerDelivery = econ == null ? null : money(econ.buyerDeliveryFee());

            if (shop == null && upi) {
                issues.add(issue(
                        orderId, pass.orderNumber(), vendorId, vendorName,
                        "PASS_THROUGH_SHOP_NOT_PAID_AGENT",
                        "KoyaKart paid shop — agent not marked paid",
                        rider, null, buyerDelivery, rider, payMethod));
            } else if (shop != null && shopAmt != null && rider.subtract(shopAmt).abs().compareTo(new BigDecimal("0.02")) > 0) {
                issues.add(issue(
                        orderId, pass.orderNumber(), vendorId, vendorName,
                        "AMOUNT_MISMATCH",
                        "Pass-through vs shop-paid amount mismatch",
                        rider, shopAmt, buyerDelivery, rider, payMethod));
            }
            if (upi && buyerDelivery != null && buyerDelivery.signum() > 0) {
                BigDecimal margin = buyerDelivery.subtract(rider).max(BigDecimal.ZERO);
                marginTotal = marginTotal.add(margin);
                if (vendorId != null) {
                    vendorAcc.computeIfAbsent(vendorId, VendorAccumulator::new).margin =
                            vendorAcc.get(vendorId).margin.add(margin);
                }
            }
        }

        for (Map.Entry<UUID, VendorShopRiderPayment> entry : shopByOrder.entrySet()) {
            UUID orderId = entry.getKey();
            if (passByOrder.containsKey(orderId)) {
                continue;
            }
            VendorShopRiderPayment shop = entry.getValue();
            OrderClient.CashHolderContext ctx = contextByOrder.get(orderId);
            boolean upi = isUpi(ctx == null ? null : ctx.paymentMethod());
            if (upi) {
                issues.add(issue(
                        orderId,
                        shop.getOrderNumber(),
                        shop.getVendorId(),
                        payeeDisplayNameService.forVendor(shop.getVendorId()),
                        "SHOP_PAID_NO_PASS_THROUGH",
                        "Shop paid agent — no KoyaKart pass-through settlement",
                        null,
                        money(shop.getAmount()),
                        economicsByOrder.get(orderId) == null
                                ? null
                                : money(economicsByOrder.get(orderId).buyerDeliveryFee()),
                        money(shop.getAmount()),
                        ctx == null ? null : ctx.paymentMethod()));
            }
        }

        issues.sort(Comparator.comparing(DeliveryPartnerReconciliationResponse.IssueRow::getKind)
                .thenComparing(DeliveryPartnerReconciliationResponse.IssueRow::getOrderNumber,
                        Comparator.nullsLast(String::compareTo)));
        boolean truncated = issues.size() > MAX_ISSUES;
        if (truncated) {
            issues = new ArrayList<>(issues.subList(0, MAX_ISSUES));
        }

        List<DeliveryPartnerReconciliationResponse.VendorRow> vendorRows = new ArrayList<>();
        for (Map.Entry<UUID, VendorAccumulator> entry : vendorAcc.entrySet()) {
            VendorAccumulator acc = entry.getValue();
            vendorRows.add(DeliveryPartnerReconciliationResponse.VendorRow.builder()
                    .vendorId(entry.getKey())
                    .vendorName(payeeDisplayNameService.forVendor(entry.getKey()))
                    .passThroughPaid(scale(acc.passPaid))
                    .shopPaidToAgents(scale(acc.shopPaid))
                    .passThroughTrips(acc.passTrips)
                    .shopPayTrips(acc.shopTrips)
                    .deliveryMargin(scale(acc.margin))
                    .build());
        }
        vendorRows.sort(Comparator.comparing(DeliveryPartnerReconciliationResponse.VendorRow::getPassThroughPaid)
                .reversed());

        return DeliveryPartnerReconciliationResponse.builder()
                .from(from)
                .to(to)
                .townId(townIdFilter)
                .platformPassThroughPaid(scale(platformPass))
                .shopsPaidToAgents(scale(shopsPaid))
                .deliveryMarginOnPassThrough(scale(marginTotal))
                .vendors(vendorRows)
                .issues(issues)
                .issuesTruncated(truncated)
                .build();
    }

    private static DeliveryPartnerReconciliationResponse.IssueRow issue(
            UUID orderId,
            String orderNumber,
            UUID vendorId,
            String vendorName,
            String kind,
            String kindLabel,
            BigDecimal passAmt,
            BigDecimal shopAmt,
            BigDecimal buyerDelivery,
            BigDecimal riderPay,
            String paymentMethod) {
        return DeliveryPartnerReconciliationResponse.IssueRow.builder()
                .orderId(orderId)
                .orderNumber(orderNumber)
                .vendorId(vendorId)
                .vendorName(vendorName)
                .kind(kind)
                .kindLabel(kindLabel)
                .passThroughAmount(passAmt)
                .shopPaidAmount(shopAmt)
                .buyerDeliveryFee(buyerDelivery)
                .riderPayAmount(riderPay)
                .paymentMethod(paymentMethod)
                .build();
    }

    private static boolean isUpi(String paymentMethod) {
        if (paymentMethod == null) {
            return false;
        }
        String m = paymentMethod.trim().toUpperCase();
        return "ONLINE".equals(m) || "UPI".equals(m);
    }

    private static BigDecimal money(BigDecimal value) {
        if (value == null) {
            return BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        }
        return value.setScale(2, RoundingMode.HALF_UP);
    }

    private static BigDecimal scale(BigDecimal value) {
        return money(value);
    }

    private static String firstNonBlank(String a, String b) {
        if (a != null && !a.isBlank()) {
            return a;
        }
        return b;
    }

    private record PassThroughAgg(BigDecimal amount, String orderNumber) {
    }

    private static final class VendorAccumulator {
        BigDecimal passPaid = BigDecimal.ZERO;
        BigDecimal shopPaid = BigDecimal.ZERO;
        BigDecimal margin = BigDecimal.ZERO;
        int passTrips;
        int shopTrips;

        VendorAccumulator(UUID ignored) {
        }
    }
}