package com.hyperlocalmart.user.repository;

import com.hyperlocalmart.user.entity.HireDriverRegisterChallenge;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;
import java.util.UUID;

public interface HireDriverRegisterChallengeRepository extends JpaRepository<HireDriverRegisterChallenge, UUID> {

    Optional<HireDriverRegisterChallenge> findFirstByPhoneAndUsedAtIsNullOrderByCreatedAtDesc(String phone);
}