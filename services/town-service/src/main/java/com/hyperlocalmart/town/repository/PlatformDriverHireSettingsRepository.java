package com.hyperlocalmart.town.repository;

import com.hyperlocalmart.town.entity.PlatformDriverHireSettings;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.UUID;

public interface PlatformDriverHireSettingsRepository extends JpaRepository<PlatformDriverHireSettings, UUID> {}