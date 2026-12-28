package com.hyperlocalmart.user.repository;

import com.hyperlocalmart.user.entity.ServiceTechnicianRegisterChallenge;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.UUID;

public interface ServiceTechnicianRegisterChallengeRepository
        extends JpaRepository<ServiceTechnicianRegisterChallenge, UUID> {}