package com.hyperlocalmart.town.service;

import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;
import com.hyperlocalmart.town.dto.response.TownDriverHireGeoRowResponse;
import com.hyperlocalmart.town.dto.response.TownGeoPointResponse;
import com.hyperlocalmart.town.entity.Town;
import com.hyperlocalmart.town.entity.TownStatus;
import com.hyperlocalmart.town.repository.TownRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class TownDriverHireGeoService {

    private final TownRepository townRepository;
    private final TownConfigService townConfigService;

    @Transactional(readOnly = true)
    public List<TownDriverHireGeoRowResponse> driverHireGeoIndex() {
        List<TownDriverHireGeoRowResponse> out = new ArrayList<>();
        for (Town town : townRepository.findByStatusOrderByDisplayNameAsc(TownStatus.ENABLED)) {
            if (town.getLatitude() == null || town.getLongitude() == null) {
                continue;
            }
            boolean hire = townConfigService.getOperationalConfig(town.getId()).isDriverHireEnabled();
            out.add(TownDriverHireGeoRowResponse.builder()
                    .townId(town.getId())
                    .displayName(town.getDisplayName())
                    .latitude(town.getLatitude())
                    .longitude(town.getLongitude())
                    .driverHireEnabled(hire)
                    .build());
        }
        return out;
    }

    @Transactional(readOnly = true)
    public TownGeoPointResponse geoPoint(UUID townId) {
        Town town = townRepository.findById(townId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Town not found"));
        return TownGeoPointResponse.builder()
                .displayName(town.getDisplayName())
                .latitude(town.getLatitude())
                .longitude(town.getLongitude())
                .build();
    }
}