package com.phongtro.backend.repository;

import com.phongtro.backend.entity.AuthOtpCode;
import com.phongtro.backend.entity.OtpPurpose;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Optional;
import java.util.UUID;

@Repository
public interface AuthOtpCodeRepository extends JpaRepository<AuthOtpCode, UUID> {

    Optional<AuthOtpCode> findFirstByEmailAndPurposeAndUsedFalseOrderByCreatedAtDesc(String email, OtpPurpose purpose);

    Optional<AuthOtpCode> findFirstByEmailAndPurposeOrderByCreatedAtDesc(String email, OtpPurpose purpose);

    @Modifying
    @Query("UPDATE AuthOtpCode o SET o.used = true WHERE o.email = :email AND o.purpose = :purpose AND o.used = false")
    int invalidateActiveOtps(@Param("email") String email, @Param("purpose") OtpPurpose purpose);
}

