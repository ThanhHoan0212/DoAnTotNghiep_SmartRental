package com.phongtro.backend.mapper;

import com.phongtro.backend.dto.response.ContractResponse;
import com.phongtro.backend.entity.Contract;
import com.phongtro.backend.entity.RoomImage;
import org.springframework.stereotype.Component;

@Component
public class ContractMapper {

    public ContractResponse toContractResponse(Contract contract) {
        if (contract == null) return null;

        String primaryImageUrl = null;
        if (contract.getRoom() != null && contract.getRoom().getImages() != null && !contract.getRoom().getImages().isEmpty()) {
            primaryImageUrl = contract.getRoom().getImages().stream()
                    .filter(RoomImage::isPrimary)
                    .map(RoomImage::getImageUrl)
                    .findFirst()
                    .orElse(contract.getRoom().getImages().get(0).getImageUrl());
        }

        return ContractResponse.builder()
                .id(contract.getId())
                .closureRequests(new java.util.ArrayList<>(contract.getClosureRequests()))
                .agreedEndDate(contract.getAgreedEndDate())
                .terminatedAt(contract.getTerminatedAt())
                .requestCode(contract.getRequestCode())
                .depositDeadline(contract.getDepositDeadline())
                .depositPaidAt(contract.getDepositPaidAt())
                .paymentReference(contract.getPaymentReference())
                .formalizedAt(contract.getFormalizedAt())
                .tenantSignedAt(contract.getTenantSignedAt())
                .landlordSignedAt(contract.getLandlordSignedAt())
                .activatedAt(contract.getActivatedAt())
                .signatureDeadline(contract.getSignatureDeadline())
                .paymentDueDay(contract.getPaymentDueDay())
                .documentHash(contract.getDocumentHash())
                .tenantSignatureSandbox(contract.getTenantSignatureSandbox())
                .landlordSignatureSandbox(contract.getLandlordSignatureSandbox())
                .documentContent(contract.getDocumentContent())
                .tenantSignature(contract.getTenantSignature())
                .landlordSignature(contract.getLandlordSignature())
                .tenantSignTxnId(contract.getTenantSignTxnId())
                .landlordSignTxnId(contract.getLandlordSignTxnId())
                .tenantCertSerial(contract.getTenantCertSerial())
                .landlordCertSerial(contract.getLandlordCertSerial())
                .contractCode(contract.getContractCode())
                // Room info
                .roomId(contract.getRoom() != null ? contract.getRoom().getId() : null)
                .roomTitle(contract.getRoom() != null ? contract.getRoom().getTitle() : null)
                .roomAddress(contract.getRoom() != null ? contract.getRoom().getAddress() : null)
                .roomDistrict(contract.getRoom() != null ? contract.getRoom().getDistrict() : null)
                .roomWard(contract.getRoom() != null ? contract.getRoom().getWard() : null)
                .roomCity(contract.getRoom() != null ? contract.getRoom().getCity() : null)
                .roomArea(contract.getRoom() != null ? contract.getRoom().getArea() : null)
                .roomAmenities(contract.getRoom() != null && contract.getRoom().getAmenities() != null
                        ? contract.getRoom().getAmenities().stream()
                            .map(com.phongtro.backend.entity.Amenity::getName)
                            .collect(java.util.stream.Collectors.toList())
                        : null)
                .primaryImageUrl(primaryImageUrl)
                // Tenant info
                .tenantId(contract.getTenant() != null ? contract.getTenant().getId() : null)
                .tenantName(contract.getTenant() != null ? contract.getTenant().getFullName() : null)
                .tenantEmail(contract.getTenant() != null ? contract.getTenant().getEmail() : null)
                .tenantPhone(contract.getTenant() != null ? contract.getTenant().getPhone() : null)
                .tenantIdCardNumber(contract.getTenant() != null ? contract.getTenant().getIdCardNumber() : null)
                .tenantIdCardAddress(contract.getTenant() != null ? contract.getTenant().getIdCardAddress() : null)
                .tenantIdCardIssueDate(contract.getTenant() != null ? contract.getTenant().getIdCardIssueDate() : null)
                // Landlord info
                .landlordId(contract.getLandlord() != null ? contract.getLandlord().getId() : null)
                .landlordName(contract.getLandlord() != null ? contract.getLandlord().getFullName() : null)
                .landlordEmail(contract.getLandlord() != null ? contract.getLandlord().getEmail() : null)
                .landlordPhone(contract.getLandlord() != null ? contract.getLandlord().getPhone() : null)
                .landlordIdCardNumber(contract.getLandlord() != null ? contract.getLandlord().getIdCardNumber() : null)
                .landlordIdCardAddress(contract.getLandlord() != null ? contract.getLandlord().getIdCardAddress() : null)
                .landlordIdCardIssueDate(contract.getLandlord() != null ? contract.getLandlord().getIdCardIssueDate() : null)
                // Contract details
                .startDate(contract.getStartDate())
                .endDate(contract.getEndDate())
                .monthlyRent(contract.getMonthlyRent())
                .depositAmount(contract.getDepositAmount())
                .status(contract.getStatus())
                .terms(contract.getTerms())
                .cancellationReason(contract.getCancellationReason())
                .createdAt(contract.getCreatedAt())
                .updatedAt(contract.getUpdatedAt())
                .build();
    }
}
