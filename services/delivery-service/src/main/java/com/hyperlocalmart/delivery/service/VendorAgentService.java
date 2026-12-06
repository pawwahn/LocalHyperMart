package com.hyperlocalmart.delivery.service;

import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;
import com.hyperlocalmart.delivery.client.OrderClient;
import com.hyperlocalmart.delivery.client.SyncFieldAgentRequest;
import com.hyperlocalmart.delivery.client.UserClient;
import com.hyperlocalmart.delivery.client.VendorClient;
import com.hyperlocalmart.delivery.dto.request.CreateVendorAgentRequest;
import com.hyperlocalmart.delivery.dto.request.UpdateAgentStatusRequest;
import com.hyperlocalmart.delivery.dto.request.UpdateVendorAgentRequest;
import com.hyperlocalmart.delivery.dto.response.AgentResponse;
import com.hyperlocalmart.delivery.entity.*;
import com.hyperlocalmart.delivery.repository.AgentVendorLinkRepository;
import com.hyperlocalmart.delivery.repository.DeliveryAgentRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
public class VendorAgentService {

    private static final String VENDOR_AGENT_STATUS = "DELIVERY_BY_VENDOR_AGENT";

    private final DeliveryAgentRepository deliveryAgentRepository;
    private final AgentVendorLinkRepository agentVendorLinkRepository;
    private final UserClient userClient;
    private final OrderClient orderClient;
    private final AssignmentService assignmentService;
    private final VendorClient vendorClient;

    @Transactional(readOnly = true)
    public List<AgentResponse> listAgents(UUID vendorId) {
        return agentVendorLinkRepository.findByVendorIdAndActiveTrue(vendorId).stream()
                .map(link -> deliveryAgentRepository.findById(link.getAgentId()).orElse(null))
                .filter(a -> a != null && a.getAgentType() == AgentType.VENDOR && a.getStatus() != AgentStatus.DISABLED)
                .map(a -> toResponse(a, vendorId))
                .toList();
    }

    @Transactional
    public AgentResponse updateAgent(UUID vendorId, UUID agentId, UUID actorUserId, UpdateVendorAgentRequest request) {
        DeliveryAgent agent = requireVendorAgent(vendorId, agentId);
        agent.setName(request.getName().trim());
        agent.setGovtIdType(blankToNull(request.getGovtIdType()));
        agent.setGovtIdNumber(blankToNull(request.getGovtIdNumber()));
        agent.setReference1Name(blankToNull(request.getReference1Name()));
        agent.setReference1Phone(blankToNull(request.getReference1Phone()));
        agent.setReference2Name(blankToNull(request.getReference2Name()));
        agent.setReference2Phone(blankToNull(request.getReference2Phone()));
        applyLabRole(agent, request.getLabTitle(), request.getCollectionCapable());
        applyLoginPassword(agent, request.getPassword());
        agent.setUpdatedBy(actorUserId);
        deliveryAgentRepository.save(agent);
        syncDiagnosticsStaff(agent);
        return toResponse(agent, vendorId);
    }

    @Transactional
    public AgentResponse updateAgentStatus(UUID vendorId, UUID agentId, UUID actorUserId, UpdateAgentStatusRequest request) {
        DeliveryAgent agent = requireVendorAgent(vendorId, agentId);
        if (request.getStatus() != AgentStatus.ACTIVE && request.getStatus() != AgentStatus.INACTIVE) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "You can only activate or pause shop agents");
        }
        if (request.getStatus() == AgentStatus.DISABLED) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "Contact support to permanently remove an agent");
        }
        if (agent.getStatus() == AgentStatus.DISABLED) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "This agent was permanently disabled by support");
        }
        agent.setStatus(request.getStatus());
        agent.setUpdatedBy(actorUserId);
        deliveryAgentRepository.save(agent);
        syncLoginStatus(agent);
        syncDiagnosticsStaff(agent);
        return toResponse(agent, vendorId);
    }

    private DeliveryAgent requireVendorAgent(UUID vendorId, UUID agentId) {
        if (!agentVendorLinkRepository.existsByAgentIdAndVendorIdAndActiveTrue(agentId, vendorId)) {
            throw new BusinessException(ErrorCode.NOT_FOUND, "Agent not found");
        }
        DeliveryAgent agent = deliveryAgentRepository.findById(agentId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Agent not found"));
        if (agent.getAgentType() != AgentType.VENDOR) {
            throw new BusinessException(ErrorCode.NOT_FOUND, "Agent not found");
        }
        return agent;
    }

    private void applyLoginPassword(DeliveryAgent agent, String raw) {
        String password = raw == null ? "" : raw.trim();
        if (password.isEmpty()) {
            return;
        }
        if (password.length() < 8) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Password must be at least 8 characters");
        }
        if (agent.getUserId() == null) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "This agent has no login");
        }
        userClient.setUserPassword(agent.getUserId(), password);
    }

    private void syncLoginStatus(DeliveryAgent agent) {
        if (agent.getUserId() == null) {
            return;
        }
        try {
            if (agent.getStatus() == AgentStatus.DISABLED) {
                userClient.updateUserStatus(agent.getUserId(), "DISABLED");
            } else if (agent.getStatus() == AgentStatus.ACTIVE || agent.getStatus() == AgentStatus.INACTIVE) {
                userClient.updateUserStatus(agent.getUserId(), "ACTIVE");
            }
        } catch (Exception ex) {
            log.warn("Could not sync login status for agent {}: {}", agent.getId(), ex.getMessage());
        }
    }

    @Transactional
    public AgentResponse createAgent(UUID vendorId, UUID shopId, UUID townId, UUID actorUserId, CreateVendorAgentRequest request) {
        String phone = request.getPhone().trim();
        String name = request.getName().trim();
        var existing = deliveryAgentRepository.findByPhone(phone).orElse(null);
        if (existing != null) {
            if (existing.getAgentType() != AgentType.VENDOR) {
                throw new BusinessException(ErrorCode.CONFLICT, "Phone is registered as a hub delivery agent");
            }
            if (agentVendorLinkRepository.findByVendorIdAndActiveTrue(vendorId).stream()
                    .anyMatch(link -> link.getAgentId().equals(existing.getId()))) {
                throw new BusinessException(ErrorCode.CONFLICT, "This agent is already linked to your shop");
            }
            var townLink = agentVendorLinkRepository.findByAgentIdAndActiveTrue(existing.getId()).stream()
                    .findFirst()
                    .orElse(null);
            if (townLink != null && !townId.equals(townLink.getTownId())) {
                throw new BusinessException(ErrorCode.CONFLICT, "This agent works in another town");
            }
            if (agentVendorLinkRepository.existsByAgentIdAndShopIdAndActiveTrue(existing.getId(), shopId)) {
                throw new BusinessException(ErrorCode.CONFLICT, "This agent is already linked to your shop");
            }
            AgentVendorLink link = AgentVendorLink.builder()
                    .agentId(existing.getId())
                    .vendorId(vendorId)
                    .shopId(shopId)
                    .townId(townId)
                    .active(true)
                    .build();
            link.setCreatedBy(actorUserId);
            link.setUpdatedBy(actorUserId);
            agentVendorLinkRepository.save(link);
            if (name != null && !name.isBlank() && !name.equals(existing.getName())) {
                existing.setName(name);
                existing.setUpdatedBy(actorUserId);
                deliveryAgentRepository.save(existing);
            }
            return toResponse(existing, vendorId);
        }

        UUID agentUserId = userClient.createDeliveryAgentUser(phone, request.getPassword(), name);
        try {
            DeliveryAgent agent = DeliveryAgent.builder()
                    .userId(agentUserId)
                    .name(name)
                    .phone(phone)
                    .agentType(AgentType.VENDOR)
                    .vendorId(vendorId)
                    .shopId(shopId)
                    .status(AgentStatus.ACTIVE)
                    .govtIdType(blankToNull(request.getGovtIdType()))
                    .govtIdNumber(blankToNull(request.getGovtIdNumber()))
                    .reference1Name(blankToNull(request.getReference1Name()))
                    .reference1Phone(blankToNull(request.getReference1Phone()))
                    .reference2Name(blankToNull(request.getReference2Name()))
                    .reference2Phone(blankToNull(request.getReference2Phone()))
                    .build();
            applyLabRole(agent, request.getLabTitle(), request.getCollectionCapable());
            agent.setCreatedBy(actorUserId);
            agent.setUpdatedBy(actorUserId);
            deliveryAgentRepository.save(agent);

            AgentVendorLink link = AgentVendorLink.builder()
                    .agentId(agent.getId())
                    .vendorId(vendorId)
                    .shopId(shopId)
                    .townId(townId)
                    .active(true)
                    .build();
            link.setCreatedBy(actorUserId);
            link.setUpdatedBy(actorUserId);
            agentVendorLinkRepository.save(link);

            syncDiagnosticsStaff(agent);
            return toResponse(agent, vendorId);
        } catch (RuntimeException ex) {
            throw ex;
        }
    }

    @Transactional
    public void assignVendorDirect(UUID vendorId, UUID vendorSubOrderId, UUID agentId, UUID assignedBy) {
        OrderClient.SubOrderSnapshot subOrder = orderClient.getSubOrder(vendorSubOrderId);
        if (!vendorId.equals(subOrder.vendorId())) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "Sub-order does not belong to vendor");
        }
        if (!VENDOR_AGENT_STATUS.equals(subOrder.status())) {
            throw new BusinessException(ErrorCode.CONFLICT, "Sub-order is not in vendor-agent delivery mode");
        }
        assignmentService.assignVendorDirect(subOrder, vendorId, agentId, assignedBy);
    }

    private AgentResponse toResponse(DeliveryAgent agent) {
        return toResponse(agent, agent.getVendorId());
    }

    private AgentResponse toResponse(DeliveryAgent agent, UUID vendorId) {
        AgentVendorLink link = vendorId == null
                ? agentVendorLinkRepository.findFirstByAgentIdAndActiveTrue(agent.getId()).orElse(null)
                : agentVendorLinkRepository.findFirstByAgentIdAndVendorIdAndActiveTrue(agent.getId(), vendorId).orElse(null);
        UUID shopId = link == null ? agent.getShopId() : link.getShopId();
        return AgentResponse.builder()
                .agentId(agent.getId())
                .userId(agent.getUserId())
                .hubId(null)
                .hubName(null)
                .townId(link == null ? null : link.getTownId())
                .name(agent.getName())
                .phone(agent.getPhone())
                .status(agent.getStatus())
                .agentType(agent.getAgentType())
                .vendorId(link == null ? agent.getVendorId() : link.getVendorId())
                .shopId(shopId)
                .shopName(lookupShopName(shopId))
                .govtIdType(agent.getGovtIdType())
                .govtIdNumber(agent.getGovtIdNumber())
                .reference1Name(agent.getReference1Name())
                .reference1Phone(agent.getReference1Phone())
                .reference2Name(agent.getReference2Name())
                .reference2Phone(agent.getReference2Phone())
                .labTitle(agent.getLabTitle())
                .collectionCapable(agent.isCollectionCapable())
                .loginWithoutPhoneVerification(agent.isLoginWithoutPhoneVerification())
                .build();
    }

    private String lookupShopName(UUID shopId) {
        if (shopId == null) {
            return null;
        }
        try {
            return vendorClient.getShop(shopId).shopName();
        } catch (Exception ex) {
            log.debug("Shop name lookup failed for {}: {}", shopId, ex.getMessage());
            return null;
        }
    }

    private void applyLabRole(DeliveryAgent agent, String labTitle, Boolean collectionCapable) {
        if (labTitle == null) {
            return;
        }
        String normalized = labTitle.trim().toUpperCase();
        if (normalized.isEmpty() || "DELIVERY_ONLY".equals(normalized)) {
            normalized = "COLLECTION_AGENT";
        }
        agent.setLabTitle(normalized);
        if (collectionCapable != null) {
            agent.setCollectionCapable(collectionCapable);
        } else if (agent.getLabTitle() != null) {
            agent.setCollectionCapable(
                    "COLLECTION_AGENT".equalsIgnoreCase(agent.getLabTitle())
                            || "MANAGER".equalsIgnoreCase(agent.getLabTitle()));
        }
    }

    private void syncDiagnosticsStaff(DeliveryAgent agent) {
        if (agent.getVendorId() == null || agent.getUserId() == null) {
            return;
        }
        try {
            vendorClient.syncDiagnosticsFieldAgent(SyncFieldAgentRequest.builder()
                    .vendorId(agent.getVendorId())
                    .userId(agent.getUserId())
                    .displayName(agent.getName())
                    .phone(agent.getPhone())
                    .labTitle(agent.getLabTitle())
                    .collectionCapable(agent.isCollectionCapable())
                    .deliveryActive(agent.getStatus() == AgentStatus.ACTIVE)
                    .build());
        } catch (Exception ex) {
            log.warn("Could not sync diagnostics staff for agent {}: {}", agent.getId(), ex.getMessage());
        }
    }

    private static String blankToNull(String value) {
        if (value == null) {
            return null;
        }
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }
}
