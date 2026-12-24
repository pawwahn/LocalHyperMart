package com.hyperlocalmart.town.repository;

import com.hyperlocalmart.town.entity.TownHistory;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;

import java.util.Collection;
import java.util.List;
import java.util.UUID;

public interface TownHistoryRepository extends JpaRepository<TownHistory, UUID>, JpaSpecificationExecutor<TownHistory> {

    List<TownHistory> findByTownIdAndActionInOrderByCreatedAtAsc(UUID townId, Collection<String> actions);
}
