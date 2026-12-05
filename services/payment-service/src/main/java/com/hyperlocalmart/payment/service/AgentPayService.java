package com.hyperlocalmart.payment.service;

import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;
import com.hyperlocalmart.payment.client.DeliveryClient;
import com.hyperlocalmart.payment.client.OrderClient;
import com.hyperlocalmart.payment.client.TownClient;
import com.hyperlocalmart.payment.dto.response.AgentPaySummaryResponse;
import com.hyperlocalmart.payment.dto.response.AgentShopPayCalendarResponse;
import com.hyperlocalmart.payment.dto.response.DeliverySettlementCandidateView;
import com.hyperlocalmart.payment.dto.response.SettlementResponse;
import com.hyperlocalmart.payment.entity.SettlementPayeeType;
import com.hyperlocalmart.payment.entity.VendorShopRiderPayment;
import com.hyperlocalmart.payment.repository.VendorShopRiderPaymentRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class AgentPayService {

    private static final ZoneId IST = ZoneId.of("Asia/Kolkata");
    private static final int UNPAID_CAP = 40;
    /** Vendor-agent trips: rider is paid by the shop from vendor Payouts, not hub settlement. */
    private static final String SHOP_RIDER_PAY_SKIP = "Shop pays rider from vendor payout";

    private final DeliveryClient deliveryClient;
    private final TownClient townClient;
    private final DeliverySettlementService deliverySettlementService;
    private final SettlementService settlementService;
    private final VendorShopRiderPaymentRepository vendorShopRiderPaymentRepository;
    private final OrderClient orderClient;

    public AgentPaySummaryResponse.Payout acknowledge(UUID agentUserId, UUID settlementId) {
        DeliveryClient.AgentContext agent = deliveryClient.getAgentByUserId(agentUserId);
        return toPayout(settlementService.acknowledgeByAgent(agentUserId, agent.agentId(), settlementId));
    }

    public AgentPaySummaryResponse.Payout reportNotReceived(UUID agentUserId, UUID settlementId, String note) {
        DeliveryClient.AgentContext agent = deliveryClient.getAgentByUserId(agentUserId);
        return toPayout(settlementService.reportAgentNotReceived(agentUserId, agent.agentId(), settlementId, note));
    }

    public AgentPaySummaryResponse summary(UUID agentUserId, LocalDate from, LocalDate to) {
        DeliveryClient.AgentContext agent = deliveryClient.getAgentByUserId(agentUserId);
        LocalDate today = LocalDate.now(IST);
        LocalDate start = from != null ? from : today.withDayOfMonth(1);
        LocalDate end = to != null ? to : today;
        if (end.isBefore(start)) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Invalid date range");
        }

        TownClient.DeliveryPayoutConfig.Party party = null;
        try {
            TownClient.DeliveryPayoutConfig cfg = townClient.deliveryPayoutConfig(agent.townId());
            party = cfg == null ? null : cfg.agent();
        } catch (RuntimeException ignored) {
            // Rates stay zero if town config is down; job amounts still come from candidates.
        }

        boolean vendorShopAgent = agent.agentType() != null
                && "VENDOR".equalsIgnoreCase(agent.agentType());
        TownClient.VendorAgentDeliveryConfig vendorAgentCfg = null;
        if (vendorShopAgent) {
            try {
                vendorAgentCfg = townClient.vendorAgentDeliveryConfig(agent.townId());
            } catch (RuntimeException ignored) {
            }
        }
        boolean hubPayEnabled = party != null && party.enabled()
                && party.perOrder() != null && party.perOrder().enabled();
        boolean vendorPayEnabled = vendorShopAgent
                && vendorAgentCfg != null
                && vendorAgentCfg.enabled();
        boolean payEnabled = vendorPayEnabled || hubPayEnabled;
        String payModel = vendorShopAgent ? "VENDOR_SHOP" : "HUB_NETWORK";
        BigDecimal pickupRate = money(party == null || party.perOrder() == null ? null : party.perOrder().pickupAmount());
        BigDecimal lastMileRate = money(party == null || party.perOrder() == null ? null : party.perOrder().lastMileAmount());
        BigDecimal completedRate = money(
                party == null || party.perOrder() == null ? null : party.perOrder().completedOrderAmount());
        BigDecimal vendorDirectOrderRate = money(
                vendorAgentCfg == null ? null : vendorAgentCfg.vendorAgentPayoutAmount());

        if (vendorShopAgent) {
            return buildVendorShopAgentSummary(
                    agent, start, end, payEnabled, vendorDirectOrderRate, vendorAgentCfg != null && vendorAgentCfg.enabled());
        }

        DeliverySettlementCandidateView candidates = deliverySettlementService.listCandidates(
                agent.townId(), SettlementPayeeType.AGENT, agent.agentId(), start, end);

        BigDecimal earned = BigDecimal.ZERO;
        BigDecimal paid = BigDecimal.ZERO;
        BigDecimal paidByShop = BigDecimal.ZERO;
        long payable = 0;
        long settled = 0;
        long yourDeliveries = 0;
        List<AgentPaySummaryResponse.UnpaidOrder> unpaid = new java.util.ArrayList<>();
        for (DeliverySettlementCandidateView.Item item : candidates.getItems()) {
            String skip = item.getSkipReason();
            if (vendorShopAgent && SHOP_RIDER_PAY_SKIP.equals(skip)) {
                yourDeliveries++;
                payable++;
                BigDecimal amount = vendorDirectOrderRate;
                earned = earned.add(amount);
                if (unpaid.size() < UNPAID_CAP) {
                    unpaid.add(AgentPaySummaryResponse.UnpaidOrder.builder()
                            .orderId(item.getOrderId())
                            .orderNumber(item.getOrderNumber())
                            .deliveredAt(item.getDeliveredAt())
                            .amount(amount)
                            .pickupCompleted(item.isPickupCompleted())
                            .lastMileCompleted(item.isLastMileCompleted())
                            .build());
                }
                continue;
            }
            if (countsAsYourDelivery(skip)) {
                yourDeliveries++;
            }
            if (skip != null) {
                continue;
            }
            payable++;
            BigDecimal amount = money(item.getAmount());
            earned = earned.add(amount);
            if (item.isAlreadySettled()) {
                settled++;
                paid = paid.add(amount);
            } else if (unpaid.size() < UNPAID_CAP) {
                unpaid.add(AgentPaySummaryResponse.UnpaidOrder.builder()
                        .orderId(item.getOrderId())
                        .orderNumber(item.getOrderNumber())
                        .deliveredAt(item.getDeliveredAt())
                        .amount(amount)
                        .pickupCompleted(item.isPickupCompleted())
                        .lastMileCompleted(item.isLastMileCompleted())
                        .build());
            }
        }

        if (vendorShopAgent) {
            paidByShop = paidByShop.setScale(2, RoundingMode.HALF_UP);
            paid = paidByShop;
            settled = 0;
        }

        List<SettlementResponse> settlements = settlementService
                .list(agent.townId(), SettlementPayeeType.AGENT, agent.agentId(), null);
        List<AgentPaySummaryResponse.Payout> payouts = settlements.stream()
                .filter(row -> row.getDirection() != com.hyperlocalmart.payment.entity.SettlementDirection.COLLECTION)
                .filter(row -> overlaps(row, start, end))
                .sorted(Comparator.comparing(SettlementResponse::getCreatedAt, Comparator.nullsLast(Comparator.reverseOrder())))
                .map(this::toPayout)
                .toList();
        List<AgentPaySummaryResponse.PayerNotice> payerNotices = settlements.stream()
                .filter(row -> row.getDirection() == com.hyperlocalmart.payment.entity.SettlementDirection.COLLECTION)
                .filter(row -> row.getStatus() != com.hyperlocalmart.payment.entity.SettlementStatus.PAID)
                .filter(row -> row.getVendorPaymentRejectReason() != null && !row.getVendorPaymentRejectReason().isBlank())
                .map(row -> AgentPaySummaryResponse.PayerNotice.builder()
                        .settlementId(row.getId())
                        .reference(row.getServiceInvoiceNumber())
                        .amount(row.getNetAmount())
                        .comment(row.getVendorPaymentRejectReason())
                        .build())
                .toList();

        BigDecimal due = vendorShopAgent
                ? earned.subtract(paidByShop).max(BigDecimal.ZERO).setScale(2, RoundingMode.HALF_UP)
                : earned.subtract(paid).max(BigDecimal.ZERO).setScale(2, RoundingMode.HALF_UP);
        long unpaidCount = vendorShopAgent ? payable : payable - settled;

        return AgentPaySummaryResponse.builder()
                .agentId(agent.agentId())
                .agentName(agent.name())
                .townId(agent.townId())
                .from(start.toString())
                .to(end.toString())
                .payEnabled(payEnabled)
                .payModel(payModel)
                .pickupRate(pickupRate)
                .lastMileRate(lastMileRate)
                .completedOrderRate(completedRate)
                .vendorDirectOrderRate(vendorDirectOrderRate)
                .payableOrders(payable)
                .yourDeliveries(yourDeliveries)
                .unpaidOrderCount(unpaidCount)
                .earned(earned.setScale(2, RoundingMode.HALF_UP))
                .paid(paid.setScale(2, RoundingMode.HALF_UP))
                .paidByShop(vendorShopAgent ? paidByShop : null)
                .due(due)
                .unpaidOrders(unpaid)
                .payouts(payouts)
                .payerNotices(payerNotices)
                .build();
    }

    private AgentPaySummaryResponse.Payout toPayout(SettlementResponse row) {
        int orderCount = 0;
        if (row.getLines() != null) {
            orderCount = (int) row.getLines().stream()
                    .filter(line -> line.getOrderId() != null)
                    .count();
        }
        return AgentPaySummaryResponse.Payout.builder()
                .settlementId(row.getId())
                .status(row.getStatus() == null ? "" : row.getStatus().name())
                .periodStart(row.getPeriodStart() == null ? null : row.getPeriodStart().toString())
                .periodEnd(row.getPeriodEnd() == null ? null : row.getPeriodEnd().toString())
                .netAmount(money(row.getNetAmount()))
                .payoutMethod(row.getPayoutMethod())
                .transactionReference(row.getTransactionReference())
                .paidAt(row.getPaidAt())
                .orderCount(orderCount)
                .acknowledgedAt(row.getVendorAcknowledgedAt())
                .notReceivedAt(row.getVendorNotReceivedAt())
                .notReceivedNote(row.getVendorNotReceivedNote())
                .build();
    }

    private static boolean overlaps(SettlementResponse row, LocalDate from, LocalDate to) {
        LocalDate start = row.getPeriodStart();
        LocalDate end = row.getPeriodEnd();
        if (start == null || end == null) {
            return true;
        }
        return !end.isBefore(from) && !start.isAfter(to);
    }

    private AgentPaySummaryResponse buildVendorShopAgentSummary(
            DeliveryClient.AgentContext agent,
            LocalDate start,
            LocalDate end,
            boolean payEnabled,
            BigDecimal ratePerDelivery,
            boolean vendorDeliveryEnabled) {
        List<DeliveryClient.VendorDirectCompletedTrip> rawTrips = deliveryClient.listVendorDirectCompleted(
                agent.agentId(), start, end, null);
        List<DeliveryClient.VendorDirectCompletedTrip> trips = filterPayableVendorDirectTrips(rawTrips);
        Instant rangeStart = start.atStartOfDay(IST).toInstant();
        Instant rangeEnd = end.plusDays(1).atStartOfDay(IST).toInstant();
        List<VendorShopRiderPayment> payments = vendorShopRiderPaymentRepository
                .findByAgentIdAndPaidAtGreaterThanEqualAndPaidAtLessThan(agent.agentId(), rangeStart, rangeEnd);
        Map<UUID, VendorShopRiderPayment> paymentByOrder = new HashMap<>();
        for (VendorShopRiderPayment payment : payments) {
            paymentByOrder.putIfAbsent(payment.getOrderId(), payment);
        }
        for (DeliveryClient.VendorDirectCompletedTrip trip : trips) {
            vendorShopRiderPaymentRepository.findByVendorIdAndOrderId(trip.vendorId(), trip.orderId())
                    .ifPresent(p -> paymentByOrder.put(trip.orderId(), p));
        }

        Map<UUID, List<DeliveryClient.VendorDirectCompletedTrip>> byVendor = new HashMap<>();
        for (DeliveryClient.VendorDirectCompletedTrip trip : trips) {
            UUID vendorId = trip.vendorId();
            if (vendorId == null) {
                continue;
            }
            byVendor.computeIfAbsent(vendorId, ignored -> new ArrayList<>()).add(trip);
        }

        BigDecimal earned = BigDecimal.ZERO;
        BigDecimal paidByShop = BigDecimal.ZERO;
        long deliveries = 0;
        List<AgentPaySummaryResponse.VendorShopPayGroup> groups = new ArrayList<>();
        List<AgentPaySummaryResponse.UnpaidOrder> unpaid = new ArrayList<>();
        Map<UUID, Map<UUID, BigDecimal>> riderPayByVendor = new HashMap<>();

        for (Map.Entry<UUID, List<DeliveryClient.VendorDirectCompletedTrip>> entry : byVendor.entrySet()) {
            UUID vendorId = entry.getKey();
            List<DeliveryClient.VendorDirectCompletedTrip> vendorTrips = entry.getValue();
            DeliveryClient.VendorDirectCompletedTrip sample = vendorTrips.getFirst();
            List<UUID> vendorOrderIds =
                    vendorTrips.stream().map(DeliveryClient.VendorDirectCompletedTrip::orderId).toList();
            Map<UUID, BigDecimal> amountByOrder = riderPayByVendor.computeIfAbsent(
                    vendorId, id -> orderClient.shopRiderPayByOrders(id, vendorOrderIds));
            BigDecimal shopEarned = BigDecimal.ZERO;
            BigDecimal shopPaid = BigDecimal.ZERO;
            List<AgentPaySummaryResponse.VendorShopTrip> tripLines = new ArrayList<>();
            for (DeliveryClient.VendorDirectCompletedTrip trip : vendorTrips) {
                deliveries++;
                BigDecimal amount = money(amountByOrder.getOrDefault(trip.orderId(), ratePerDelivery));
                shopEarned = shopEarned.add(amount);
                earned = earned.add(amount);
                VendorShopRiderPayment payment = paymentByOrder.get(trip.orderId());
                boolean paid = payment != null;
                if (paid) {
                    BigDecimal paidAmount = money(payment.getAmount());
                    shopPaid = shopPaid.add(paidAmount);
                    paidByShop = paidByShop.add(paidAmount);
                } else if (unpaid.size() < UNPAID_CAP) {
                    unpaid.add(AgentPaySummaryResponse.UnpaidOrder.builder()
                            .orderId(trip.orderId())
                            .orderNumber(trip.orderNumber())
                            .deliveredAt(trip.completedAt())
                            .amount(amount)
                            .pickupCompleted(false)
                            .lastMileCompleted(true)
                            .build());
                }
                tripLines.add(AgentPaySummaryResponse.VendorShopTrip.builder()
                        .orderId(trip.orderId())
                        .orderNumber(trip.orderNumber())
                        .completedAt(trip.completedAt())
                        .amount(amount)
                        .paidByShop(paid)
                        .paidAt(paid ? payment.getPaidAt() : null)
                        .build());
            }
            BigDecimal shopDue = shopEarned.subtract(shopPaid).max(BigDecimal.ZERO).setScale(2, RoundingMode.HALF_UP);
            groups.add(AgentPaySummaryResponse.VendorShopPayGroup.builder()
                    .vendorId(vendorId)
                    .shopName(sample.shopName())
                    .shopPhone(sample.shopPhone())
                    .deliveriesCompleted(vendorTrips.size())
                    .earned(shopEarned.setScale(2, RoundingMode.HALF_UP))
                    .paidByShop(shopPaid.setScale(2, RoundingMode.HALF_UP))
                    .due(shopDue)
                    .trips(tripLines)
                    .build());
        }

        groups.sort(Comparator.comparing(AgentPaySummaryResponse.VendorShopPayGroup::getShopName,
                Comparator.nullsLast(String.CASE_INSENSITIVE_ORDER)));

        BigDecimal due = earned.subtract(paidByShop).max(BigDecimal.ZERO).setScale(2, RoundingMode.HALF_UP);
        long paidTripCount = trips.stream().filter(t -> paymentByOrder.containsKey(t.orderId())).count();
        long unpaidCount = deliveries - paidTripCount;

        return AgentPaySummaryResponse.builder()
                .agentId(agent.agentId())
                .agentName(agent.name())
                .townId(agent.townId())
                .from(start.toString())
                .to(end.toString())
                .payEnabled(payEnabled && vendorDeliveryEnabled)
                .payModel("VENDOR_SHOP")
                .pickupRate(BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP))
                .lastMileRate(BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP))
                .completedOrderRate(BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP))
                .vendorDirectOrderRate(ratePerDelivery)
                .payableOrders(deliveries)
                .yourDeliveries(deliveries)
                .unpaidOrderCount(Math.max(0, unpaidCount))
                .earned(earned.setScale(2, RoundingMode.HALF_UP))
                .paid(paidByShop.setScale(2, RoundingMode.HALF_UP))
                .paidByShop(paidByShop.setScale(2, RoundingMode.HALF_UP))
                .due(due)
                .unpaidOrders(unpaid)
                .payouts(List.of())
                .payerNotices(List.of())
                .vendorShops(groups)
                .build();
    }

    public AgentShopPayCalendarResponse shopPayCalendar(UUID agentUserId, LocalDate from, LocalDate to) {
        DeliveryClient.AgentContext agent = deliveryClient.getAgentByUserId(agentUserId);
        if (agent.agentType() == null || !"VENDOR".equalsIgnoreCase(agent.agentType())) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Shop pay calendar is only for vendor delivery agents");
        }
        LocalDate today = LocalDate.now(IST);
        LocalDate start = from != null ? from : today.withDayOfMonth(1);
        LocalDate end = to != null ? to : today;
        if (end.isBefore(start)) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Invalid date range");
        }
        TownClient.VendorAgentDeliveryConfig vendorAgentCfg = null;
        try {
            vendorAgentCfg = townClient.vendorAgentDeliveryConfig(agent.townId());
        } catch (RuntimeException ignored) {
        }
        BigDecimal vendorDirectOrderRate = money(
                vendorAgentCfg == null ? null : vendorAgentCfg.vendorAgentPayoutAmount());
        boolean vendorDeliveryEnabled = vendorAgentCfg != null && vendorAgentCfg.enabled();
        AgentPaySummaryResponse summary = buildVendorShopAgentSummary(
                agent,
                start,
                end,
                vendorDeliveryEnabled,
                vendorDirectOrderRate,
                vendorDeliveryEnabled);
        Map<LocalDate, List<AgentShopPayCalendarResponse.Trip>> byDay = new HashMap<>();
        for (AgentPaySummaryResponse.VendorShopPayGroup shop : summary.getVendorShops()) {
            for (AgentPaySummaryResponse.VendorShopTrip trip : shop.getTrips()) {
                if (trip.getCompletedAt() == null) {
                    continue;
                }
                LocalDate day = trip.getCompletedAt().atZone(IST).toLocalDate();
                byDay.computeIfAbsent(day, ignored -> new ArrayList<>()).add(
                        AgentShopPayCalendarResponse.Trip.builder()
                                .orderId(trip.getOrderId())
                                .orderNumber(trip.getOrderNumber())
                                .vendorId(shop.getVendorId())
                                .shopName(shop.getShopName())
                                .shopPhone(shop.getShopPhone())
                                .completedAt(trip.getCompletedAt())
                                .amount(trip.getAmount())
                                .paidByShop(trip.isPaidByShop())
                                .paidAt(trip.getPaidAt())
                                .build());
            }
        }
        List<AgentShopPayCalendarResponse.Day> days = new ArrayList<>();
        for (LocalDate day = start; !day.isAfter(end); day = day.plusDays(1)) {
            List<AgentShopPayCalendarResponse.Trip> trips = byDay.getOrDefault(day, List.of());
            BigDecimal earned = BigDecimal.ZERO;
            BigDecimal paid = BigDecimal.ZERO;
            for (AgentShopPayCalendarResponse.Trip trip : trips) {
                earned = earned.add(money(trip.getAmount()));
                if (trip.isPaidByShop()) {
                    paid = paid.add(money(trip.getAmount()));
                }
            }
            BigDecimal due = earned.subtract(paid).max(BigDecimal.ZERO).setScale(2, RoundingMode.HALF_UP);
            days.add(AgentShopPayCalendarResponse.Day.builder()
                    .date(day.toString())
                    .earned(earned.setScale(2, RoundingMode.HALF_UP))
                    .paidByShop(paid.setScale(2, RoundingMode.HALF_UP))
                    .due(due)
                    .tripCount(trips.size())
                    .trips(trips)
                    .build());
        }
        return AgentShopPayCalendarResponse.builder()
                .agentId(agent.agentId())
                .from(start.toString())
                .to(end.toString())
                .earned(summary.getEarned())
                .paidByShop(summary.getPaidByShop())
                .due(summary.getDue())
                .days(days)
                .build();
    }

    private List<DeliveryClient.VendorDirectCompletedTrip> filterPayableVendorDirectTrips(
            List<DeliveryClient.VendorDirectCompletedTrip> rawTrips) {
        if (rawTrips == null || rawTrips.isEmpty()) {
            return List.of();
        }
        List<OrderClient.VendorAgentPayTrip> refs = rawTrips.stream()
                .filter(t -> t.orderId() != null)
                .map(t -> new OrderClient.VendorAgentPayTrip(t.orderId(), t.vendorSubOrderId(), t.vendorId()))
                .toList();
        Set<String> payable = orderClient.resolveVendorAgentPayTrips(refs).stream()
                .map(OrderClient.VendorAgentPayTrip::key)
                .collect(Collectors.toSet());
        return rawTrips.stream()
                .filter(t -> t.orderId() != null
                        && payable.contains(OrderClient.VendorAgentPayTrip.key(
                                t.orderId(), t.vendorSubOrderId(), t.vendorId())))
                .toList();
    }

    private static boolean countsAsYourDelivery(String skipReason) {
        if (skipReason == null) {
            return true;
        }
        return SHOP_RIDER_PAY_SKIP.equals(skipReason)
                || "Shop delivery pay is not enabled for this town".equals(skipReason)
                || "Pay is ₹0".equals(skipReason);
    }

    private static BigDecimal money(BigDecimal value) {
        if (value == null) {
            return BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        }
        return value.max(BigDecimal.ZERO).setScale(2, RoundingMode.HALF_UP);
    }
}
