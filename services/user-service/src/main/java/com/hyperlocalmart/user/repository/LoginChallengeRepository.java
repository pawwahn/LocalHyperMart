package com.hyperlocalmart.user.repository;

import com.hyperlocalmart.user.entity.LoginChallenge;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.UUID;

public interface LoginChallengeRepository extends JpaRepository<LoginChallenge, UUID> {
}