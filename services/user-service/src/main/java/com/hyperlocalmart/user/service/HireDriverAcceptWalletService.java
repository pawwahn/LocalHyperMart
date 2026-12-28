package com.hyperlocalmart.user.service;

import com.hyperlocalmart.user.entity.HireDriverAcceptWallet;
import com.hyperlocalmart.user.repository.HireDriverAcceptWalletRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class HireDriverAcceptWalletService {

    private final HireDriverAcceptWalletRepository repository;

    @Transactional(readOnly = true)
    public int balance(UUID userId) {
        if (userId == null) {
            return 0;
        }
        return repository.findById(userId).map(HireDriverAcceptWallet::getBalance).orElse(0);
    }

    @Transactional
    public HireDriverAcceptWallet ensureWallet(UUID userId) {
        return repository.findById(userId).orElseGet(() -> {
            HireDriverAcceptWallet row = new HireDriverAcceptWallet();
            row.setUserId(userId);
            row.setBalance(0);
            row.setUpdatedAt(Instant.now());
            return repository.save(row);
        });
    }

    @Transactional
    public int credit(UUID userId, int credits) {
        if (userId == null || credits <= 0) {
            return balance(userId);
        }
        HireDriverAcceptWallet wallet = ensureWallet(userId);
        int next = wallet.getBalance() + credits;
        wallet.setBalance(next);
        wallet.setUpdatedAt(Instant.now());
        repository.save(wallet);
        return next;
    }
}