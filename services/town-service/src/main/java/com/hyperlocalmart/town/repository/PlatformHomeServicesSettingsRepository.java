package com.hyperlocalmart.town.repository;

import com.hyperlocalmart.town.entity.PlatformHomeServicesSettings;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.UUID;

public interface PlatformHomeServicesSettingsRepository extends JpaRepository<PlatformHomeServicesSettings, UUID> {}