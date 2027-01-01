package com.hyperlocalmart.payment.service;

import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;
import com.hyperlocalmart.payment.client.HireDriverClient;
import com.hyperlocalmart.payment.client.UserClient;
import com.hyperlocalmart.payment.client.dto.HireDriverSubscriptionLedgerRow;
import com.hyperlocalmart.payment.dto.response.PlatformFinanceLedgerResponse;
import com.hyperlocalmart.payment.entity.BuyerMembershipPurchase;
import com.hyperlocalmart.payment.entity.CodHubPlatformRemittance;
import com.hyperlocalmart.payment.entity.MembershipPurchaseStatus;
import com.hyperlocalmart.payment.entity.Payment;
import com.hyperlocalmart.payment.entity.PaymentStatus;
import com.hyperlocalmart.payment.entity.Refund;
import com.hyperlocalmart.payment.entity.RefundStatus;
import com.hyperlocalmart.payment.entity.Settlement;
import com.hyperlocalmart.payment.entity.SettlementDirection;
import com.hyperlocalmart.payment.entity.SettlementLineItem;
import com.hyperlocalmart.payment.entity.SettlementPayeeType;
import com.hyperlocalmart.payment.entity.VendorShopRiderPayment;
import com.hyperlocalmart.payment.entity.WalletAccount;
import com.hyperlocalmart.payment.entity.WalletTransaction;
import com.hyperlocalmart.payment.repository.BuyerMembershipPurchaseRepository;
import com.hyperlocalmart.payment.repository.BuyerWalletLoadRequestRepository;
import com.hyperlocalmart.payment.repository.CodHubPlatformRemittanceRepository;
import com.hyperlocalmart.payment.repository.PaymentRepository;
import com.hyperlocalmart.payment.repository.RefundRepository;
import com.hyperlocalmart.payment.repository.SettlementRepository;
import com.hyperlocalmart.payment.repository.VendorShopRiderPaymentRepository;
import com.hyperlocalmart.payment.repository.WalletAccountRepository;
import com.hyperlocalmart.payment.repository.WalletTransactionRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class PlatformFinanceLedgerService {

    private static final ZoneId IST = ZoneId.of("Asia/Kolkata");
    private static final int MAX_RANGE_DAYS = 366;
    private static final int MAX_ENTRIES = 5000;

    private static final String COMPLIANCE_NOTE =
            "Cash book of platform bank/gateway movements for the period (IST). "
                    + "PASS_THROUGH rows are buyer collections or vendor/agent payouts for marketplace goods/services; "
                    + "OPERATING rows are KoyaKart revenue (membership, driver hire subscription, franchise) or refunds. "
                    + "WALLET rows (scratch, referral, store credit, buyer top-up credit, checkout use) track wallet "
                    + "liability — only buyer top-up has a matching bank line (WALLET_TOPUP collection). "
                    + "SHOP_DISBURSE rows are shops paying vendor-agent delivery partners (cash/UPI at shop) — "
                    + "shown for audit visibility; they are not KoyaKart bank outflows. "
                    + "Reconcile bank lines with Razorpay settlement reports; reconcile wallet with Scratch and Referrals reports.";

    private final PaymentRepository paymentRepository;
    private final RefundRepository refundRepository;
    private final SettlementRepository settlementRepository;
    private final CodHubPlatformRemittanceRepository remittanceRepository;
    private final BuyerMembershipPurchaseRepository membershipPurchaseRepository;
    private final WalletTransactionRepository walletTransactionRepository;
    private final WalletAccountRepository walletAccountRepository;
    private final BuyerWalletLoadRequestRepository buyerWalletLoadRequestRepository;
    private final PayeeDisplayNameService payeeDisplayNameService;
    private final HireDriverClient hireDriverClient;
    private final VendorShopRiderPaymentRepository vendorShopRiderPaymentRepository;
    private final UserClient userClient;

    @Transactional(readOnly = true)
    public PlatformFinanceLedgerResponse ledger(UUID townIdFilter, LocalDate from, LocalDate to) {
        validateRange(from, to);
        Instant start = from.atStartOfDay(IST).toInstant();
        Instant endExclusive = to.plusDays(1).atStartOfDay(IST).toInstant();

        List<PlatformFinanceLedgerResponse.LedgerEntry> rows = new ArrayList<>();

        for (Payment payment : paymentRepository.findByStatusAndPaidAtGreaterThanEqualAndPaidAtLessThanOrderByPaidAtAsc(
                PaymentStatus.SUCCESS, start, endExclusive)) {
            if (townIdFilter != null && !townIdFilter.equals(payment.getTownId())) {
                continue;
            }
            if (isDriverHireSubscriptionPayment(payment)) {
                rows.add(fromDriverHireSubscriptionPayment(payment));
            } else if (isDriverHireAcceptTopUpPayment(payment)) {
                rows.add(fromDriverHireAcceptTopUpPayment(payment));
            } else if (isDriverHireSecurityDepositTopUpPayment(payment)) {
                rows.add(fromDriverHireSecurityDepositTopUpPayment(payment));
            } else if (isDriverHireBookingPayment(payment)) {
                rows.add(fromDriverHireBookingPayment(payment));
            } else if (isBuyerWalletLoadPayment(payment)) {
                rows.add(fromBuyerWalletLoadPayment(payment));
            } else {
                rows.add(fromOnlinePayment(payment));
            }
        }

        Set<UUID> driverSubPurchaseIds = rows.stream()
                .filter(e -> "DRIVER_HIRE_SUBSCRIPTION".equals(e.getSourceType()))
                .map(PlatformFinanceLedgerResponse.LedgerEntry::getOrderId)
                .filter(Objects::nonNull)
                .collect(Collectors.toSet());
        for (HireDriverSubscriptionLedgerRow purchase :
                hireDriverClient.listPaidSubscriptionsForLedger(start, endExclusive, townIdFilter)) {
            if (purchase.getPurchaseId() == null || driverSubPurchaseIds.contains(purchase.getPurchaseId())) {
                continue;
            }
            rows.add(fromDriverHireSubscriptionPurchase(purchase));
            driverSubPurchaseIds.add(purchase.getPurchaseId());
        }

        Set<UUID> driverAcceptPurchaseIds = rows.stream()
                .filter(e -> "DRIVER_HIRE_ACCEPT_TOPUP".equals(e.getSourceType()))
                .map(PlatformFinanceLedgerResponse.LedgerEntry::getOrderId)
                .filter(Objects::nonNull)
                .collect(Collectors.toSet());
        for (com.hyperlocalmart.payment.client.dto.HireDriverAcceptRechargeLedgerRow purchase :
                hireDriverClient.listPaidAcceptRechargesForLedger(start, endExclusive, townIdFilter)) {
            if (purchase.getPurchaseId() == null || driverAcceptPurchaseIds.contains(purchase.getPurchaseId())) {
                continue;
            }
            rows.add(fromDriverHireAcceptTopUpPurchase(purchase));
            driverAcceptPurchaseIds.add(purchase.getPurchaseId());
        }

        Set<UUID> driverDepositTopUpPurchaseIds = rows.stream()
                .filter(e -> "DRIVER_HIRE_SECURITY_DEPOSIT_TOPUP".equals(e.getSourceType()))
                .map(PlatformFinanceLedgerResponse.LedgerEntry::getOrderId)
                .filter(Objects::nonNull)
                .collect(Collectors.toSet());
        for (com.hyperlocalmart.payment.client.dto.HireDriverSecurityDepositTopUpLedgerRow purchase :
                hireDriverClient.listPaidSecurityDepositTopUpsForLedger(start, endExclusive, townIdFilter)) {
            if (purchase.getPurchaseId() == null
                    || driverDepositTopUpPurchaseIds.contains(purchase.getPurchaseId())) {
                continue;
            }
            rows.add(fromDriverHireSecurityDepositTopUpPurchase(purchase));
            driverDepositTopUpPurchaseIds.add(purchase.getPurchaseId());
        }

        for (BuyerMembershipPurchase purchase :
                membershipPurchaseRepository.findByPaidAtGreaterThanEqualAndPaidAtLessThanOrderByPaidAtDesc(
                        start, endExclusive)) {
            if (purchase.getStatus() != MembershipPurchaseStatus.PAID || purchase.getPaidAt() == null) {
                continue;
            }
            if (townIdFilter != null && purchase.getTownId() != null && !townIdFilter.equals(purchase.getTownId())) {
                continue;
            }
            rows.add(fromMembership(purchase));
        }

        List<CodHubPlatformRemittance> remittances = townIdFilter == null
                ? remittanceRepository.findByRemittanceDateBetweenOrderByRemittanceDateAscCreatedAtAsc(from, to)
                : remittanceRepository.findByTownIdAndRemittanceDateBetweenOrderByRemittanceDateAscCreatedAtAsc(
                        townIdFilter, from, to);
        for (CodHubPlatformRemittance remittance : remittances) {
            rows.add(fromCodRemittance(remittance));
        }

        for (Settlement settlement : settlementRepository.findPaidWithLinesBetween(
                townIdFilter, start, endExclusive, from, to.plusDays(1))) {
            rows.add(fromSettlement(settlement));
        }

        List<VendorShopRiderPayment> shopRiderPays = townIdFilter == null
                ? vendorShopRiderPaymentRepository.findByPaidAtGreaterThanEqualAndPaidAtLessThanOrderByPaidAtAsc(
                        start, endExclusive)
                : vendorShopRiderPaymentRepository.findByTownIdAndPaidAtGreaterThanEqualAndPaidAtLessThanOrderByPaidAtAsc(
                        townIdFilter, start, endExclusive);
        for (VendorShopRiderPayment payment : shopRiderPays) {
            rows.add(fromShopRiderPayment(payment));
        }

        for (Refund refund : refundRepository.findByStatusAndRefundedAtGreaterThanEqualAndRefundedAtLessThanOrderByRefundedAtAsc(
                RefundStatus.REFUNDED, start, endExclusive)) {
            rows.add(fromRefund(refund));
        }

        rows.addAll(walletEntries(townIdFilter, start, endExclusive));

        rows.sort(Comparator.comparing(PlatformFinanceLedgerResponse.LedgerEntry::getOccurredAt).reversed());

        // Scratch, referral, and store-credit grants sit in the buyer's wallet until spent.
        // They are not bank movements, so they stay in the wallet summary and off the cash book.
        List<PlatformFinanceLedgerResponse.LedgerEntry> allRows = rows;
        List<PlatformFinanceLedgerResponse.LedgerEntry> cashRows = rows.stream()
                .filter(row -> !isWalletGrant(row))
                .collect(Collectors.toCollection(ArrayList::new));
        boolean truncated = cashRows.size() > MAX_ENTRIES;
        if (truncated) {
            cashRows = new ArrayList<>(cashRows.subList(0, MAX_ENTRIES));
        }
        rows = cashRows;

        BigDecimal totalIn = BigDecimal.ZERO;
        BigDecimal totalOut = BigDecimal.ZERO;
        BigDecimal passIn = BigDecimal.ZERO;
        BigDecimal passOut = BigDecimal.ZERO;
        BigDecimal platformIn = BigDecimal.ZERO;
        BigDecimal operatingOut = BigDecimal.ZERO;
        BigDecimal walletGranted = BigDecimal.ZERO;
        BigDecimal walletRedeemed = BigDecimal.ZERO;
        BigDecimal walletScratch = BigDecimal.ZERO;
        BigDecimal walletReferral = BigDecimal.ZERO;
        BigDecimal walletStoreCredit = BigDecimal.ZERO;
        BigDecimal walletDriverHireRefund = BigDecimal.ZERO;
        BigDecimal walletBuyerTopUp = BigDecimal.ZERO;
        BigDecimal walletTopUpCash = BigDecimal.ZERO;

        Map<String, PlatformFinanceLedgerResponse.CategoryTotal> categoryMap = new LinkedHashMap<>();
        Map<UUID, PlatformFinanceLedgerResponse.TownCashTotal> townMap = new LinkedHashMap<>();
        Map<UUID, PlatformFinanceLedgerResponse.PartyCashTotal> hubMap = new LinkedHashMap<>();
        Map<UUID, PlatformFinanceLedgerResponse.PartyCashTotal> vendorMap = new LinkedHashMap<>();

        Map<LocalDate, PlatformFinanceLedgerResponse.DailySummary> dailyMap = new LinkedHashMap<>();
        for (LocalDate d = from; !d.isAfter(to); d = d.plusDays(1)) {
            dailyMap.put(d, PlatformFinanceLedgerResponse.DailySummary.builder()
                    .date(d)
                    .inflows(BigDecimal.ZERO)
                    .outflows(BigDecimal.ZERO)
                    .net(BigDecimal.ZERO)
                    .entries(0)
                    .build());
        }

        for (PlatformFinanceLedgerResponse.LedgerEntry row : allRows) {
            BigDecimal amt = money(row.getAmount());
            boolean wallet = "WALLET".equals(row.getPaymentRail());
            boolean shopDisburse = "SHOP_DISBURSE".equals(row.getCashNature());
            if (!isWalletGrant(row)) {
                accumulateCategory(categoryMap, row, amt);
            }
            if (shopDisburse) {
                PlatformFinanceLedgerResponse.DailySummary shopDay = dailyMap.get(row.getBookDate());
                if (shopDay != null) {
                    shopDay.setEntries(shopDay.getEntries() + 1);
                }
                continue;
            }
            if (townIdFilter == null && row.getTownId() != null && !wallet) {
                accumulateTown(townMap, row, amt);
            }
            if (!wallet) {
                accumulateParty(hubMap, row, amt, "HUB");
                accumulateParty(vendorMap, row, amt, "VENDOR");
            }
            if (wallet) {
                if ("OUT".equals(row.getDirection())) {
                    if ("WALLET_TOPUP".equals(row.getCategory())) {
                        walletBuyerTopUp = walletBuyerTopUp.add(amt);
                    } else {
                        walletGranted = walletGranted.add(amt);
                        if ("WALLET_SCRATCH".equals(row.getCategory())) {
                            walletScratch = walletScratch.add(amt);
                        } else if ("WALLET_REFERRAL_REFEREE".equals(row.getCategory())
                                || "WALLET_REFERRAL_REFERRER".equals(row.getCategory())) {
                            walletReferral = walletReferral.add(amt);
                        } else if ("WALLET_STORE_CREDIT".equals(row.getCategory())) {
                            walletStoreCredit = walletStoreCredit.add(amt);
                        } else if ("WALLET_DRIVER_HIRE_REFUND".equals(row.getCategory())) {
                            walletDriverHireRefund = walletDriverHireRefund.add(amt);
                        }
                    }
                } else {
                    walletRedeemed = walletRedeemed.add(amt);
                }
                continue;
            }
            if ("IN".equals(row.getDirection())) {
                totalIn = totalIn.add(amt);
                if ("WALLET_TOPUP".equals(row.getCategory())) {
                    walletTopUpCash = walletTopUpCash.add(amt);
                } else if ("PASS_THROUGH".equals(row.getCashNature())) {
                    passIn = passIn.add(amt);
                } else {
                    platformIn = platformIn.add(amt);
                }
            } else {
                totalOut = totalOut.add(amt);
                if ("PASS_THROUGH".equals(row.getCashNature())) {
                    passOut = passOut.add(amt);
                } else {
                    operatingOut = operatingOut.add(amt);
                }
            }
            PlatformFinanceLedgerResponse.DailySummary day = dailyMap.get(row.getBookDate());
            if (day != null) {
                if ("IN".equals(row.getDirection())) {
                    day.setInflows(day.getInflows().add(amt));
                } else {
                    day.setOutflows(day.getOutflows().add(amt));
                }
                day.setNet(day.getInflows().subtract(day.getOutflows()));
                day.setEntries(day.getEntries() + 1);
            }
        }

        List<PlatformFinanceLedgerResponse.CategoryTotal> categoryTotals = new ArrayList<>(categoryMap.values());
        categoryTotals.sort(Comparator
                .comparing(PlatformFinanceLedgerResponse.CategoryTotal::getDirection)
                .thenComparing(PlatformFinanceLedgerResponse.CategoryTotal::getCategoryLabel));

        List<PlatformFinanceLedgerResponse.TownCashTotal> townTotals = new ArrayList<>(townMap.values());
        townTotals.sort(Comparator.comparing(PlatformFinanceLedgerResponse.TownCashTotal::getInflows).reversed());

        List<PlatformFinanceLedgerResponse.PartyCashTotal> hubTotals = new ArrayList<>(hubMap.values());
        hubTotals.forEach(PlatformFinanceLedgerService::scaleParty);
        hubTotals.sort(Comparator
                .comparing(PlatformFinanceLedgerResponse.PartyCashTotal::getInflows, Comparator.reverseOrder())
                .thenComparing(PlatformFinanceLedgerResponse.PartyCashTotal::getOutflows, Comparator.reverseOrder()));

        List<PlatformFinanceLedgerResponse.PartyCashTotal> vendorTotals = new ArrayList<>(vendorMap.values());
        vendorTotals.forEach(PlatformFinanceLedgerService::scaleParty);
        vendorTotals.sort(Comparator
                .comparing(PlatformFinanceLedgerResponse.PartyCashTotal::getOutflows, Comparator.reverseOrder())
                .thenComparing(PlatformFinanceLedgerResponse.PartyCashTotal::getInflows, Comparator.reverseOrder()));

        List<PlatformFinanceLedgerResponse.LedgerEntry> walletLedger = allRows.stream()
                .filter(row -> "WALLET".equals(row.getPaymentRail()))
                .sorted(Comparator.comparing(PlatformFinanceLedgerResponse.LedgerEntry::getOccurredAt).reversed())
                .collect(Collectors.toCollection(ArrayList::new));
        enrichWalletBuyerLabels(walletLedger);
        enrichWalletDrillDown(walletLedger);

        return PlatformFinanceLedgerResponse.builder()
                .from(from)
                .to(to)
                .townId(townIdFilter)
                .totalInflows(scale(totalIn))
                .totalOutflows(scale(totalOut))
                .netCashMovement(scale(totalIn.subtract(totalOut)))
                .passThroughInflows(scale(passIn))
                .passThroughOutflows(scale(passOut))
                .platformReceipts(scale(platformIn))
                .operatingOutflows(scale(operatingOut))
                .walletGranted(scale(walletGranted))
                .walletRedeemed(scale(walletRedeemed))
                .walletScratch(scale(walletScratch))
                .walletScratchUsed(scale(scratchUsedInPeriod(start, endExclusive)))
                .walletReferral(scale(walletReferral))
                .walletStoreCredit(scale(walletStoreCredit))
                .walletDriverHireRefund(scale(walletDriverHireRefund))
                .walletBuyerTopUp(scale(walletBuyerTopUp))
                .walletTopUpCash(scale(walletTopUpCash))
                .entryCount(allRows.size())
                .truncated(truncated)
                .complianceNote(COMPLIANCE_NOTE)
                .daily(new ArrayList<>(dailyMap.values()))
                .categoryTotals(categoryTotals)
                .townCashTotals(townTotals)
                .hubCashTotals(hubTotals)
                .vendorCashTotals(vendorTotals)
                .entries(rows)
                .walletEntries(walletLedger)
                .build();
    }

    private void enrichWalletBuyerLabels(List<PlatformFinanceLedgerResponse.LedgerEntry> walletLedger) {
        if (walletLedger.isEmpty()) {
            return;
        }
        Set<UUID> buyerIds = walletLedger.stream()
                .map(PlatformFinanceLedgerResponse.LedgerEntry::getCounterpartyId)
                .filter(Objects::nonNull)
                .collect(Collectors.toSet());
        Map<UUID, String> labels = userClient.buyerDisplayLabels(buyerIds);
        for (PlatformFinanceLedgerResponse.LedgerEntry row : walletLedger) {
            UUID buyerId = row.getCounterpartyId();
            if (buyerId == null) {
                continue;
            }
            String label = labels.get(buyerId);
            if (label != null && !label.isBlank()) {
                row.setCounterpartyName(label);
            }
        }
    }

    /** Plain-language wallet drill-down — order numbers only, no internal ids or reference codes. */
    private void enrichWalletDrillDown(List<PlatformFinanceLedgerResponse.LedgerEntry> walletLedger) {
        if (walletLedger.isEmpty()) {
            return;
        }
        Set<UUID> orderIds = walletLedger.stream()
                .map(PlatformFinanceLedgerResponse.LedgerEntry::getOrderId)
                .filter(Objects::nonNull)
                .collect(Collectors.toSet());
        Map<UUID, String> orderNumbers = new HashMap<>();
        if (!orderIds.isEmpty()) {
            for (Payment payment : paymentRepository.findByOrderIdIn(orderIds)) {
                String num = payment.getOrderNumber();
                if (num != null && !num.isBlank()) {
                    orderNumbers.putIfAbsent(payment.getOrderId(), num.trim());
                }
            }
        }
        for (PlatformFinanceLedgerResponse.LedgerEntry row : walletLedger) {
            row.setTransactionReference(null);
            UUID orderId = row.getOrderId();
            if (orderId != null) {
                String num = orderNumbers.get(orderId);
                if (num != null && !num.isBlank()) {
                    row.setPeriodLabel(num);
                }
                row.setOrderId(null);
            }
        }
    }

    private static void accumulateCategory(
            Map<String, PlatformFinanceLedgerResponse.CategoryTotal> map,
            PlatformFinanceLedgerResponse.LedgerEntry row,
            BigDecimal amt) {
        String key = row.getCategory() + "|" + row.getDirection() + "|" + row.getCashNature();
        PlatformFinanceLedgerResponse.CategoryTotal existing = map.get(key);
        if (existing == null) {
            map.put(
                    key,
                    PlatformFinanceLedgerResponse.CategoryTotal.builder()
                            .category(row.getCategory())
                            .categoryLabel(row.getCategoryLabel())
                            .direction(row.getDirection())
                            .cashNature(row.getCashNature())
                            .entryCount(1)
                            .amount(amt)
                            .build());
            return;
        }
        existing.setEntryCount(existing.getEntryCount() + 1);
        existing.setAmount(existing.getAmount().add(amt));
    }

    private static void accumulateTown(
            Map<UUID, PlatformFinanceLedgerResponse.TownCashTotal> map,
            PlatformFinanceLedgerResponse.LedgerEntry row,
            BigDecimal amt) {
        UUID townId = row.getTownId();
        PlatformFinanceLedgerResponse.TownCashTotal t = map.computeIfAbsent(
                townId,
                id -> PlatformFinanceLedgerResponse.TownCashTotal.builder()
                        .townId(id)
                        .inflows(BigDecimal.ZERO)
                        .outflows(BigDecimal.ZERO)
                        .platformReceipts(BigDecimal.ZERO)
                        .passThroughInflows(BigDecimal.ZERO)
                        .passThroughOutflows(BigDecimal.ZERO)
                        .build());
        if ("IN".equals(row.getDirection())) {
            t.setInflows(t.getInflows().add(amt));
            if ("PASS_THROUGH".equals(row.getCashNature())) {
                t.setPassThroughInflows(t.getPassThroughInflows().add(amt));
            } else {
                t.setPlatformReceipts(t.getPlatformReceipts().add(amt));
            }
        } else {
            t.setOutflows(t.getOutflows().add(amt));
            if ("PASS_THROUGH".equals(row.getCashNature())) {
                t.setPassThroughOutflows(t.getPassThroughOutflows().add(amt));
            }
        }
    }

    private static void accumulateParty(
            Map<UUID, PlatformFinanceLedgerResponse.PartyCashTotal> map,
            PlatformFinanceLedgerResponse.LedgerEntry row,
            BigDecimal amt,
            String expectedRole) {
        if (row.getCounterpartyId() == null || !expectedRole.equals(row.getCounterpartyRole())) {
            return;
        }
        PlatformFinanceLedgerResponse.PartyCashTotal t = map.computeIfAbsent(
                row.getCounterpartyId(),
                id -> PlatformFinanceLedgerResponse.PartyCashTotal.builder()
                        .partyId(id)
                        .partyName(row.getCounterpartyName())
                        .inflows(BigDecimal.ZERO)
                        .outflows(BigDecimal.ZERO)
                        .franchiseFees(BigDecimal.ZERO)
                        .codRemittances(BigDecimal.ZERO)
                        .otherInflows(BigDecimal.ZERO)
                        .payouts(BigDecimal.ZERO)
                        .txnCount(0)
                        .build());
        if ((t.getPartyName() == null || t.getPartyName().isBlank()) && row.getCounterpartyName() != null) {
            t.setPartyName(row.getCounterpartyName());
        }
        t.setTxnCount(t.getTxnCount() + 1);
        if ("IN".equals(row.getDirection())) {
            t.setInflows(t.getInflows().add(amt));
            String category = row.getCategory();
            if ("HUB_FRANCHISE_FEE".equals(category)) {
                t.setFranchiseFees(t.getFranchiseFees().add(amt));
            } else if ("HUB_COD_REMITTANCE".equals(category)) {
                t.setCodRemittances(t.getCodRemittances().add(amt));
            } else {
                t.setOtherInflows(t.getOtherInflows().add(amt));
            }
        } else {
            t.setOutflows(t.getOutflows().add(amt));
            t.setPayouts(t.getPayouts().add(amt));
        }
    }

    private static void scaleParty(PlatformFinanceLedgerResponse.PartyCashTotal t) {
        t.setInflows(scale(t.getInflows()));
        t.setOutflows(scale(t.getOutflows()));
        t.setFranchiseFees(scale(t.getFranchiseFees()));
        t.setCodRemittances(scale(t.getCodRemittances()));
        t.setOtherInflows(scale(t.getOtherInflows()));
        t.setPayouts(scale(t.getPayouts()));
    }

    /**
     * Scratch credited in this period, and how much of that credit buyers have spent by the period end.
     * Checkout spends the oldest wallet credit first, so store credit and referrals are used before newer scratch.
     */
    private BigDecimal scratchUsedInPeriod(Instant start, Instant endExclusive) {
        List<WalletTransaction> granted = walletTransactionRepository
                .findByCreatedAtGreaterThanEqualAndCreatedAtLessThanOrderByCreatedAtDesc(start, endExclusive)
                .stream()
                .filter(tx -> "CREDIT".equalsIgnoreCase(tx.getType()) && "SCRATCH_CARD".equals(tx.getReferenceType()))
                .toList();
        if (granted.isEmpty()) {
            return BigDecimal.ZERO;
        }
        Set<UUID> grantIds = granted.stream().map(WalletTransaction::getId).collect(Collectors.toSet());
        Set<UUID> walletIds = granted.stream().map(WalletTransaction::getWalletId).collect(Collectors.toSet());
        Map<UUID, List<CreditLot>> open = new HashMap<>();
        BigDecimal used = BigDecimal.ZERO;
        for (WalletTransaction tx : walletTransactionRepository.findByWalletIdInAndCreatedAtBefore(walletIds, endExclusive)) {
            List<CreditLot> lots = open.computeIfAbsent(tx.getWalletId(), id -> new ArrayList<>());
            BigDecimal amount = tx.getAmount() == null ? BigDecimal.ZERO : tx.getAmount();
            if ("CREDIT".equalsIgnoreCase(tx.getType())) {
                lots.add(new CreditLot(tx.getReferenceType(), amount, grantIds.contains(tx.getId())));
                continue;
            }
            if ("ORDER_ITEM_RESTORE".equals(tx.getReferenceType())) {
                consumeRestore(lots, amount);
                continue;
            }
            used = used.add(consumeFifo(lots, amount));
        }
        return used;
    }

    /** Returns how much of this spend came from scratch credits issued in the report period. */
    private static BigDecimal consumeFifo(List<CreditLot> lots, BigDecimal amount) {
        BigDecimal left = amount;
        BigDecimal fromPeriodScratch = BigDecimal.ZERO;
        for (CreditLot lot : lots) {
            if (left.signum() <= 0) {
                break;
            }
            if (lot.remaining.signum() <= 0) {
                continue;
            }
            BigDecimal take = lot.remaining.min(left);
            lot.remaining = lot.remaining.subtract(take);
            left = left.subtract(take);
            if (lot.periodScratch && "SCRATCH_CARD".equals(lot.source)) {
                fromPeriodScratch = fromPeriodScratch.add(take);
            }
        }
        return fromPeriodScratch;
    }

    /** A restored item puts store credit back by undoing the newest cancel credit, not scratch. */
    private static void consumeRestore(List<CreditLot> lots, BigDecimal amount) {
        BigDecimal left = amount;
        for (int i = lots.size() - 1; i >= 0 && left.signum() > 0; i--) {
            CreditLot lot = lots.get(i);
            if (lot.remaining.signum() <= 0 || lot.source == null || !lot.source.contains("CANCEL")) {
                continue;
            }
            BigDecimal take = lot.remaining.min(left);
            lot.remaining = lot.remaining.subtract(take);
            left = left.subtract(take);
        }
    }

    private static final class CreditLot {
        private final String source;
        private BigDecimal remaining;
        private final boolean periodScratch;

        private CreditLot(String source, BigDecimal remaining, boolean periodScratch) {
            this.source = source;
            this.remaining = remaining;
            this.periodScratch = periodScratch;
        }
    }

    /** Credit sitting in a buyer wallet. Cash moves only when they spend it at checkout. */
    private static boolean isWalletGrant(PlatformFinanceLedgerResponse.LedgerEntry row) {
        return "WALLET".equals(row.getPaymentRail()) && "OUT".equals(row.getDirection());
    }

    private List<PlatformFinanceLedgerResponse.LedgerEntry> walletEntries(
            UUID townIdFilter, Instant start, Instant endExclusive) {
        List<WalletTransaction> txns =
                walletTransactionRepository.findByCreatedAtGreaterThanEqualAndCreatedAtLessThanOrderByCreatedAtDesc(
                        start, endExclusive);
        if (txns.isEmpty()) {
            return List.of();
        }
        Set<UUID> walletIds = txns.stream().map(WalletTransaction::getWalletId).collect(Collectors.toSet());
        Map<UUID, UUID> walletUser = new HashMap<>();
        for (WalletAccount account : walletAccountRepository.findAllById(walletIds)) {
            walletUser.put(account.getId(), account.getUserId());
        }
        Set<UUID> orderIds = txns.stream()
                .map(WalletTransaction::getOrderId)
                .filter(Objects::nonNull)
                .collect(Collectors.toSet());
        Map<UUID, UUID> orderTown = new HashMap<>();
        if (!orderIds.isEmpty()) {
            for (Payment payment : paymentRepository.findByOrderIdIn(orderIds)) {
                if (payment.getTownId() != null) {
                    orderTown.putIfAbsent(payment.getOrderId(), payment.getTownId());
                }
            }
        }
        List<PlatformFinanceLedgerResponse.LedgerEntry> out = new ArrayList<>();
        for (WalletTransaction tx : txns) {
            UUID townId = tx.getOrderId() == null ? null : orderTown.get(tx.getOrderId());
            if (townIdFilter != null && (townId == null || !townIdFilter.equals(townId))) {
                continue;
            }
            out.add(fromWallet(tx, walletUser.get(tx.getWalletId()), townId));
        }
        return out;
    }

    private PlatformFinanceLedgerResponse.LedgerEntry fromWallet(
            WalletTransaction tx, UUID userId, UUID townId) {
        Instant at = tx.getCreatedAt() != null ? tx.getCreatedAt() : Instant.now();
        boolean credit = "CREDIT".equalsIgnoreCase(tx.getType());
        String ref = tx.getReferenceType() == null ? "" : tx.getReferenceType();
        String category;
        String label;
        String narrative;
        if (credit && "SCRATCH_CARD".equals(ref)) {
            category = "WALLET_SCRATCH";
            label = "Scratch card reward";
            narrative = "Reward from a scratch card.";
        } else if (credit && "REFERRAL_REFEREE".equals(ref)) {
            category = "WALLET_REFERRAL_REFEREE";
            label = "Referral welcome gift";
            narrative = "Welcome credit for joining with a friend's referral code.";
        } else if (credit && "REFERRAL_REFERRER".equals(ref)) {
            category = "WALLET_REFERRAL_REFERRER";
            label = "Referral reward";
            narrative = "Thank-you credit after a referred friend's first delivery.";
        } else if (credit && ("ORDER_ITEM_CANCEL".equals(ref) || ref.contains("CANCEL"))) {
            category = "WALLET_STORE_CREDIT";
            label = "Store credit after cancel";
            narrative = firstNonBlank(sanitizeWalletNote(tx.getNote()), "Credit added because an item was cancelled.");
        } else if (credit && "DRIVER_HIRE_REFUND".equals(ref)) {
            category = "WALLET_DRIVER_HIRE_REFUND";
            label = "Hire booking fee refund";
            narrative = firstNonBlank(
                    sanitizeWalletNote(tx.getNote()),
                    "Booking fee returned to buyer wallet when no driver accepted.");
        } else if (credit && "WALLET_LOAD".equals(ref)) {
            category = "WALLET_TOPUP";
            label = "Buyer wallet top-up";
            narrative = "Buyer paid online to add store credit; matched on the cash book as wallet top-up collection.";
        } else if (!credit && "DRIVER_HIRE_BOOKING".equals(ref)) {
            category = "WALLET_REDEEMED";
            label = "Hire booking fee";
            narrative = firstNonBlank(sanitizeWalletNote(tx.getNote()), "Wallet applied to chauffeur booking fee.");
        } else if (!credit && "ORDER_CHECKOUT".equals(ref)) {
            category = "WALLET_REDEEMED";
            label = "Used on order";
            narrative = firstNonBlank(sanitizeWalletNote(tx.getNote()), "Applied to pay for an order at checkout.");
        } else if (!credit && "ORDER_ITEM_RESTORE".equals(ref)) {
            category = "WALLET_RESTORED";
            label = "Store credit reversed";
            narrative = firstNonBlank(sanitizeWalletNote(tx.getNote()), "Credit removed because a cancelled item was put back on the order.");
        } else if (credit) {
            category = "WALLET_OTHER_CREDIT";
            label = "Wallet credit";
            narrative = firstNonBlank(sanitizeWalletNote(tx.getNote()), "Added to the buyer's wallet.");
        } else {
            category = "WALLET_OTHER_DEBIT";
            label = "Wallet adjustment";
            narrative = firstNonBlank(sanitizeWalletNote(tx.getNote()), "Deducted from the buyer's wallet.");
        }
        return PlatformFinanceLedgerResponse.LedgerEntry.builder()
                .entryId(tx.getId())
                .sourceType("WALLET")
                .bookDate(at.atZone(IST).toLocalDate())
                .occurredAt(at)
                .direction(credit ? "OUT" : "IN")
                .category(category)
                .categoryLabel(label)
                .cashNature("OPERATING")
                .amount(money(tx.getAmount()))
                .currency("INR")
                .counterpartyRole("BUYER")
                .counterpartyName("Buyer wallet")
                .counterpartyId(userId)
                .townId(townId)
                .paymentRail("WALLET")
                .transactionReference(null)
                .narrative(narrative)
                .orderId(tx.getOrderId())
                .build();
    }

    private static String sanitizeWalletNote(String note) {
        if (note == null || note.isBlank()) {
            return null;
        }
        String trimmed = note.trim();
        return trimmed
                .replaceAll(
                        "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}",
                        "")
                .replaceAll("\\s{2,}", " ")
                .trim();
    }

    /** Buyer prepaid wallet load (Razorpay/UPI) — not a marketplace order pass-through. */
    boolean isBuyerWalletLoadPayment(Payment payment) {
        if (payment == null) {
            return false;
        }
        if (payment.getOrderId() != null && buyerWalletLoadRequestRepository.existsById(payment.getOrderId())) {
            return true;
        }
        String orderNumber = payment.getOrderNumber();
        if (orderNumber != null && orderNumber.startsWith("WL")) {
            return true;
        }
        String idem = payment.getIdempotencyKey();
        return idem != null && idem.startsWith("wallet-load");
    }

    private PlatformFinanceLedgerResponse.LedgerEntry fromBuyerWalletLoadPayment(Payment payment) {
        Instant at = payment.getPaidAt() != null ? payment.getPaidAt() : payment.getCreatedAt();
        String ref = firstNonBlank(
                payment.getOrderNumber(),
                payment.getGatewayPaymentId(),
                payment.getGatewayOrderId(),
                payment.getId().toString());
        return PlatformFinanceLedgerResponse.LedgerEntry.builder()
                .entryId(payment.getId())
                .sourceType("BUYER_WALLET_LOAD")
                .bookDate(at.atZone(IST).toLocalDate())
                .occurredAt(at)
                .direction("IN")
                .category("WALLET_TOPUP")
                .categoryLabel("Buyer wallet top-up")
                .cashNature("OPERATING")
                .amount(money(payment.getAmount()))
                .currency(payment.getCurrency())
                .counterpartyRole("BUYER")
                .counterpartyName(maskPhone(payment.getBuyerPhone(), "Buyer"))
                .counterpartyId(payment.getBuyerId())
                .townId(payment.getTownId())
                .paymentRail(payment.getGateway().name() + " / " + payment.getMethod())
                .transactionReference(ref)
                .narrative(
                        "Buyer added money to KoyaKart wallet — bank receipt; same amount increases wallet liability until spent at checkout.")
                .orderId(payment.getOrderId())
                .build();
    }

    private static boolean isDriverHireSubscriptionPayment(Payment payment) {
        if (payment == null) {
            return false;
        }
        String orderNumber = payment.getOrderNumber();
        if (orderNumber != null && orderNumber.startsWith("HD-SUB")) {
            return true;
        }
        String idem = payment.getIdempotencyKey();
        return idem != null && idem.contains("hire-driver-sub");
    }

    private static boolean isDriverHireAcceptTopUpPayment(Payment payment) {
        if (payment == null) {
            return false;
        }
        String orderNumber = payment.getOrderNumber();
        if (orderNumber != null && orderNumber.startsWith("HD-ACCEPT")) {
            return true;
        }
        String idem = payment.getIdempotencyKey();
        return idem != null && idem.contains("hire-driver-accept");
    }

    private static boolean isDriverHireSecurityDepositTopUpPayment(Payment payment) {
        if (payment == null) {
            return false;
        }
        String orderNumber = payment.getOrderNumber();
        if (orderNumber != null && orderNumber.startsWith("HD-DEPOSIT")) {
            return true;
        }
        String idem = payment.getIdempotencyKey();
        return idem != null && idem.contains("hire-driver-deposit");
    }

    /** Chauffeur trip booking fee (not driver subscription, not grocery pass-through). */
    private static boolean isDriverHireBookingPayment(Payment payment) {
        if (payment == null) {
            return false;
        }
        String orderNumber = payment.getOrderNumber();
        return orderNumber != null
                && orderNumber.startsWith("HD")
                && !orderNumber.startsWith("HD-SUB")
                && !orderNumber.startsWith("HD-ACCEPT")
                && !orderNumber.startsWith("HD-DEPOSIT");
    }

    private PlatformFinanceLedgerResponse.LedgerEntry fromDriverHireSecurityDepositTopUpPayment(Payment payment) {
        Instant at = payment.getPaidAt() != null ? payment.getPaidAt() : payment.getCreatedAt();
        String ref = firstNonBlank(
                payment.getOrderNumber(),
                payment.getGatewayPaymentId(),
                payment.getGatewayOrderId(),
                payment.getId().toString());
        return PlatformFinanceLedgerResponse.LedgerEntry.builder()
                .entryId(payment.getId())
                .sourceType("DRIVER_HIRE_SECURITY_DEPOSIT_TOPUP")
                .bookDate(at.atZone(IST).toLocalDate())
                .occurredAt(at)
                .direction("IN")
                .category("DRIVER_HIRE_SECURITY_DEPOSIT_TOPUP")
                .categoryLabel("Driver security deposit top-up")
                .cashNature("OPERATING")
                .amount(money(payment.getAmount()))
                .currency(payment.getCurrency())
                .counterpartyRole("DRIVER")
                .counterpartyName(hireDriverClient
                        .displayName(payment.getBuyerId())
                        .orElseGet(() -> maskPhone(payment.getBuyerPhone(), "Driver")))
                .counterpartyId(payment.getBuyerId())
                .townId(payment.getTownId())
                .paymentRail(payment.getGateway().name() + " / " + payment.getMethod())
                .transactionReference(ref)
                .narrative("Driver refundable security deposit top-up — held on hub ledger for no-show penalties.")
                .orderId(payment.getOrderId())
                .build();
    }

    private PlatformFinanceLedgerResponse.LedgerEntry fromDriverHireSecurityDepositTopUpPurchase(
            com.hyperlocalmart.payment.client.dto.HireDriverSecurityDepositTopUpLedgerRow purchase) {
        Instant at = purchase.getPaidAt();
        String ref = "HD-DEPOSIT-" + purchase.getPurchaseId().toString().substring(0, 8).toUpperCase();
        UUID entryId = purchase.getPaymentId() != null ? purchase.getPaymentId() : purchase.getPurchaseId();
        String counterparty = hireDriverClient
                .displayName(purchase.getUserId())
                .orElseGet(() -> maskPhone(purchase.getDriverPhone(), "Driver"));
        return PlatformFinanceLedgerResponse.LedgerEntry.builder()
                .entryId(entryId)
                .sourceType("DRIVER_HIRE_SECURITY_DEPOSIT_TOPUP")
                .bookDate(at.atZone(IST).toLocalDate())
                .occurredAt(at)
                .direction("IN")
                .category("DRIVER_HIRE_SECURITY_DEPOSIT_TOPUP")
                .categoryLabel("Driver security deposit top-up")
                .cashNature("OPERATING")
                .amount(money(purchase.getAmount()))
                .currency("INR")
                .counterpartyRole("DRIVER")
                .counterpartyName(counterparty)
                .counterpartyId(purchase.getUserId())
                .townId(purchase.getTownId())
                .paymentRail("GATEWAY")
                .transactionReference(ref)
                .narrative("Driver refundable security deposit top-up — held on hub ledger for no-show penalties.")
                .orderId(purchase.getPurchaseId())
                .build();
    }

    private PlatformFinanceLedgerResponse.LedgerEntry fromDriverHireBookingPayment(Payment payment) {
        Instant at = payment.getPaidAt() != null ? payment.getPaidAt() : payment.getCreatedAt();
        String ref = firstNonBlank(
                payment.getOrderNumber(),
                payment.getGatewayPaymentId(),
                payment.getGatewayOrderId(),
                payment.getId().toString());
        return PlatformFinanceLedgerResponse.LedgerEntry.builder()
                .entryId(payment.getId())
                .sourceType("DRIVER_HIRE_BOOKING")
                .bookDate(at.atZone(IST).toLocalDate())
                .occurredAt(at)
                .direction("IN")
                .category("DRIVER_HIRE_BOOKING")
                .categoryLabel("Driver hire booking fee")
                .cashNature("OPERATING")
                .amount(money(payment.getAmount()))
                .currency(payment.getCurrency())
                .counterpartyRole("BUYER")
                .counterpartyName(maskPhone(payment.getBuyerPhone(), "Buyer"))
                .counterpartyId(payment.getBuyerId())
                .townId(payment.getTownId())
                .paymentRail(payment.getGateway().name() + " / " + payment.getMethod())
                .transactionReference(ref)
                .narrative("Chauffeur booking fee — platform revenue; alerts invited drivers after payment.")
                .orderId(payment.getOrderId())
                .build();
    }

    private PlatformFinanceLedgerResponse.LedgerEntry fromDriverHireAcceptTopUpPayment(Payment payment) {
        Instant at = payment.getPaidAt() != null ? payment.getPaidAt() : payment.getCreatedAt();
        String ref = firstNonBlank(
                payment.getOrderNumber(),
                payment.getGatewayPaymentId(),
                payment.getGatewayOrderId(),
                payment.getId().toString());
        return PlatformFinanceLedgerResponse.LedgerEntry.builder()
                .entryId(payment.getId())
                .sourceType("DRIVER_HIRE_ACCEPT_TOPUP")
                .bookDate(at.atZone(IST).toLocalDate())
                .occurredAt(at)
                .direction("IN")
                .category("DRIVER_HIRE_ACCEPT_TOPUP")
                .categoryLabel("Driver accept top-up")
                .cashNature("OPERATING")
                .amount(money(payment.getAmount()))
                .currency(payment.getCurrency())
                .counterpartyRole("DRIVER")
                .counterpartyName(hireDriverClient
                        .displayName(payment.getBuyerId())
                        .orElseGet(() -> maskPhone(payment.getBuyerPhone(), "Driver")))
                .counterpartyId(payment.getBuyerId())
                .townId(payment.getTownId())
                .paymentRail(payment.getGateway().name() + " / " + payment.getMethod())
                .transactionReference(ref)
                .narrative(
                        "Driver accept top-up pack (credits + security deposit when due) — platform revenue for hire-a-driver.")
                .orderId(payment.getOrderId())
                .build();
    }

    private PlatformFinanceLedgerResponse.LedgerEntry fromDriverHireAcceptTopUpPurchase(
            com.hyperlocalmart.payment.client.dto.HireDriverAcceptRechargeLedgerRow purchase) {
        Instant at = purchase.getPaidAt();
        String ref = "HD-ACCEPT-" + purchase.getPurchaseId().toString().substring(0, 8).toUpperCase();
        UUID entryId = purchase.getPaymentId() != null ? purchase.getPaymentId() : purchase.getPurchaseId();
        String label = purchase.getPlanLabel() == null ? "top-up" : purchase.getPlanLabel().trim();
        String counterparty = hireDriverClient
                .displayName(purchase.getUserId())
                .orElseGet(() -> maskPhone(purchase.getDriverPhone(), "Driver"));
        return PlatformFinanceLedgerResponse.LedgerEntry.builder()
                .entryId(entryId)
                .sourceType("DRIVER_HIRE_ACCEPT_TOPUP")
                .bookDate(at.atZone(IST).toLocalDate())
                .occurredAt(at)
                .direction("IN")
                .category("DRIVER_HIRE_ACCEPT_TOPUP")
                .categoryLabel("Driver accept top-up")
                .cashNature("OPERATING")
                .amount(money(purchase.getAmount()))
                .currency("INR")
                .counterpartyRole("DRIVER")
                .counterpartyName(counterparty)
                .counterpartyId(purchase.getUserId())
                .townId(purchase.getTownId())
                .paymentRail("GATEWAY")
                .transactionReference(ref)
                .narrative(
                        "Driver accept top-up ("
                                + (label.isBlank() ? "pack" : label)
                                + ", "
                                + purchase.getAcceptCredits()
                                + " credits) — includes security top-up when due.")
                .orderId(purchase.getPurchaseId())
                .build();
    }

    private PlatformFinanceLedgerResponse.LedgerEntry fromDriverHireSubscriptionPayment(Payment payment) {
        Instant at = payment.getPaidAt() != null ? payment.getPaidAt() : payment.getCreatedAt();
        String ref = firstNonBlank(
                payment.getOrderNumber(),
                payment.getGatewayPaymentId(),
                payment.getGatewayOrderId(),
                payment.getId().toString());
        return PlatformFinanceLedgerResponse.LedgerEntry.builder()
                .entryId(payment.getId())
                .sourceType("DRIVER_HIRE_SUBSCRIPTION")
                .bookDate(at.atZone(IST).toLocalDate())
                .occurredAt(at)
                .direction("IN")
                .category("DRIVER_HIRE_SUBSCRIPTION")
                .categoryLabel("Driver hire subscription")
                .cashNature("OPERATING")
                .amount(money(payment.getAmount()))
                .currency(payment.getCurrency())
                .counterpartyRole("DRIVER")
                .counterpartyName(hireDriverClient
                        .displayName(payment.getBuyerId())
                        .orElseGet(() -> maskPhone(payment.getBuyerPhone(), "Driver")))
                .counterpartyId(payment.getBuyerId())
                .townId(payment.getTownId())
                .paymentRail(payment.getGateway().name() + " / " + payment.getMethod())
                .transactionReference(ref)
                .narrative(
                        "Driver subscription (monthly/yearly plan) — platform revenue for hire-a-driver in this town.")
                .orderId(payment.getOrderId())
                .build();
    }

    private PlatformFinanceLedgerResponse.LedgerEntry fromDriverHireSubscriptionPurchase(
            HireDriverSubscriptionLedgerRow purchase) {
        Instant at = purchase.getPaidAt();
        String ref = "HD-SUB-" + purchase.getPurchaseId().toString().substring(0, 8).toUpperCase();
        UUID entryId = purchase.getPaymentId() != null ? purchase.getPaymentId() : purchase.getPurchaseId();
        String plan = purchase.getPlan() == null ? "" : purchase.getPlan().trim();
        String counterparty = hireDriverClient
                .displayName(purchase.getUserId())
                .orElseGet(() -> maskPhone(purchase.getDriverPhone(), "Driver"));
        return PlatformFinanceLedgerResponse.LedgerEntry.builder()
                .entryId(entryId)
                .sourceType("DRIVER_HIRE_SUBSCRIPTION")
                .bookDate(at.atZone(IST).toLocalDate())
                .occurredAt(at)
                .direction("IN")
                .category("DRIVER_HIRE_SUBSCRIPTION")
                .categoryLabel("Driver hire subscription")
                .cashNature("OPERATING")
                .amount(money(purchase.getAmount()))
                .currency("INR")
                .counterpartyRole("DRIVER")
                .counterpartyName(counterparty)
                .counterpartyId(purchase.getUserId())
                .townId(purchase.getTownId())
                .paymentRail("GATEWAY")
                .transactionReference(ref)
                .narrative(
                        "Driver subscription ("
                                + (plan.isBlank() ? "plan" : plan.toLowerCase())
                                + ") — platform revenue for hire-a-driver in this town.")
                .orderId(purchase.getPurchaseId())
                .build();
    }

    private PlatformFinanceLedgerResponse.LedgerEntry fromOnlinePayment(Payment payment) {
        Instant at = payment.getPaidAt() != null ? payment.getPaidAt() : payment.getCreatedAt();
        String ref = firstNonBlank(payment.getGatewayPaymentId(), payment.getGatewayOrderId());
        String orderNo = payment.getOrderNumber() == null ? "" : payment.getOrderNumber();
        String key = payment.getIdempotencyKey() == null ? "" : payment.getIdempotencyKey();
        boolean homeService = orderNo.startsWith("HS") || key.contains("-hs-pay");
        return PlatformFinanceLedgerResponse.LedgerEntry.builder()
                .entryId(payment.getId())
                .sourceType("ORDER_PAYMENT")
                .bookDate(at.atZone(IST).toLocalDate())
                .occurredAt(at)
                .direction("IN")
                .category(homeService ? "HOME_SERVICE_COLLECTION" : "ONLINE_ORDER_COLLECTION")
                .categoryLabel(homeService ? "Home service collection (buyer)" : "Online order collection (buyer)")
                .cashNature("PASS_THROUGH")
                .amount(money(payment.getAmount()))
                .currency(payment.getCurrency())
                .counterpartyRole("BUYER")
                .counterpartyName("Buyer")
                .counterpartyId(payment.getBuyerId())
                .townId(payment.getTownId())
                .paymentRail(payment.getGateway().name() + " / " + payment.getMethod())
                .transactionReference(ref)
                .narrative(homeService
                        ? "Buyer paid for a home-service booking. Platform fee + booker commission stay with KoyaKart; technician labour net is remitted on Accounts payout."
                        : "Buyer paid online for marketplace order; vendor share settled separately as payout.")
                .orderId(payment.getOrderId())
                .build();
    }

    private PlatformFinanceLedgerResponse.LedgerEntry fromMembership(BuyerMembershipPurchase purchase) {
        Instant at = purchase.getPaidAt();
        return PlatformFinanceLedgerResponse.LedgerEntry.builder()
                .entryId(purchase.getId())
                .sourceType("MEMBERSHIP")
                .bookDate(at.atZone(IST).toLocalDate())
                .occurredAt(at)
                .direction("IN")
                .category("MEMBERSHIP_FEE")
                .categoryLabel("Buyer membership fee")
                .cashNature("OPERATING")
                .amount(money(purchase.getPriceSnapshot()))
                .currency("INR")
                .counterpartyRole("BUYER")
                .counterpartyName(maskPhone(purchase.getBuyerPhoneSnapshot(), "Buyer"))
                .counterpartyId(purchase.getBuyerId())
                .townId(purchase.getTownId())
                .paymentRail(purchase.getPaymentChannel() != null ? purchase.getPaymentChannel().name() : "UNKNOWN")
                .transactionReference(purchase.getId().toString())
                .narrative("Membership plan " + purchase.getSlab() + " (" + purchase.getDurationMonths() + " mo) — platform revenue.")
                .build();
    }

    private PlatformFinanceLedgerResponse.LedgerEntry fromCodRemittance(CodHubPlatformRemittance remittance) {
        Instant at = remittance.getCreatedAt() != null ? remittance.getCreatedAt() : remittance.getRemittanceDate().atStartOfDay(IST).toInstant();
        return PlatformFinanceLedgerResponse.LedgerEntry.builder()
                .entryId(remittance.getId())
                .sourceType("COD_HUB_REMITTANCE")
                .bookDate(remittance.getRemittanceDate())
                .occurredAt(at)
                .direction("IN")
                .category("HUB_COD_REMITTANCE")
                .categoryLabel("Hub COD remittance to company")
                .cashNature("PASS_THROUGH")
                .amount(money(remittance.getAmount()))
                .currency("INR")
                .counterpartyRole("HUB")
                .counterpartyName(payeeDisplayNameService.forHub(remittance.getHubId()))
                .counterpartyId(remittance.getHubId())
                .townId(remittance.getTownId())
                .paymentRail("BANK")
                .transactionReference(firstNonBlank(remittance.getReference(), remittance.getId().toString()))
                .narrative("Hub remitted COD cash collected from buyers on delivery (verified bank transfer).")
                .build();
    }

    /** Bank date for money the vendor sent. Statement day when set; otherwise the ack time, not admin confirm. */
    static Instant cashInstant(Settlement settlement) {
        if (settlement.getDirection() == SettlementDirection.COLLECTION) {
            if (settlement.getBankPaidOn() != null) {
                return settlement.getBankPaidOn().atStartOfDay(IST).toInstant();
            }
            if (settlement.getVendorPaidAt() != null) {
                return settlement.getVendorPaidAt();
            }
        }
        return settlement.getPaidAt() != null ? settlement.getPaidAt() : settlement.getCreatedAt();
    }

    /** When admin confirmed a vendor payment. Null when there is no separate confirmation. */
    static Instant verifiedInstant(Settlement settlement) {
        if (settlement.getDirection() == SettlementDirection.COLLECTION
                && settlement.getVendorPaidAt() != null
                && settlement.getPaidAt() != null) {
            return settlement.getPaidAt();
        }
        return null;
    }

    private PlatformFinanceLedgerResponse.LedgerEntry fromSettlement(Settlement settlement) {
        Instant at = cashInstant(settlement);
        Instant verified = verifiedInstant(settlement);
        boolean collection = settlement.getDirection() == SettlementDirection.COLLECTION;
        boolean franchise = settlement.getLineItems() != null && settlement.getLineItems().stream()
                .anyMatch(l -> "FRANCHISE".equalsIgnoreCase(l.getLineType()));

        String direction = collection ? "IN" : "OUT";
        String category;
        String categoryLabel;
        String cashNature;
        String counterpartyRole;
        String narrative;

        if (collection && franchise) {
            category = "HUB_FRANCHISE_FEE";
            categoryLabel = "Hub franchise fee received";
            cashNature = "OPERATING";
            counterpartyRole = "HUB";
            narrative = "Franchise fee received from hub for the operating period.";
        } else if (collection && isHomeServiceSettlement(settlement)) {
            category = "HOME_SERVICE_FEE_COLLECTION";
            categoryLabel = "Home service fees from technician (COD)";
            cashNature = "OPERATING";
            counterpartyRole = "SERVICE_TECHNICIAN";
            narrative = "Technician held COD. KoyaKart collected platform fee + booking fee + booker commission + helper commission.";
        } else if (collection && settlement.getPayeeType() == SettlementPayeeType.VENDOR) {
            category = "VENDOR_FEE_COLLECTION";
            categoryLabel = "Vendor fees received";
            cashNature = "OPERATING";
            counterpartyRole = "VENDOR";
            narrative = "Commission / monthly fee collected from vendor (shop already held COD, or monthly due).";
        } else if (collection) {
            category = "HUB_COLLECTION";
            categoryLabel = "Collection from hub";
            cashNature = "OPERATING";
            counterpartyRole = "HUB";
            narrative = "Amount collected from hub (non-vendor pass-through).";
        } else if (settlement.getPayeeType() == SettlementPayeeType.VENDOR) {
            if (isHomeServiceSettlement(settlement)) {
                category = "TECHNICIAN_PAYOUT";
                categoryLabel = "Technician labour payout";
                narrative = "Paid technician labour net + parts after KoyaKart helper commission.";
                cashNature = "PASS_THROUGH";
                counterpartyRole = "SERVICE_TECHNICIAN";
            } else if (isDeliveryPartnerPassThroughSettlement(settlement)) {
                category = "VENDOR_DELIVERY_PARTNER_PAYOUT";
                categoryLabel = "Delivery partner pass-through to shop";
                narrative = "KoyaKart paid shop for vendor-agent delivery partner pass-through (shop pays rider).";
                cashNature = "PASS_THROUGH";
                counterpartyRole = "VENDOR";
            } else {
                category = "VENDOR_PAYOUT";
                categoryLabel = "Vendor goods payout";
                narrative = "Paid vendor for delivered goods (marketplace pass-through; not platform income).";
                cashNature = "PASS_THROUGH";
                counterpartyRole = "VENDOR";
            }
        } else if (settlement.getPayeeType() == SettlementPayeeType.AGENT) {
            category = "AGENT_DELIVERY_PAYOUT";
            categoryLabel = "Delivery agent payout";
            cashNature = "PASS_THROUGH";
            counterpartyRole = "DELIVERY_AGENT";
            narrative = "Paid delivery agent for completed trips/orders.";
        } else if (settlement.getPayeeType() == SettlementPayeeType.SERVICE_TECHNICIAN
                && settlement.getLineItems() != null
                && settlement.getLineItems().stream()
                .anyMatch(l -> "SECURITY_DEPOSIT_REFUND".equalsIgnoreCase(l.getLineType()))) {
            category = "TECHNICIAN_SECURITY_DEPOSIT_REFUND";
            categoryLabel = "Technician security deposit refund";
            cashNature = "PASS_THROUGH";
            counterpartyRole = "SERVICE_TECHNICIAN";
            narrative = "Refunded refundable security deposit held for home-services technician duty.";
        } else if (settlement.getPayeeType() == SettlementPayeeType.HIRE_DRIVER
                && settlement.getLineItems() != null
                && settlement.getLineItems().stream()
                .anyMatch(l -> "SECURITY_DEPOSIT_REFUND".equalsIgnoreCase(l.getLineType()))) {
            category = "DRIVER_HIRE_SECURITY_DEPOSIT_REFUND";
            categoryLabel = "Driver security deposit refund";
            cashNature = "PASS_THROUGH";
            counterpartyRole = "HIRE_DRIVER";
            narrative = "Refunded refundable security deposit held for hire-a-driver duty.";
        } else if (settlement.getPayeeType() == SettlementPayeeType.HIRE_DRIVER) {
            category = "DRIVER_HIRE_TRIP_FEE_COLLECTION";
            categoryLabel = "Driver hire trip fee (out)";
            cashNature = "OPERATING";
            counterpartyRole = "HIRE_DRIVER";
            narrative = "Driver hire per-ride platform fee settlement.";
        } else if (settlement.getLineItems() != null && settlement.getLineItems().stream()
                .anyMatch(l -> "HUB_ALLOWANCE".equalsIgnoreCase(l.getLineType()))) {
            category = "HUB_ALLOWANCE_PAYOUT";
            categoryLabel = "Hub fixed allowance payout";
            cashNature = "OPERATING";
            counterpartyRole = "HUB";
            narrative = "Fixed-period allowance paid to hub per town pay rules.";
        } else {
            category = "HUB_DELIVERY_PAYOUT";
            categoryLabel = "Hub delivery commission payout";
            cashNature = "PASS_THROUGH";
            counterpartyRole = "HUB";
            narrative = "Paid hub delivery commission for completed legs.";
        }

        String period = settlement.getPeriodStart() + " → " + settlement.getPeriodEnd();

        return PlatformFinanceLedgerResponse.LedgerEntry.builder()
                .entryId(settlement.getId())
                .sourceType("SETTLEMENT")
                .bookDate(at.atZone(IST).toLocalDate())
                .occurredAt(at)
                .verifiedDate(verified == null ? null : verified.atZone(IST).toLocalDate())
                .direction(direction)
                .category(category)
                .categoryLabel(categoryLabel)
                .cashNature(cashNature)
                .amount(money(settlement.getNetAmount()))
                .currency("INR")
                .counterpartyRole(counterpartyRole)
                .counterpartyName(payeeDisplayNameService.forSettlement(settlement))
                .counterpartyId(settlement.getPayeeId())
                .townId(settlement.getTownId())
                .paymentRail(settlement.getPayoutMethod())
                .transactionReference(settlement.getTransactionReference())
                .narrative(narrative)
                .orderCount(orderCountFromLines(settlement.getLineItems()))
                .periodLabel(period)
                .settlementId(settlement.getId())
                .build();
    }

    static boolean isDeliveryPartnerPassThroughSettlement(Settlement settlement) {
        if (settlement.getLineItems() == null || settlement.getLineItems().isEmpty()) {
            return false;
        }
        boolean hasRider = false;
        boolean hasGoods = false;
        for (SettlementLineItem line : settlement.getLineItems()) {
            String type = line.getLineType();
            if (type == null) {
                continue;
            }
            if ("VENDOR_AGENT_RIDER".equalsIgnoreCase(type)) {
                hasRider = true;
            } else if ("ORDER".equalsIgnoreCase(type)) {
                hasGoods = true;
            }
        }
        return hasRider && !hasGoods;
    }

    static boolean isHomeServiceSettlement(Settlement settlement) {
        if (settlement.getLineItems() == null || settlement.getLineItems().isEmpty()) {
            return false;
        }
        return settlement.getLineItems().stream()
                .map(SettlementLineItem::getOrderNumber)
                .filter(n -> n != null && !n.isBlank())
                .anyMatch(n -> n.startsWith("HS"));
    }

    private PlatformFinanceLedgerResponse.LedgerEntry fromShopRiderPayment(VendorShopRiderPayment payment) {
        Instant at = payment.getPaidAt() != null ? payment.getPaidAt() : payment.getCreatedAt();
        String vendorName = payeeDisplayNameService.forVendor(payment.getVendorId());
        String agentName = payeeDisplayNameService.forAgent(payment.getAgentId());
        String rail = firstNonBlank(payment.getPaymentMethod(), "SHOP");
        String orderLabel = firstNonBlank(payment.getOrderNumber(), payment.getOrderId() == null
                ? null
                : payment.getOrderId().toString());
        return PlatformFinanceLedgerResponse.LedgerEntry.builder()
                .entryId(payment.getId())
                .sourceType("SHOP_RIDER_PAYMENT")
                .bookDate(at.atZone(IST).toLocalDate())
                .occurredAt(at)
                .direction("OUT")
                .category("SHOP_RIDER_PAY")
                .categoryLabel("Shop paid delivery partner")
                .cashNature("SHOP_DISBURSE")
                .amount(money(payment.getAmount()))
                .currency("INR")
                .counterpartyRole("DELIVERY_AGENT")
                .counterpartyName(agentName)
                .counterpartyId(payment.getAgentId())
                .townId(payment.getTownId())
                .paymentRail(rail)
                .transactionReference(orderLabel)
                .narrative("Shop " + vendorName + " paid delivery partner " + agentName
                        + " for order " + orderLabel + " (not a KoyaKart bank movement).")
                .orderCount(1)
                .orderId(payment.getOrderId())
                .build();
    }

    private PlatformFinanceLedgerResponse.LedgerEntry fromRefund(Refund refund) {
        Instant at = refund.getRefundedAt() != null ? refund.getRefundedAt() : refund.getCreatedAt();
        return PlatformFinanceLedgerResponse.LedgerEntry.builder()
                .entryId(refund.getId())
                .sourceType("REFUND")
                .bookDate(at.atZone(IST).toLocalDate())
                .occurredAt(at)
                .direction("OUT")
                .category("BUYER_REFUND")
                .categoryLabel("Refund to buyer")
                .cashNature("OPERATING")
                .amount(money(refund.getAmount()))
                .currency("INR")
                .counterpartyRole("BUYER")
                .counterpartyName("Buyer")
                .townId(null)
                .paymentRail("GATEWAY")
                .transactionReference(firstNonBlank(refund.getGatewayRefundId(), refund.getId().toString()))
                .narrative("Refund to buyer for order — reduces collections.")
                .orderId(refund.getOrderId())
                .build();
    }

    private static int orderCountFromLines(List<SettlementLineItem> lines) {
        if (lines == null || lines.isEmpty()) {
            return 0;
        }
        return (int) lines.stream()
                .map(line -> {
                    if (line.getOrderNumber() != null && !line.getOrderNumber().isBlank()) {
                        return line.getOrderNumber();
                    }
                    return line.getOrderId() == null ? null : line.getOrderId().toString();
                })
                .filter(Objects::nonNull)
                .distinct()
                .count();
    }

    private static String maskPhone(String phone, String roleLabel) {
        String label = roleLabel == null || roleLabel.isBlank() ? "Party" : roleLabel.trim();
        if (phone == null || phone.length() < 4) {
            return label;
        }
        return label + " " + phone.substring(phone.length() - 4);
    }

    private static String maskPhone(String phone) {
        return maskPhone(phone, "Buyer");
    }

    private static String firstNonBlank(String... values) {
        for (String v : values) {
            if (v != null && !v.isBlank()) {
                return v;
            }
        }
        return null;
    }

    private static BigDecimal money(BigDecimal value) {
        if (value == null) {
            return BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        }
        return value.setScale(2, RoundingMode.HALF_UP);
    }

    private static BigDecimal scale(BigDecimal value) {
        return value.setScale(2, RoundingMode.HALF_UP);
    }

    private void validateRange(LocalDate from, LocalDate to) {
        if (from == null || to == null) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "'from' and 'to' are required");
        }
        if (from.isAfter(to)) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "'from' must be on or before 'to'");
        }
        long days = ChronoUnit.DAYS.between(from, to) + 1;
        if (days > MAX_RANGE_DAYS) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Date range cannot exceed " + MAX_RANGE_DAYS + " days");
        }
    }
}
