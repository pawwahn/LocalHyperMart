package com.hyperlocalmart.town.repository;

import com.hyperlocalmart.town.entity.TownConfig;
import org.springframework.data.jpa.repository.JpaRepository;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

public interface TownConfigRepository extends JpaRepository<TownConfig, UUID> {

    Optional<TownConfig> findFirstByTownIdAndConfigKeyAndEffectiveToIsNullOrderByEffectiveFromDesc(
            UUID townId, String configKey);

    java.util.List<TownConfig> findByTownIdAndConfigKeyAndEffectiveFromLessThanEqualOrderByEffectiveFromDesc(
            UUID townId, String configKey, Instant at);

    java.util.List<TownConfig> findByTownIdAndConfigKeyOrderByEffectiveFromAsc(UUID townId, String configKey);
}
