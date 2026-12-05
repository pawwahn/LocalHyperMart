package com.hyperlocalmart.payment.service;

import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;
import com.hyperlocalmart.payment.client.DeliveryClient;
import com.hyperlocalmart.payment.client.OrderClient;
import com.hyperlocalmart.payment.client.TownClient;
import com.hyperlocalmart.payment.dto.request.RecordVendorShopRiderPaymentRequest;
import com.hyperlocalmart.payment.dto.response.VendorShopRiderPayWorkspaceResponse;
import com.hyperlocalmart.payment.entity.VendorShopRiderPayment;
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
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class VendorShopRiderPayService {

    private static final ZoneId IST = ZoneId.of("Asia/Kolkata");

    private final DeliveryClient deliveryClient;
    private final OrderClient orderClient;
    private final TownClient townClient;
    private final VendorShopRiderPaymentRepository paymentRepository;

    @Transactional(readOnly = true)
    public VendorShopRiderPayWorkspaceResponse workspace(
            UUID vendorId, UUID townId, LocalDate from, LocalDate to, UUID agentIdFilter) {
        LocalDate start = from != null ? from : LocalDate.now(IST).withDayOfMonth(1);
        LocalDate end = to != null ? to : LocalDate.now(IST);
        if (end.isBefore(start)) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Invalid date range");
        }
        BigDecimal rate = townRate(townId);
        List<DeliveryClient.AgentSummary> agents = deliveryClient.listVendorAgents(vendorId);

        List<VendorShopRiderPayWorkspaceResponse.AgentRow> agentRows = new ArrayList<>();
        for (DeliveryClient.AgentSummary agent : agents) {
            if (agentIdFilter != null && !agentIdFilter.equals(agent.agentId())) {
                continue;
            }
            List<DeliveryClient.VendorDirectCompletedTrip> trips = deliveryClient.listVendorDirectCompleted(
                    agent.agentId(), start, end, vendorId);
            List<DeliveryClient.VendorDirectCompletedTrip> eligible = filterPayableVendorDirectTrips(trips);
            if (eligible.isEmpty() && agentIdFilter == null) {
                continue;
            }
            List<UUID> orderIds = eligible.stream().map(DeliveryClient.VendorDirectCompletedTrip::orderId).toList();
            Map<UUID, BigDecimal> amountByOrder = orderClient.shopRiderPayByOrders(vendorId, orderIds);
            Map<UUID, VendorShopRiderPayment> paidByOrder = paymentRepository
                    .findByVendorIdAndOrderIdIn(vendorId, orderIds)
                    .stream()
                    .collect(Collectors.toMap(VendorShopRiderPayment::getOrderId, p -> p, (a, b) -> a));
            BigDecimal owed = BigDecimal.ZERO;
            BigDecimal paid = BigDecimal.ZERO;
            List<VendorShopRiderPayWorkspaceResponse.TripRow> tripRows = new ArrayList<>();
            for (DeliveryClient.VendorDirectCompletedTrip trip : eligible) {
                BigDecimal amount = money(amountByOrder.getOrDefault(trip.orderId(), rate));
                owed = owed.add(amount);
                VendorShopRiderPayment payment = paidByOrder.get(trip.orderId());
                boolean isPaid = payment != null;
                if (isPaid) {
                    paid = paid.add(money(payment.getAmount()));
                }
                tripRows.add(VendorShopRiderPayWorkspaceResponse.TripRow.builder()
                        .orderId(trip.orderId())
                        .orderNumber(trip.orderNumber())
                        .completedAt(trip.completedAt())
                        .amount(amount)
                        .paid(isPaid)
                        .paidAt(isPaid ? payment.getPaidAt() : null)
                        .paymentMethod(isPaid ? payment.getPaymentMethod() : null)
                        .build());
            }
            BigDecimal due = owed.subtract(paid).max(BigDecimal.ZERO).setScale(2, RoundingMode.HALF_UP);
            agentRows.add(VendorShopRiderPayWorkspaceResponse.AgentRow.builder()
                    .agentId(agent.agentId())
                    .agentName(agent.name())
                    .agentPhone(agent.phone())
                    .deliveries(eligible.size())
                    .owed(owed.setScale(2, RoundingMode.HALF_UP))
                    .paid(paid.setScale(2, RoundingMode.HALF_UP))
                    .due(due)
                    .trips(tripRows)
                    .build());
        }
        return VendorShopRiderPayWorkspaceResponse.builder()
                .vendorId(vendorId)
                .from(start.toString())
                .to(end.toString())
                .ratePerDelivery(rate)
                .agents(agentRows)
                .build();
    }

    @Transactional
    public VendorShopRiderPayWorkspaceResponse.TripRow recordPayment(
            UUID vendorId, UUID townId, UUID actorUserId, RecordVendorShopRiderPaymentRequest request) {
        if (paymentRepository.findByVendorIdAndOrderId(vendorId, request.getOrderId()).isPresent()) {
            throw new BusinessException(ErrorCode.CONFLICT, "Rider pay already recorded for this order");
        }
        List<DeliveryClient.VendorDirectCompletedTrip> trips = deliveryClient.listVendorDirectCompleted(
                request.getAgentId(), LocalDate.now(IST).minusYears(1), LocalDate.now(IST), vendorId);
        List<DeliveryClient.VendorDirectCompletedTrip> payable = filterPayableVendorDirectTrips(trips);
        DeliveryClient.VendorDirectCompletedTrip trip = payable.stream()
                .filter(t -> request.getOrderId().equals(t.orderId()))
                .findFirst()
                .orElseThrow(() -> new BusinessException(ErrorCode.VALIDATION_ERROR, "Order was not delivered by this agent for your shop"));
        Map<UUID, BigDecimal> snap =
                orderClient.shopRiderPayByOrders(vendorId, List.of(request.getOrderId()));
        BigDecimal fallback = snap.getOrDefault(request.getOrderId(), townRate(townId));
        BigDecimal amount = request.getAmount() != null ? money(request.getAmount()) : money(fallback);
        if (amount.compareTo(BigDecimal.ZERO) <= 0) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Amount must be more than ₹0");
        }
        LocalDate paidDay = request.getPaidOn() != null ? request.getPaidOn() : LocalDate.now(IST);
        Instant paidAt = paidDay.atStartOfDay(IST).plusHours(12).toInstant();
        VendorShopRiderPayment saved = paymentRepository.save(VendorShopRiderPayment.builder()
                .townId(townId)
                .vendorId(vendorId)
                .agentId(request.getAgentId())
                .orderId(request.getOrderId())
                .orderNumber(trip.orderNumber())
                .amount(amount)
                .paidAt(paidAt)
                .paymentMethod(trim(request.getPaymentMethod()))
                .note(trim(request.getNote()))
                .build());
        saved.setCreatedBy(actorUserId);
        saved.setUpdatedBy(actorUserId);
        return VendorShopRiderPayWorkspaceResponse.TripRow.builder()
                .orderId(saved.getOrderId())
                .orderNumber(saved.getOrderNumber())
                .completedAt(trip.completedAt())
                .amount(saved.getAmount())
                .paid(true)
                .paidAt(saved.getPaidAt())
                .paymentMethod(saved.getPaymentMethod())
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

    private BigDecimal townRate(UUID townId) {
        try {
            TownClient.VendorAgentDeliveryConfig cfg = townClient.vendorAgentDeliveryConfig(townId);
            if (cfg != null && cfg.enabled() && cfg.vendorAgentPayoutAmount() != null) {
                return money(cfg.vendorAgentPayoutAmount());
            }
        } catch (RuntimeException ignored) {
        }
        return BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
    }

    private static BigDecimal money(BigDecimal value) {
        if (value == null) {
            return BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        }
        return value.max(BigDecimal.ZERO).setScale(2, RoundingMode.HALF_UP);
    }

    private static String trim(String value) {
        if (value == null) {
            return null;
        }
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }
}