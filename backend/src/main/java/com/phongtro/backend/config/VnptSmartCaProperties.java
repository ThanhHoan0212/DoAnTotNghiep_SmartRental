package com.phongtro.backend.config;

import lombok.Data;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.context.annotation.Configuration;

@Data
@Configuration
@ConfigurationProperties(prefix = "app.vnpt-smartca")
public class VnptSmartCaProperties {

    private String baseUrl = "https://rmgateway.vnptit.vn/sca/sp769";
    private String authUrl = "https://rmgateway-mobile.vnptit.vn/auth/token";
    private String partnerInitUrl = "https://rmgateway.vnptit.vn/vi/thirdpartyapi/sdk/partner_init";
    @lombok.ToString.Exclude private String clientId = "";
    @lombok.ToString.Exclude private String clientSecret = "";
    @lombok.ToString.Exclude private String spId = "";
    @lombok.ToString.Exclude private String spPassword = "";
    private boolean sandboxMode = true;
    private String trustedCertificatesPem = "";
    private String trustedCaSha256 = "";
    private boolean trustedCaUatOnly = false;
    private boolean hostedUatEnabled = false;
    private boolean revocationEnabled = true;
    private int transactionMinutes = 10;
    public boolean isLocalEnvironment() {
        return environment == null || environment.acceptsProfiles(org.springframework.core.env.Profiles.of("dev", "test", "local"));
    }
    public boolean mustCheckRevocation() { return revocationEnabled || !isLocalEnvironment(); }
    public boolean hasSpCredentials() { return spId != null && !spId.isBlank() && spPassword != null && !spPassword.isBlank(); }
    public boolean isHostedUat() {
        return hostedUatEnabled && !isLocalEnvironment();
    }
    public boolean canUseUatAuthority() {
        return (isLocalEnvironment() || isHostedUat()) && isUatGateway()
                && trustedCaSha256 != null && !trustedCaSha256.isBlank();
    }
    public boolean hasValidHostedUatConfiguration() {
        return !isHostedUat() || trustedCaUatOnly && canUseUatAuthority();
    }
    public boolean isUatGateway() {
        return baseUrl != null
                && "https://rmgateway.vnptit.vn/sca/sp769".equalsIgnoreCase(baseUrl.replaceAll("/+$", ""));
    }

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private org.springframework.core.env.Environment environment;

    public boolean isSandboxMode() {
        return sandboxMode && (environment == null || environment.acceptsProfiles(
                org.springframework.core.env.Profiles.of("dev", "test", "local")));
    }

    public boolean hasCredentials() {
        return clientId != null && !clientId.trim().isEmpty() &&
               clientSecret != null && !clientSecret.trim().isEmpty();
    }
}
