package com.phongtro.backend.service;
import java.security.*;
import java.security.cert.X509Certificate;
import java.math.BigInteger;
import java.time.Instant;
import java.util.Date;
import java.util.Base64;
import org.bouncycastle.asn1.x500.X500Name;
import org.bouncycastle.asn1.x509.*;
import org.bouncycastle.cert.jcajce.*;
import org.bouncycastle.operator.jcajce.JcaContentSignerBuilder;

final class SigningTestCertificates {
    record Identity(KeyPair key, X509Certificate certificate) {}
    static KeyPair key() throws Exception { var generator=KeyPairGenerator.getInstance("RSA"); generator.initialize(2048); return generator.generateKeyPair(); }
    static Identity root() throws Exception {
        var key=key(); var name=new X500Name("CN=SmartRental Test CA");
        var builder=new JcaX509v3CertificateBuilder(name,BigInteger.ONE,Date.from(Instant.now().minusSeconds(3600)),Date.from(Instant.now().plusSeconds(86400)),name,key.getPublic());
        builder.addExtension(Extension.basicConstraints,true,new BasicConstraints(true));
        builder.addExtension(Extension.keyUsage,true,new KeyUsage(KeyUsage.keyCertSign|KeyUsage.cRLSign));
        return new Identity(key,new JcaX509CertificateConverter().getCertificate(builder.build(new JcaContentSignerBuilder("SHA256withRSA").build(key.getPrivate()))));
    }
    static Identity leaf(Identity root,String uid,int serial) throws Exception {
        return leafWithSubject(root,"CN=Test Signer,UID=CCCD:"+uid,serial);
    }
    static Identity leafWithSubject(Identity root,String subject,int serial) throws Exception {
        var key=key();
        var builder=new JcaX509v3CertificateBuilder(X500Name.getInstance(root.certificate().getSubjectX500Principal().getEncoded()),BigInteger.valueOf(serial),
                Date.from(Instant.now().minusSeconds(60)),Date.from(Instant.now().plusSeconds(7200)),new X500Name(subject),key.getPublic());
        builder.addExtension(Extension.basicConstraints,true,new BasicConstraints(false));
        builder.addExtension(Extension.keyUsage,true,new KeyUsage(KeyUsage.digitalSignature|KeyUsage.nonRepudiation));
        return new Identity(key,new JcaX509CertificateConverter().getCertificate(builder.build(new JcaContentSignerBuilder("SHA256withRSA").build(root.key().getPrivate()))));
    }
    static String pem(X509Certificate certificate) throws Exception { return SigningCertificateValidator.pem(Base64.getEncoder().encodeToString(certificate.getEncoded())); }
    static String sign(Identity identity,byte[] attributes) throws Exception {
        var signer=Signature.getInstance("SHA256withRSA"); signer.initSign(identity.key().getPrivate()); signer.update(attributes); return Base64.getEncoder().encodeToString(signer.sign());
    }
}
