package com.hyperlocalmart.order.service;

import com.hyperlocalmart.order.client.HireDriverClient;
import com.hyperlocalmart.order.client.HireDriverClient.NoShowPenaltyResult;
import com.hyperlocalmart.order.client.NotificationClient;
import com.hyperlocalmart.order.client.TownClient;
import com.hyperlocalmart.order.client.TownClient.DriverHireDutyPolicy;
import com.hyperlocalmart.order.entity.DriverHireOrder;
import com.hyperlocalmart.order.repository.DriverHireOrderRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
public class DriverHireDutyService {

    /** Final push before auto no-show (minutes before grace deadline). */
    private static final int NO_SHOW_WARNING_MINUTES_BEFORE = 30;

    private static final ZoneId IST = ZoneId.of("Asia/Kolkata");
    private static final DateTimeFormatter TRIP_WHEN =
            DateTimeFormatter.ofPattern("dd-MMM HH:mm", Locale.ENGLISH).withZone(IST);

    private final DriverHireOrderRepository orderRepository;
    private final TownClient townClient;
    private final NotificationClient notificationClient;
    private final HireDriverClient hireDriverClient;

    @Transactional
    public void processDueDuties() {
        Instant now = Instant.now();
        List<DriverHireOrder> open = orderRepository.findOpenAssignedDuty();
        for (DriverHireOrder order : open) {
            if (order.getAssignedDriverUserId() == null || order.getTripStartAt() == null) {
                continue;
            }
            DriverHireDutyPolicy policy = policyFor(order.getTownId());
            Instant tripStart = order.getTripStartAt();
            long minutesBefore = policy.dutyReminderMinutesBefore();
            Instant reminderFrom = tripStart.minus(minutesBefore, ChronoUnit.MINUTES);

            if (order.getPreTripReminderSentAt() == null
                    && !now.isBefore(reminderFrom)
                    && now.isBefore(tripStart)) {
                sendPreTripReminder(order, tripStart);
                order.setPreTripReminderSentAt(now);
                orderRepository.save(order);
            }

            if (order.getTripStartNudgeSentAt() == null && !now.isBefore(tripStart)) {
                sendTripStartNudge(order);
                order.setTripStartNudgeSentAt(now);
                orderRepository.save(order);
            }

            Instant noShowAfter = tripStart.plus(policy.noShowGraceMinutes(), ChronoUnit.MINUTES);
            long warningLead = Math.min(
                    NO_SHOW_WARNING_MINUTES_BEFORE,
                    Math.max(15, policy.noShowGraceMinutes() / 2));
            Instant warningFrom = noShowAfter.minus(warningLead, ChronoUnit.MINUTES);
            if (order.getNoShowWarningSentAt() == null
                    && !now.isBefore(warningFrom)
                    && now.isBefore(noShowAfter)) {
                sendNoShowWarning(order, policy, noShowAfter, now);
                order.setNoShowWarningSentAt(now);
                orderRepository.save(order);
            }

            if (order.getDriverNoShowAt() == null && !now.isBefore(noShowAfter)) {
                markNoShow(order, policy, now);
            }
        }
    }

    private void sendPreTripReminder(DriverHireOrder order, Instant tripStart) {
        notificationClient.notifyDriverHireDutyReminder(
                order.getTownId(),
                order.getId(),
                order.getAssignedDriverUserId(),
                order.getOrderNumber(),
                TRIP_WHEN.format(tripStart));
    }

    private void sendTripStartNudge(DriverHireOrder order) {
        notificationClient.notifyDriverHireDutyStart(
                order.getTownId(),
                order.getId(),
                order.getAssignedDriverUserId(),
                order.getOrderNumber());
    }

    private void sendNoShowWarning(
            DriverHireOrder order, DriverHireDutyPolicy policy, Instant noShowAfter, Instant now) {
        long minutesRemaining = Math.max(1, ChronoUnit.MINUTES.between(now, noShowAfter));
        BigDecimal penalty = policy.noShowPenaltyAmount() == null
                ? BigDecimal.ZERO
                : policy.noShowPenaltyAmount();
        String penaltyText = penalty.setScale(2, java.math.RoundingMode.HALF_UP).toPlainString();
        notificationClient.notifyDriverHireNoShowWarning(
                order.getTownId(),
                order.getId(),
                order.getAssignedDriverUserId(),
                order.getOrderNumber(),
                String.valueOf(minutesRemaining),
                penaltyText);
    }

    private void markNoShow(DriverHireOrder order, DriverHireDutyPolicy policy, Instant now) {
        UUID driverUserId = order.getAssignedDriverUserId();
        int marked = orderRepository.markNoShowIfAbsent(order.getId(), driverUserId, now);
        if (marked != 1) {
            return;
        }
        BigDecimal penalty = policy.noShowPenaltyAmount() == null
                ? BigDecimal.ZERO
                : policy.noShowPenaltyAmount();
        NoShowPenaltyResult result = hireDriverClient.applyNoShowPenalty(
                driverUserId, order.getTownId(), order.getId(), penalty, order.getOrderNumber());

        DriverHireOrder fresh = orderRepository.findById(order.getId()).orElse(order);
        fresh.setNoShowPenaltyAmount(penalty);
        fresh.setNoShowPenaltyDeducted(
                result == null || result.penaltyDeducted() == null ? BigDecimal.ZERO : result.penaltyDeducted());
        orderRepository.save(fresh);
        order = fresh;

        try {
            hireDriverClient.releaseBookingBlocks(driverUserId, order.getId());
        } catch (RuntimeException ex) {
            log.warn("Could not release driver calendar orderId={}: {}", order.getId(), ex.toString());
        }

        String penaltyText = penalty.setScale(2, java.math.RoundingMode.HALF_UP).toPlainString();
        String balanceText = result != null && result.depositBalance() != null
                ? result.depositBalance().setScale(2, java.math.RoundingMode.HALF_UP).toPlainString()
                : "0";
        notificationClient.notifyDriverHireDriverNoShow(
                order.getTownId(),
                order.getId(),
                driverUserId,
                order.getOrderNumber(),
                penaltyText,
                balanceText);
        notificationClient.notifyDriverHireDriverNoShowBuyer(
                order.getTownId(),
                order.getId(),
                order.getBuyerId(),
                order.getBuyerPhone(),
                order.getOrderNumber());
    }

    private DriverHireDutyPolicy policyFor(UUID townId) {
        return townClient.resolveDriverHireDutyPolicy(townId);
    }
}