package com.hyperlocalmart.user.repository;

import com.hyperlocalmart.user.entity.HireDriverAcceptWallet;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.UUID;

public interface HireDriverAcceptWalletRepository extends JpaRepository<HireDriverAcceptWallet, UUID> {}