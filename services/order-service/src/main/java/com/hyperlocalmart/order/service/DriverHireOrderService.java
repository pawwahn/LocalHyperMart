package com.hyperlocalmart.order.service;

import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;
import com.hyperlocalmart.order.client.HireDriverClient;
import com.hyperlocalmart.order.client.HireDriverClient.HireDriverCard;
import com.hyperlocalmart.order.client.NotificationClient;
import com.hyperlocalmart.order.client.PaymentClient;
import com.hyperlocalmart.order.client.TownClient;
import com.hyperlocalmart.order.driverhire.DriverHireInviteStatus;
import com.hyperlocalmart.order.driverhire.DriverHireOrderStatus;
import com.hyperlocalmart.order.driverhire.DriverHireSearchContext;
import com.hyperlocalmart.order.dto.driverhire.DriverHireAvailableDriversResponse;
import com.hyperlocalmart.order.driverhire.DriverHireFareEstimator;
import com.hyperlocalmart.order.driverhire.DriverHireOtpPurpose;
import com.hyperlocalmart.order.driverhire.DriverHireOtpService;
import com.hyperlocalmart.order.driverhire.DriverHireRouteUtil;
import com.hyperlocalmart.order.driverhire.DriverHireScheduleRisk;
import com.hyperlocalmart.order.driverhire.DriverHireTripType;
import com.hyperlocalmart.order.client.TownClient.DriverHireRoutePolicy;
import com.hyperlocalmart.order.dto.driverhire.*;
import com.hyperlocalmart.order.dto.response.OrderInternalSnapshotResponse;
import com.hyperlocalmart.order.dto.response.PaymentInfoResponse;
import com.hyperlocalmart.order.entity.*;
import com.hyperlocalmart.order.entity.OrderStatus;
import com.hyperlocalmart.order.entity.PaymentStatus;
import com.hyperlocalmart.order.repository.DriverHireDaySeqRepository;
import com.hyperlocalmart.order.repository.DriverHireInviteRepository;
import com.hyperlocalmart.order.repository.DriverHireOrderRatingRepository;
import com.hyperlocalmart.order.repository.DriverHireOrderRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.Locale;
import java.util.*;
import java.util.stream.Collectors;

@Slf4j
@Service
@RequiredArgsConstructor
public class DriverHireOrderService {

    private static final ZoneId IST = ZoneId.of("Asia/Kolkata");
    private static final DateTimeFormatter TRIP_WHEN =
            DateTimeFormatter.ofPattern("dd-MMM HH:mm", Locale.ENGLISH).withZone(IST);
    private static final int ACCEPTANCE_SECONDS = 120;

    private final DriverHireOrderRepository orderRepository;
    private final DriverHireInviteRepository inviteRepository;
    private final DriverHireDaySeqRepository daySeqRepository;
    private final HireDriverClient hireDriverClient;
    private final TownClient townClient;
    private final PaymentClient paymentClient;
    private final NotificationClient notificationClient;
    private final DriverHireOtpService otpService;
    private final DriverHireDriverSearchService driverSearchService;
    private final DriverHireOrderRatingRepository ratingRepository;

    @Transactional(readOnly = true)
    public DriverHireAvailableDriversResponse availableDrivers(
            UUID townId,
            Instant tripStartAt,
            Boolean haltingRequired,
            Double latitude,
            Double longitude,
            BigDecimal searchRadiusKm) {
        return driverSearchService.findAvailable(
                townId, tripStartAt, haltingRequired, latitude, longitude, searchRadiusKm);
    }

    @Transactional
    public DriverHireOrderResponse place(UUID buyerId, String buyerPhone, PlaceDriverHireOrderRequest request) {
        if (!townClient.isDriverHireEnabled(request.getTownId())) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "Hire a driver is not available in this town");
        }
        BigDecimal fee = townClient.driverHireBookingFee(request.getTownId());
        if (fee.compareTo(BigDecimal.ZERO) <= 0) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Town booking fee is not configured");
        }
        DriverHireSearchContext searchCtx = driverSearchService.resolveContextForBooking(
                request.getTownId(),
                request.getSearchLatitude(),
                request.getSearchLongitude(),
                request.getSearchRadiusKm());
        validateDrivers(request.getTownId(), request.getTripStartAt(), request.getDriverUserIds(), searchCtx);
        validateRouteCoordinates(request);
        validateTripStartInFuture(request.getTripStartAt());

        DriverHireTripType tripType =
                request.getTripType() == null ? DriverHireTripType.ROUND_TRIP : request.getTripType();
        Instant returnAt = request.getReturnAt();
        if (tripType == DriverHireTripType.ONE_WAY) {
            returnAt = null;
        }
        Instant hireEndAt = hireEndAt(tripType, returnAt, request.getTripEndAt());
        if (tripType == DriverHireTripType.ROUND_TRIP) {
            if (hireEndAt == null) {
                throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Set return date and time for round trips");
            }
            if (!hireEndAt.isAfter(request.getTripStartAt())) {
                throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Return time must be after trip start");
            }
        }
        DriverHireScheduleRisk.Result scheduleRisk = evaluateScheduleRisk(request, tripType, hireEndAt);
        if (scheduleRisk.scheduleRiskWarning()
                && !Boolean.TRUE.equals(request.getScheduleRiskAcknowledged())) {
            throw new BusinessException(
                    ErrorCode.VALIDATION_ERROR,
                    scheduleRisk.scheduleRiskMessage() == null
                            ? "Acknowledge the schedule warning before booking"
                            : scheduleRisk.scheduleRiskMessage());
        }

        DriverHireOrder order = DriverHireOrder.builder()
                .orderNumber(nextNumber(LocalDate.now(IST)))
                .townId(request.getTownId())
                .buyerId(buyerId)
                .buyerPhone(buyerPhone == null ? "" : buyerPhone.trim())
                .status(DriverHireOrderStatus.AWAITING_PAYMENT)
                .paymentStatus("PENDING")
                .platformFeeAmount(fee.setScale(2, RoundingMode.HALF_UP))
                .pickupText(request.getPickupText().trim())
                .dropText(request.getDropText().trim())
                .pickupLatitude(BigDecimal.valueOf(request.getPickupLatitude()).setScale(6, RoundingMode.HALF_UP))
                .pickupLongitude(BigDecimal.valueOf(request.getPickupLongitude()).setScale(6, RoundingMode.HALF_UP))
                .dropLatitude(BigDecimal.valueOf(request.getDropLatitude()).setScale(6, RoundingMode.HALF_UP))
                .dropLongitude(BigDecimal.valueOf(request.getDropLongitude()).setScale(6, RoundingMode.HALF_UP))
                .routeOneWayKm(BigDecimal.valueOf(scheduleRisk.oneWayKm()).setScale(2, RoundingMode.HALF_UP))
                .scheduleRiskWarning(scheduleRisk.scheduleRiskWarning())
                .scheduleRiskMessage(scheduleRisk.scheduleRiskMessage())
                .tripType(tripType)
                .tripStartAt(request.getTripStartAt())
                .tripEndAt(request.getTripEndAt())
                .returnAt(returnAt)
                .placedAt(Instant.now())
                .searchRadiusKm(searchCtx.searchRadiusKm())
                .build();
        if (driverSearchService.hasGeoAnchor(searchCtx)) {
            order.setSearchLatitude(BigDecimal.valueOf(searchCtx.anchorLatitude()).setScale(6, RoundingMode.HALF_UP));
            order.setSearchLongitude(BigDecimal.valueOf(searchCtx.anchorLongitude()).setScale(6, RoundingMode.HALF_UP));
        }
        order.setCreatedBy(buyerId);
        order.setUpdatedBy(buyerId);
        orderRepository.save(order);

        createInvites(order.getId(), 1, request.getDriverUserIds());

        boolean useWallet = request.getUseWallet() == null || request.getUseWallet();
        applyWalletTowardBookingFee(order, buyerId, useWallet);
        orderRepository.save(order);

        PaymentInfoResponse payment = initiateBookingFeePayment(
                buyerId, order, gateway(request.getPaymentGateway()), order.getId() + "-driver-hire");
        if (payment == null) {
            markOnlinePaid(order.getId(), buyerId);
            order = orderRepository.findById(order.getId()).orElseThrow();
        }
        DriverHireOrderResponse response = toResponse(order);
        response.setPayment(payment);
        return response;
    }

    @Transactional
    public void markOnlinePaid(UUID orderId, UUID buyerId) {
        DriverHireOrder order = orderRepository.findByIdAndBuyerId(orderId, buyerId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Booking not found"));
        if (order.getStatus() != DriverHireOrderStatus.AWAITING_PAYMENT) {
            return;
        }
        order.setPaymentStatus("PAID");
        order.setStatus(DriverHireOrderStatus.DRIVER_ACCEPTANCE_PENDING);
        order.setAcceptanceRound(1);
        order.setAcceptanceDeadlineAt(Instant.now().plus(ACCEPTANCE_SECONDS, ChronoUnit.SECONDS));
        order.setUpdatedBy(buyerId);
        orderRepository.save(order);
        notifyInvitedDrivers(order, 1);
    }

    @Transactional
    public void markOnlineFailed(UUID orderId, UUID buyerId) {
        DriverHireOrder order = orderRepository.findByIdAndBuyerId(orderId, buyerId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Booking not found"));
        if (order.getStatus() != DriverHireOrderStatus.AWAITING_PAYMENT) {
            return;
        }
        refundWalletIfApplied(order, buyerId, "Online payment failed");
        order.setPaymentStatus("FAILED");
        order.setUpdatedBy(buyerId);
        orderRepository.save(order);
    }

    @Transactional
    public PaymentInfoResponse retryBookingPayment(
            UUID buyerId, UUID orderId, String idempotencyKey, String gateway) {
        DriverHireOrder order = orderRepository.findByIdAndBuyerId(orderId, buyerId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Booking not found"));
        if (order.getStatus() != DriverHireOrderStatus.AWAITING_PAYMENT) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "This booking is not waiting for payment");
        }
        String key = idempotencyKey == null || idempotencyKey.isBlank()
                ? order.getId() + "-driver-hire-retry"
                : idempotencyKey;
        BigDecimal due = bookingFeeDueOnline(order);
        if (due.compareTo(BigDecimal.ZERO) <= 0) {
            markOnlinePaid(orderId, buyerId);
            throw new BusinessException(ErrorCode.CONFLICT, "Booking fee is already covered");
        }
        applyWalletTowardBookingFee(order, buyerId, true);
        orderRepository.save(order);
        due = bookingFeeDueOnline(order);
        return paymentClient.initiatePayment(
                buyerId,
                order.getId(),
                order.getTownId(),
                gateway(gateway),
                key,
                order.getBuyerPhone(),
                due,
                order.getOrderNumber(),
                "PAYMENT_PENDING",
                "ONLINE");
    }

    @Transactional
    public DriverHireOrderResponse syncBookingPayment(UUID buyerId, UUID orderId) {
        DriverHireOrder order = orderRepository.findByIdAndBuyerId(orderId, buyerId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Booking not found"));
        if (order.getStatus() != DriverHireOrderStatus.AWAITING_PAYMENT) {
            return toResponse(order);
        }
        paymentClient.reconcileOrderFromGateway(buyerId, orderId);
        BigDecimal captured = paymentClient.sumSuccessfulPaymentsForOrder(orderId);
        if (captured == null) {
            captured = BigDecimal.ZERO;
        }
        BigDecimal walletApplied = walletAppliedOnOrder(order);
        BigDecimal paidTotal = captured.add(walletApplied);
        if (paidTotal.compareTo(order.getPlatformFeeAmount()) < 0) {
            throw new BusinessException(
                    ErrorCode.CONFLICT,
                    "Payment not completed yet. Pay the booking fee, or try again in a moment if you just paid.");
        }
        markOnlinePaid(orderId, buyerId);
        return toResponse(orderRepository.findByIdAndBuyerId(orderId, buyerId).orElseThrow());
    }

    @Transactional
    public DriverHireOrderResponse inviteMore(UUID buyerId, UUID orderId, DriverHireInviteMoreRequest request) {
        DriverHireOrder order = orderRepository.findByIdAndBuyerId(orderId, buyerId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Booking not found"));
        if (order.getStatus() != DriverHireOrderStatus.DRIVER_ACCEPTANCE_PENDING) {
            throw new BusinessException(ErrorCode.CONFLICT, "Cannot invite more drivers in this state");
        }
        if (order.getAssignedDriverUserId() != null) {
            throw new BusinessException(ErrorCode.CONFLICT, "A driver is already assigned");
        }
        if (order.getAcceptanceRound() >= order.getAcceptanceRoundLimit()) {
            order.setAcceptanceExhausted(true);
            orderRepository.save(order);
            throw new BusinessException(ErrorCode.CONFLICT, "Maximum invite rounds reached — retry later or refund");
        }
        Instant now = Instant.now();
        if (order.getAcceptanceDeadlineAt() != null && order.getAcceptanceDeadlineAt().isAfter(now)) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Wait for the current round to finish");
        }
        DriverHireSearchContext searchCtx = searchContextForOrder(order, request.getSearchRadiusKm());
        validateDrivers(order.getTownId(), order.getTripStartAt(), request.getDriverUserIds(), searchCtx);
        order.setSearchRadiusKm(searchCtx.searchRadiusKm());
        orderRepository.save(order);
        int nextRound = order.getAcceptanceRound() + 1;
        createInvites(order.getId(), nextRound, request.getDriverUserIds());
        order.setAcceptanceRound(nextRound);
        order.setAcceptanceDeadlineAt(now.plus(ACCEPTANCE_SECONDS, ChronoUnit.SECONDS));
        order.setAcceptanceExhausted(nextRound >= order.getAcceptanceRoundLimit());
        order.setUpdatedBy(buyerId);
        orderRepository.save(order);
        notifyInvitedDrivers(order, nextRound);
        return toResponse(order);
    }

    @Transactional
    public DriverHireOrderResponse accept(UUID driverUserId, UUID orderId, boolean noShowPenaltyAcknowledged) {
        if (!noShowPenaltyAcknowledged) {
            throw new BusinessException(
                    ErrorCode.VALIDATION_ERROR,
                    "Accept the no-show penalty terms before accepting this trip");
        }
        DriverHireOrder current = orderRepository.findById(orderId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Booking not found"));
        DriverHireInvite invite = inviteRepository
                .findByOrderIdAndDriverUserIdAndRoundNo(orderId, driverUserId, current.getAcceptanceRound())
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "No invite for this ride"));
        if (invite.getInviteStatus() != DriverHireInviteStatus.PENDING) {
            throw new BusinessException(ErrorCode.CONFLICT, "Invite already handled");
        }
        HireDriverClient.AcceptDutyEligibility eligibility =
                hireDriverClient.acceptDutyEligibility(driverUserId, current.getTownId());
        if (!eligibility.eligible()) {
            String msg = eligibility.message() == null || eligibility.message().isBlank()
                    ? "Top up your refundable security deposit before accepting trips"
                    : eligibility.message();
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, msg);
        }
        int claimed = orderRepository.claimForDriver(orderId, driverUserId);
        if (claimed != 1) {
            inviteRepository.markOthersMissed(orderId, driverUserId);
            throw new BusinessException(ErrorCode.CONFLICT, "Another driver accepted this ride");
        }
        inviteRepository.markAccepted(orderId, driverUserId);
        inviteRepository.markOthersMissed(orderId, driverUserId);
        invite.setNoShowTermsAcknowledgedAt(Instant.now());
        invite.setRespondedAt(Instant.now());
        inviteRepository.save(invite);

        DriverHireOrder order = orderRepository.findById(orderId).orElseThrow();
        Map<UUID, HireDriverCard> cards = hireDriverClient.cards(List.of(driverUserId));
        HireDriverCard driver = cards.get(driverUserId);
        notificationClient.notifyDriverHireAssigned(
                order.getTownId(),
                order.getId(),
                order.getBuyerId(),
                order.getBuyerPhone(),
                order.getOrderNumber(),
                driver == null ? "Driver" : driver.displayName());
        var dutyPolicy = townClient.resolveDriverHireDutyPolicy(order.getTownId());
        BigDecimal penalty = dutyPolicy.noShowPenaltyAmount() == null
                ? BigDecimal.ZERO
                : dutyPolicy.noShowPenaltyAmount();
        String penaltyText = penalty.setScale(2, RoundingMode.HALF_UP).toPlainString();
        notificationClient.notifyDriverHireDutyAccepted(
                order.getTownId(),
                order.getId(),
                driverUserId,
                order.getOrderNumber(),
                TRIP_WHEN.format(order.getTripStartAt()),
                penaltyText);
        notifyOtherDriversRideTaken(order, driverUserId);
        try {
            hireDriverClient.blockBookingDates(driverUserId, order.getId(), tripBlockDates(order));
        } catch (RuntimeException ex) {
            log.warn("Could not block driver calendar orderId={}: {}", order.getId(), ex.toString());
        }
        return toResponse(order);
    }

    private static List<LocalDate> tripBlockDates(DriverHireOrder order) {
        LocalDate start = LocalDate.ofInstant(order.getTripStartAt(), IST);
        LocalDate end = order.getReturnAt() != null ? LocalDate.ofInstant(order.getReturnAt(), IST) : start;
        if (end.isBefore(start)) {
            end = start;
        }
        List<LocalDate> days = new ArrayList<>();
        for (LocalDate d = start; !d.isAfter(end); d = d.plusDays(1)) {
            days.add(d);
        }
        return days;
    }

    @Transactional
    public DriverHireOrderResponse reject(UUID driverUserId, UUID orderId) {
        int round = latestRound(orderId, driverUserId);
        DriverHireInvite invite = inviteRepository
                .findByOrderIdAndDriverUserIdAndRoundNo(orderId, driverUserId, round)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "No invite for this ride"));
        if (invite.getInviteStatus() != DriverHireInviteStatus.PENDING) {
            return toResponse(orderRepository.findById(orderId).orElseThrow());
        }
        invite.setInviteStatus(DriverHireInviteStatus.REJECTED);
        invite.setRespondedAt(Instant.now());
        inviteRepository.save(invite);
        return toResponse(orderRepository.findById(orderId).orElseThrow());
    }

    @Transactional
    public DriverHireOrderResponse requestTripStart(UUID driverUserId, UUID orderId) {
        DriverHireOrder order = requireAssignedDriver(orderId, driverUserId);
        if (order.getStatus() != DriverHireOrderStatus.DRIVER_ASSIGNED) {
            throw new BusinessException(ErrorCode.CONFLICT, "Trip cannot be started in this state");
        }
        String otp = otpService.issueTripOtp(orderId, DriverHireOtpPurpose.START);
        notificationClient.notifyDriverHireTripOtp(
                order.getTownId(),
                order.getId(),
                order.getBuyerId(),
                order.getBuyerPhone(),
                order.getOrderNumber(),
                otp);
        return toResponse(order);
    }

    @Transactional
    public DriverHireOrderResponse verifyTripStart(UUID driverUserId, UUID orderId, String otp) {
        DriverHireOrder order = requireAssignedDriver(orderId, driverUserId);
        otpService.verifyTripOtp(orderId, otp, DriverHireOtpPurpose.START);
        order.setStatus(DriverHireOrderStatus.TRIP_IN_PROGRESS);
        order.setTripStartedAt(Instant.now());
        order.setUpdatedBy(driverUserId);
        orderRepository.save(order);
        BigDecimal driverFee = townClient.driverHireDriverBookingFee(order.getTownId());
        paymentClient.recordDriverHirePerRideFee(
                order.getId(),
                order.getTownId(),
                driverUserId,
                order.getOrderNumber(),
                driverFee);
        return toResponse(order);
    }

    @Transactional
    public DriverHireOrderResponse requestTripComplete(UUID driverUserId, UUID orderId) {
        DriverHireOrder order = requireAssignedDriver(orderId, driverUserId);
        if (order.getStatus() != DriverHireOrderStatus.TRIP_IN_PROGRESS) {
            throw new BusinessException(ErrorCode.CONFLICT, "Trip cannot be ended in this state");
        }
        String otp = otpService.issueTripOtp(orderId, DriverHireOtpPurpose.COMPLETE);
        notificationClient.notifyDriverHireTripCompleteOtp(
                order.getTownId(),
                order.getId(),
                order.getBuyerId(),
                order.getBuyerPhone(),
                order.getOrderNumber(),
                otp);
        return toResponse(order);
    }

    @Transactional
    public DriverHireOrderResponse completeTrip(UUID driverUserId, UUID orderId, String otp) {
        DriverHireOrder order = requireAssignedDriver(orderId, driverUserId);
        if (order.getStatus() != DriverHireOrderStatus.TRIP_IN_PROGRESS) {
            throw new BusinessException(ErrorCode.CONFLICT, "Trip is not in progress");
        }
        otpService.verifyTripOtp(orderId, otp, DriverHireOtpPurpose.COMPLETE);
        order.setStatus(DriverHireOrderStatus.COMPLETED);
        order.setCompletedAt(Instant.now());
        order.setUpdatedBy(driverUserId);
        orderRepository.save(order);
        notificationClient.notifyOrderStatusUpdated(
                order.getTownId(),
                order.getId(),
                order.getBuyerId(),
                order.getBuyerPhone(),
                order.getOrderNumber(),
                "Trip done — open the app to rate your driver",
                "Driver hire");
        return toResponse(order);
    }

    @Transactional
    public DriverHireOrderResponse refundBookingFee(UUID buyerId, UUID orderId) {
        DriverHireOrder order = orderRepository.findByIdAndBuyerId(orderId, buyerId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Booking not found"));
        if (order.isRefundCredited()) {
            return toResponse(order);
        }
        if (order.getAssignedDriverUserId() != null) {
            throw new BusinessException(ErrorCode.CONFLICT, "Cannot refund after a driver is assigned");
        }
        if (!"PAID".equals(order.getPaymentStatus())) {
            throw new BusinessException(ErrorCode.CONFLICT, "No paid booking fee to refund");
        }
        paymentClient.creditWallet(
                buyerId,
                order.getPlatformFeeAmount(),
                "DRIVER_HIRE_REFUND",
                order.getId(),
                order.getId(),
                null,
                "Hire driver booking fee refund " + order.getOrderNumber());
        order.setRefundCredited(true);
        order.setStatus(DriverHireOrderStatus.REFUNDED);
        order.setUpdatedBy(buyerId);
        orderRepository.save(order);
        return toResponse(order);
    }

    @Transactional(readOnly = true)
    public List<DriverHireOrderResponse> buyerOrders(UUID buyerId, UUID townId) {
        return orderRepository.findByBuyerIdAndTownIdOrderByPlacedAtDesc(buyerId, townId).stream()
                .map(this::toResponse)
                .toList();
    }

    @Transactional(readOnly = true)
    public DriverHireOrderResponse buyerOrder(UUID buyerId, UUID orderId) {
        DriverHireOrder order = orderRepository.findByIdAndBuyerId(orderId, buyerId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Booking not found"));
        return enrichBuyerRating(toResponse(order));
    }

    @Transactional(readOnly = true)
    public List<DriverHireOrderResponse> driverOpenInvites(UUID driverUserId) {
        return inviteRepository
                .findByDriverUserIdAndInviteStatusOrderByCreatedAtDesc(driverUserId, DriverHireInviteStatus.PENDING)
                .stream()
                .map(inv -> orderRepository.findById(inv.getOrderId()).orElse(null))
                .filter(Objects::nonNull)
                .filter(o -> o.getStatus() == DriverHireOrderStatus.DRIVER_ACCEPTANCE_PENDING)
                .map(this::toResponse)
                .toList();
    }

    @Transactional(readOnly = true)
    public List<DriverHireOrderResponse> driverTrips(UUID driverUserId) {
        List<DriverHireOrderStatus> open = List.of(
                DriverHireOrderStatus.DRIVER_ASSIGNED,
                DriverHireOrderStatus.TRIP_IN_PROGRESS);
        return orderRepository.findByAssignedDriverUserIdAndStatusInOrderByTripStartAtAsc(driverUserId, open).stream()
                .map(this::toResponse)
                .toList();
    }

    @Transactional(readOnly = true)
    public List<DriverHireOrderResponse> driverTripHistory(
            UUID driverUserId, int limit, LocalDate from, LocalDate to) {
        int cap = Math.min(Math.max(limit, 1), 200);
        List<DriverHireOrder> orders = completedTripsForDriver(driverUserId, from, to);
        return orders.stream()
                .limit(cap)
                .map(this::toResponse)
                .toList();
    }

    @Transactional(readOnly = true)
    public DriverHireDriverEarningsSummaryResponse driverEarningsSummary(
            UUID driverUserId, LocalDate from, LocalDate to) {
        LocalDate rangeFrom = requireDate(from, "from");
        LocalDate rangeTo = requireDate(to, "to");
        if (rangeTo.isBefore(rangeFrom)) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "to must be on or after from");
        }
        List<DriverHireOrder> orders = completedTripsForDriver(driverUserId, rangeFrom, rangeTo);
        BigDecimal totalFare = BigDecimal.ZERO;
        BigDecimal totalFees = BigDecimal.ZERO;
        for (DriverHireOrder order : orders) {
            DriverHireOrderResponse row = toResponse(order);
            if (row.getEstimatedFareAmount() != null) {
                totalFare = totalFare.add(row.getEstimatedFareAmount());
            }
            if (row.getDriverPerRidePlatformFee() != null) {
                totalFees = totalFees.add(row.getDriverPerRidePlatformFee());
            }
        }
        BigDecimal net = totalFare.subtract(totalFees).max(BigDecimal.ZERO);
        return DriverHireDriverEarningsSummaryResponse.builder()
                .tripCount(orders.size())
                .totalEstimatedFare(totalFare.setScale(2, RoundingMode.HALF_UP))
                .totalKoyakartTripFees(totalFees.setScale(2, RoundingMode.HALF_UP))
                .netEstimatedEarnings(net.setScale(2, RoundingMode.HALF_UP))
                .fromDate(rangeFrom.toString())
                .toDate(rangeTo.toString())
                .truncated(false)
                .build();
    }

    private static LocalDate requireDate(LocalDate value, String field) {
        if (value == null) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, field + " is required (YYYY-MM-DD)");
        }
        return value;
    }

    private List<DriverHireOrder> completedTripsForDriver(
            UUID driverUserId, LocalDate from, LocalDate to) {
        if (from != null && to != null) {
            LocalDate rangeFrom = requireDate(from, "from");
            LocalDate rangeTo = requireDate(to, "to");
            if (rangeTo.isBefore(rangeFrom)) {
                throw new BusinessException(ErrorCode.VALIDATION_ERROR, "to must be on or after from");
            }
            Instant fromInclusive = rangeFrom.atStartOfDay(IST).toInstant();
            Instant toExclusive = rangeTo.plusDays(1).atStartOfDay(IST).toInstant();
            return orderRepository.findCompletedForDriverInInstantRange(
                    driverUserId, fromInclusive, toExclusive);
        }
        return orderRepository.findByAssignedDriverUserIdAndStatusOrderByCompletedAtDesc(
                driverUserId, DriverHireOrderStatus.COMPLETED);
    }

    @Transactional(readOnly = true)
    public DriverHireOrderResponse driverTrip(UUID driverUserId, UUID orderId) {
        return toResponse(requireAssignedDriver(orderId, driverUserId));
    }

    @Transactional(readOnly = true)
    public Optional<OrderInternalSnapshotResponse> paymentOrderSnapshot(UUID orderId, UUID buyerId) {
        return orderRepository.findByIdAndBuyerId(orderId, buyerId).map(order -> OrderInternalSnapshotResponse.builder()
                .orderId(order.getId())
                .buyerId(order.getBuyerId())
                .townId(order.getTownId())
                .orderNumber(order.getOrderNumber())
                .status(OrderStatus.PAYMENT_PENDING)
                .paymentStatus(PaymentStatus.PENDING)
                .totalAmount(order.getPlatformFeeAmount())
                .buyerPhone(order.getBuyerPhone())
                .build());
    }

    private DriverHireOrder requireAssignedDriver(UUID orderId, UUID driverUserId) {
        DriverHireOrder order = orderRepository.findById(orderId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Booking not found"));
        if (!driverUserId.equals(order.getAssignedDriverUserId())) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "You are not the assigned driver");
        }
        return order;
    }

    private int latestRound(UUID orderId, UUID driverUserId) {
        return inviteRepository.findByOrderIdOrderByRoundNoAscCreatedAtAsc(orderId).stream()
                .filter(i -> driverUserId.equals(i.getDriverUserId()))
                .mapToInt(DriverHireInvite::getRoundNo)
                .max()
                .orElse(1);
    }

    private void validateDrivers(
            UUID townId, Instant tripStart, List<UUID> driverUserIds, DriverHireSearchContext searchCtx) {
        Set<UUID> allowed = driverSearchService.allowedDriverIds(townId, tripStart, searchCtx);
        for (UUID id : driverUserIds) {
            if (!allowed.contains(id)) {
                throw new BusinessException(ErrorCode.VALIDATION_ERROR, "One or more drivers are not available");
            }
        }
    }

    private DriverHireSearchContext searchContextForOrder(DriverHireOrder order, BigDecimal requestedRadiusKm) {
        Double lat = order.getSearchLatitude() != null ? order.getSearchLatitude().doubleValue() : null;
        Double lng = order.getSearchLongitude() != null ? order.getSearchLongitude().doubleValue() : null;
        BigDecimal radius = requestedRadiusKm != null && requestedRadiusKm.compareTo(BigDecimal.ZERO) > 0
                ? requestedRadiusKm
                : order.getSearchRadiusKm();
        return driverSearchService.resolveContextForBooking(order.getTownId(), lat, lng, radius);
    }

    private void createInvites(UUID orderId, int roundNo, List<UUID> driverUserIds) {
        for (UUID driverUserId : new LinkedHashSet<>(driverUserIds)) {
            inviteRepository.save(DriverHireInvite.builder()
                    .orderId(orderId)
                    .driverUserId(driverUserId)
                    .roundNo(roundNo <= 0 ? 1 : roundNo)
                    .inviteStatus(DriverHireInviteStatus.PENDING)
                    .build());
        }
    }

    private void notifyOtherDriversRideTaken(DriverHireOrder order, UUID acceptedDriverUserId) {
        List<DriverHireInvite> invites =
                inviteRepository.findByOrderIdOrderByRoundNoAscCreatedAtAsc(order.getId());
        for (DriverHireInvite invite : invites) {
            if (invite.getInviteStatus() != DriverHireInviteStatus.MISSED) {
                continue;
            }
            if (acceptedDriverUserId.equals(invite.getDriverUserId())) {
                continue;
            }
            notificationClient.notifyDriverHireAcceptedOther(
                    order.getTownId(), order.getId(), invite.getDriverUserId(), order.getOrderNumber());
        }
    }

    private void notifyInvitedDrivers(DriverHireOrder order, int roundNo) {
        List<DriverHireInvite> invites = inviteRepository.findByOrderIdOrderByRoundNoAscCreatedAtAsc(order.getId())
                .stream()
                .filter(i -> i.getRoundNo() == roundNo && i.getInviteStatus() == DriverHireInviteStatus.PENDING)
                .toList();
        DriverHireTripType tripType =
                order.getTripType() == null ? DriverHireTripType.ROUND_TRIP : order.getTripType();
        String route = DriverHireRouteUtil.formatRoute(order.getPickupText(), order.getDropText(), tripType);
        String tripTypeLabel = tripType.driverLabel();
        String scheduleRiskNote = driverScheduleRiskNote(order);
        for (DriverHireInvite invite : invites) {
            notificationClient.notifyDriverHireRequest(
                    order.getTownId(),
                    order.getId(),
                    invite.getDriverUserId(),
                    null,
                    order.getOrderNumber(),
                    tripType.name(),
                    tripTypeLabel,
                    route,
                    scheduleRiskNote);
        }
    }

    private static String driverScheduleRiskNote(DriverHireOrder order) {
        if (!order.isScheduleRiskWarning()) {
            return "";
        }
        if (order.getScheduleRiskMessage() != null && !order.getScheduleRiskMessage().isBlank()) {
            return "Schedule warning: " + order.getScheduleRiskMessage();
        }
        return "Schedule warning: hire window may not match driving time. Fare follows actual trip end.";
    }

    private static final int TRIP_START_LEAD_MINUTES = 15;

    private void refundWalletIfApplied(DriverHireOrder order, UUID buyerId, String reason) {
        BigDecimal applied = walletAppliedOnOrder(order);
        if (applied.compareTo(BigDecimal.ZERO) <= 0) {
            return;
        }
        paymentClient.creditWallet(
                buyerId,
                applied,
                "DRIVER_HIRE_BOOKING_REFUND",
                order.getId(),
                order.getId(),
                null,
                reason + " — " + order.getOrderNumber());
        order.setWalletAppliedAmount(BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP));
    }

    @Transactional
    public DriverHireOrderResponse rateDriver(UUID buyerId, UUID orderId, RateDriverHireOrderRequest request) {
        DriverHireOrder order = orderRepository.findByIdAndBuyerId(orderId, buyerId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Booking not found"));
        if (order.getStatus() != DriverHireOrderStatus.COMPLETED) {
            throw new BusinessException(ErrorCode.CONFLICT, "Rate your driver after the trip is completed");
        }
        if (order.getAssignedDriverUserId() == null) {
            throw new BusinessException(ErrorCode.CONFLICT, "No driver was assigned on this booking");
        }
        if (ratingRepository.findByOrderId(orderId).isPresent()) {
            return enrichBuyerRating(toResponse(order));
        }
        int stars = request.getStars() == null ? 0 : request.getStars();
        if (stars < 1 || stars > 5) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Choose 1 to 5 stars");
        }
        String comment = request.getComment() == null ? null : request.getComment().trim();
        if (comment != null && comment.length() > 400) {
            comment = comment.substring(0, 400);
        }
        ratingRepository.save(DriverHireOrderRating.builder()
                .orderId(order.getId())
                .buyerId(buyerId)
                .driverUserId(order.getAssignedDriverUserId())
                .townId(order.getTownId())
                .stars((short) stars)
                .comment(comment == null || comment.isBlank() ? null : comment)
                .build());
        syncDriverRatingAggregate(order.getAssignedDriverUserId());
        return enrichBuyerRating(toResponse(order));
    }

    private void syncDriverRatingAggregate(UUID driverUserId) {
        List<DriverHireOrderRating> rows =
                ratingRepository.findByDriverUserIdOrderByCreatedAtDesc(driverUserId);
        if (rows.isEmpty()) {
            return;
        }
        int count = rows.size();
        int starSum = rows.stream().mapToInt(DriverHireOrderRating::getStars).sum();
        BigDecimal avg = BigDecimal.valueOf(starSum)
                .divide(BigDecimal.valueOf(count), 2, RoundingMode.HALF_UP);
        hireDriverClient.applyRatingAggregate(driverUserId, avg, count);
    }

    private DriverHireOrderResponse enrichBuyerRating(DriverHireOrderResponse response) {
        if (response == null || response.getId() == null) {
            return response;
        }
        DriverHireOrderRating rating = ratingRepository.findByOrderId(response.getId()).orElse(null);
        boolean completed = DriverHireOrderStatus.COMPLETED.name().equals(response.getStatus());
        boolean hasRating = rating != null;
        response.setMyRatingStars(hasRating ? (int) rating.getStars() : null);
        response.setMyRatingComment(hasRating ? rating.getComment() : null);
        response.setCanRateDriver(completed && response.getAssignedDriverUserId() != null && !hasRating);
        return response;
    }

    private void applyWalletTowardBookingFee(DriverHireOrder order, UUID buyerId, boolean useWallet) {
        if (!useWallet) {
            return;
        }
        BigDecimal fee = order.getPlatformFeeAmount();
        if (fee == null || fee.compareTo(BigDecimal.ZERO) <= 0) {
            return;
        }
        BigDecimal already = walletAppliedOnOrder(order);
        BigDecimal remaining = fee.subtract(already).max(BigDecimal.ZERO);
        if (remaining.compareTo(BigDecimal.ZERO) <= 0) {
            return;
        }
        BigDecimal balance = paymentClient.getWalletBalance(buyerId);
        if (balance == null || balance.compareTo(BigDecimal.ZERO) <= 0) {
            return;
        }
        BigDecimal apply = balance.min(remaining).setScale(2, RoundingMode.HALF_UP);
        if (apply.compareTo(BigDecimal.ZERO) <= 0) {
            return;
        }
        paymentClient.debitWallet(
                buyerId,
                apply,
                "DRIVER_HIRE_BOOKING",
                order.getId(),
                order.getId(),
                "Hire driver booking fee " + order.getOrderNumber());
        order.setWalletAppliedAmount(already.add(apply).setScale(2, RoundingMode.HALF_UP));
    }

    private static BigDecimal walletAppliedOnOrder(DriverHireOrder order) {
        if (order.getWalletAppliedAmount() == null) {
            return BigDecimal.ZERO;
        }
        return order.getWalletAppliedAmount().max(BigDecimal.ZERO);
    }

    private BigDecimal bookingFeeDueOnline(DriverHireOrder order) {
        return order.getPlatformFeeAmount()
                .subtract(walletAppliedOnOrder(order))
                .max(BigDecimal.ZERO)
                .setScale(2, RoundingMode.HALF_UP);
    }

    /** Null when wallet fully covers the booking fee. */
    private PaymentInfoResponse initiateBookingFeePayment(
            UUID buyerId, DriverHireOrder order, String gateway, String idempotencyKey) {
        BigDecimal due = bookingFeeDueOnline(order);
        if (due.compareTo(BigDecimal.ZERO) <= 0) {
            return null;
        }
        return paymentClient.initiatePayment(
                buyerId,
                order.getId(),
                order.getTownId(),
                gateway,
                idempotencyKey,
                order.getBuyerPhone(),
                due,
                order.getOrderNumber(),
                "PAYMENT_PENDING",
                "ONLINE");
    }

    private void validateTripStartInFuture(Instant tripStartAt) {
        if (tripStartAt == null) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Set trip date and start time");
        }
        Instant earliest = Instant.now().plus(TRIP_START_LEAD_MINUTES, ChronoUnit.MINUTES);
        if (!tripStartAt.isAfter(earliest)) {
            throw new BusinessException(
                    ErrorCode.VALIDATION_ERROR,
                    "Trip start must be at least " + TRIP_START_LEAD_MINUTES + " minutes from now");
        }
    }

    private void validateRouteCoordinates(PlaceDriverHireOrderRequest request) {
        if (!validCoordinate(request.getPickupLatitude(), request.getPickupLongitude())
                || !validCoordinate(request.getDropLatitude(), request.getDropLongitude())) {
            throw new BusinessException(
                    ErrorCode.VALIDATION_ERROR,
                    "Pick pickup and drop from the suggestions so we can map your route");
        }
    }

    private static boolean validCoordinate(Double lat, Double lng) {
        return lat != null
                && lng != null
                && lat >= -90
                && lat <= 90
                && lng >= -180
                && lng <= 180
                && !(lat == 0 && lng == 0);
    }

    private static Instant hireEndAt(DriverHireTripType tripType, Instant returnAt, Instant tripEndAt) {
        if (tripType == DriverHireTripType.ONE_WAY) {
            return tripEndAt;
        }
        if (returnAt != null) {
            return returnAt;
        }
        return tripEndAt;
    }

    private DriverHireScheduleRisk.Result evaluateScheduleRisk(
            PlaceDriverHireOrderRequest request, DriverHireTripType tripType, Instant hireEndAt) {
        DriverHireRoutePolicy policy = townClient.resolveDriverHireRoutePolicy(request.getTownId());
        double speed = policy.routeAvgSpeedKmh().doubleValue();
        double buffer = policy.routeFeasibilityBufferHours().doubleValue();
        return DriverHireScheduleRisk.evaluate(
                request.getPickupLatitude(),
                request.getPickupLongitude(),
                request.getDropLatitude(),
                request.getDropLongitude(),
                tripType,
                request.getTripStartAt(),
                hireEndAt,
                speed,
                buffer);
    }

    private DriverHireOrderResponse toResponse(DriverHireOrder order) {
        Instant deadline = order.getAcceptanceDeadlineAt();
        long secondsRemaining = 0;
        if (deadline != null) {
            secondsRemaining = Math.max(0, ChronoUnit.SECONDS.between(Instant.now(), deadline));
        }
        boolean canInviteMore = order.getStatus() == DriverHireOrderStatus.DRIVER_ACCEPTANCE_PENDING
                && order.getAssignedDriverUserId() == null
                && !order.isRefundCredited()
                && secondsRemaining == 0
                && order.getAcceptanceRound() < order.getAcceptanceRoundLimit();

        List<UUID> invited = inviteRepository.findByOrderIdOrderByRoundNoAscCreatedAtAsc(order.getId()).stream()
                .map(DriverHireInvite::getDriverUserId)
                .distinct()
                .toList();
        HireDriverCard assigned = null;
        if (order.getAssignedDriverUserId() != null) {
            assigned = hireDriverClient.buyerAssignedCards(List.of(order.getAssignedDriverUserId()))
                    .get(order.getAssignedDriverUserId());
        }

        DriverHireTripType tripType =
                order.getTripType() == null ? DriverHireTripType.ROUND_TRIP : order.getTripType();
        String routeDisplay = DriverHireRouteUtil.formatRoute(order.getPickupText(), order.getDropText(), tripType);
        BigDecimal estimatedFare = assigned != null ? DriverHireFareEstimator.estimate(assigned, order) : null;

        var searchConfig = townClient.driverHireSearchRadius(order.getTownId());
        Double searchLat = order.getSearchLatitude() != null ? order.getSearchLatitude().doubleValue() : null;
        Double searchLng = order.getSearchLongitude() != null ? order.getSearchLongitude().doubleValue() : null;

        DriverHireOrderResponse.DriverHireOrderResponseBuilder builder = DriverHireOrderResponse.builder()
                .id(order.getId())
                .orderNumber(order.getOrderNumber())
                .townId(order.getTownId())
                .status(order.getStatus().name())
                .statusLabel(order.getStatus().buyerLabel())
                .paymentStatus(order.getPaymentStatus())
                .platformFeeAmount(order.getPlatformFeeAmount())
                .walletAppliedAmount(walletAppliedOnOrder(order))
                .onlineAmountDue(bookingFeeDueOnline(order))
                .assignedDriverUserId(order.getAssignedDriverUserId())
                .assignedDriver(assigned)
                .pickupText(order.getPickupText())
                .dropText(order.getDropText())
                .tripType(tripType.name())
                .tripTypeLabel(tripType.driverLabel())
                .routeDisplay(routeDisplay)
                .tripStartAt(order.getTripStartAt())
                .tripEndAt(order.getTripEndAt())
                .returnAt(order.getReturnAt())
                .acceptanceRound(order.getAcceptanceRound())
                .acceptanceRoundLimit(order.getAcceptanceRoundLimit())
                .acceptanceDeadlineAt(deadline)
                .acceptanceExhausted(order.isAcceptanceExhausted())
                .canInviteMoreDrivers(canInviteMore)
                .acceptanceSecondsRemaining(secondsRemaining)
                .refundCredited(order.isRefundCredited())
                .placedAt(order.getPlacedAt())
                .tripStartedAt(order.getTripStartedAt())
                .completedAt(order.getCompletedAt())
                .estimatedFareAmount(estimatedFare)
                .invitedDriverUserIds(invited)
                .searchRadiusKm(order.getSearchRadiusKm())
                .searchLatitude(searchLat)
                .searchLongitude(searchLng)
                .driverHireSearchRingKm(searchConfig.ringKm())
                .driverHireSearchMaxRadiusKm(searchConfig.maxRadiusKm())
                .pickupLatitude(toDouble(order.getPickupLatitude()))
                .pickupLongitude(toDouble(order.getPickupLongitude()))
                .dropLatitude(toDouble(order.getDropLatitude()))
                .dropLongitude(toDouble(order.getDropLongitude()))
                .routeOneWayKm(order.getRouteOneWayKm())
                .scheduleRiskWarning(order.isScheduleRiskWarning())
                .scheduleRiskMessage(order.getScheduleRiskMessage())
                .suggestedMinHireHours(suggestedMinHireHours(order));

        if (order.getStatus() == DriverHireOrderStatus.TRIP_IN_PROGRESS
                || order.getStatus() == DriverHireOrderStatus.COMPLETED) {
            paymentClient.findDriverHirePerRideFee(order.getId()).ifPresent(fee -> {
                builder.driverPerRidePlatformFee(fee.amount())
                        .driverPerRidePlatformFeeAt(fee.recordedAt())
                        .driverPerRidePlatformFeeBilled(fee.billed());
            });
        }

        return builder.build();
    }

    private static Double toDouble(BigDecimal value) {
        return value == null ? null : value.doubleValue();
    }

    private BigDecimal suggestedMinHireHours(DriverHireOrder order) {
        if (order.getPickupLatitude() == null
                || order.getPickupLongitude() == null
                || order.getDropLatitude() == null
                || order.getDropLongitude() == null) {
            return null;
        }
        DriverHireTripType tripType =
                order.getTripType() == null ? DriverHireTripType.ROUND_TRIP : order.getTripType();
        Instant hireEnd = hireEndAt(tripType, order.getReturnAt(), order.getTripEndAt());
        DriverHireRoutePolicy policy = townClient.resolveDriverHireRoutePolicy(order.getTownId());
        DriverHireScheduleRisk.Result risk = DriverHireScheduleRisk.evaluate(
                order.getPickupLatitude().doubleValue(),
                order.getPickupLongitude().doubleValue(),
                order.getDropLatitude().doubleValue(),
                order.getDropLongitude().doubleValue(),
                tripType,
                order.getTripStartAt(),
                hireEnd,
                policy.routeAvgSpeedKmh().doubleValue(),
                policy.routeFeasibilityBufferHours().doubleValue());
        if (risk.suggestedMinHireHours() == null) {
            return null;
        }
        return BigDecimal.valueOf(risk.suggestedMinHireHours()).setScale(1, RoundingMode.HALF_UP);
    }

    private String nextNumber(LocalDate day) {
        DriverHireDaySeq seq = daySeqRepository.lockDay(day).orElseGet(() -> {
            DriverHireDaySeq created = new DriverHireDaySeq();
            created.setDay(day);
            created.setLastNo(0);
            return daySeqRepository.save(created);
        });
        seq.setLastNo(seq.getLastNo() + 1);
        daySeqRepository.save(seq);
        String ddMMyy = String.format("%02d%02d%02d", day.getDayOfMonth(), day.getMonthValue(), day.getYear() % 100);
        return "HD" + ddMMyy + String.format("%04d", seq.getLastNo());
    }

    private static String gateway(String raw) {
        return raw == null || raw.isBlank() ? "RAZORPAY" : raw.trim().toUpperCase();
    }
}