// Any copyright is dedicated to the Public Domain.
// http://creativecommons.org/publicdomain/zero/1.0/
"use strict";

// Get a profile directory and ensure PSM initializes NSS,
// to ensure the error string tables are installed.
do_get_profile();
Cc["@mozilla.org/psm;1"].getService(Ci.nsISupports);

function run_test() {
  let nssErrorsService = Cc["@mozilla.org/nss_errors_service;1"].getService(
    Ci.nsINSSErrorsService
  );

  let xpcom = nssErrorsService.getXPCOMFromNSSError(SEC_ERROR_UNTRUSTED_CERT);
  let name = nssErrorsService.getErrorName(xpcom);

  equal(
    name,
    "SEC_ERROR_UNTRUSTED_CERT",
    "GetErrorName should work for SEC errors"
  );

  xpcom = nssErrorsService.getXPCOMFromNSSError(SSL_ERROR_BAD_CERT_DOMAIN);
  name = nssErrorsService.getErrorName(xpcom);

  equal(
    name,
    "SSL_ERROR_BAD_CERT_DOMAIN",
    "GetErrorName should work for SSL errors"
  );

  xpcom = nssErrorsService.getXPCOMFromNSSError(
    MOZILLA_PKIX_ERROR_INSUFFICIENT_CERTIFICATE_TRANSPARENCY
  );
  name = nssErrorsService.getErrorName(xpcom);

  equal(
    name,
    "MOZILLA_PKIX_ERROR_INSUFFICIENT_CERTIFICATE_TRANSPARENCY",
    "GetErrorName should work for PKIX errors"
  );

  xpcom = nssErrorsService.getXPCOMFromNSSError(SEC_ERROR_UNTRUSTED_CERT);
  equal(
    nssErrorsService.getErrorMessage(xpcom),
    "Peer’s certificate has been marked as not trusted by the user.",
    "GetErrorMessage should work for SEC errors"
  );

  xpcom = nssErrorsService.getXPCOMFromNSSError(
    MOZILLA_PKIX_ERROR_INSUFFICIENT_CERTIFICATE_TRANSPARENCY
  );
  equal(
    nssErrorsService.getErrorMessage(xpcom),
    "The server presented insufficient certificate transparency information. Its certificate may not have been publicly disclosed, and it may have been misissued.",
    "GetErrorMessage should work for PKIX errors"
  );

  xpcom = nssErrorsService.getXPCOMFromNSSError(
    MOZILLA_PKIX_ERROR_MITM_DETECTED
  );
  equal(
    nssErrorsService.getErrorMessage(xpcom),
    "Your connection is being intercepted by a TLS proxy. Uninstall it if possible or configure your device to trust its root certificate.",
    "GetErrorMessage should use the override message for MITM errors"
  );

  // SSL_ERROR_ECH_RETRY_WITH_ECH has no message in nsserrors.ftl.
  xpcom = nssErrorsService.getXPCOMFromNSSError(SSL_ERROR_BASE + 188);
  equal(nssErrorsService.getErrorName(xpcom), "SSL_ERROR_ECH_RETRY_WITH_ECH");
  Assert.throws(
    () => nssErrorsService.getErrorMessage(xpcom),
    /NS_ERROR_FAILURE/,
    "GetErrorMessage for an error without a message should throw"
  );

  Assert.throws(
    () => nssErrorsService.getErrorMessage(Cr.NS_ERROR_NET_TIMEOUT),
    /NS_ERROR_FAILURE/,
    "GetErrorMessage for a non-security error code should throw"
  );

  xpcom = nssErrorsService.getXPCOMFromNSSError(SEC_ERROR_EXPIRED_CERTIFICATE);
  Assert.ok(
    nssErrorsService.isErrorOverridable(xpcom),
    "SEC_ERROR_EXPIRED_CERTIFICATE should be overridable"
  );

  xpcom = nssErrorsService.getXPCOMFromNSSError(SSL_ERROR_BAD_CERT_DOMAIN);
  Assert.ok(
    nssErrorsService.isErrorOverridable(xpcom),
    "SSL_ERROR_BAD_CERT_DOMAIN should be overridable"
  );

  xpcom = nssErrorsService.getXPCOMFromNSSError(
    MOZILLA_PKIX_ERROR_SELF_SIGNED_CERT
  );
  Assert.ok(
    nssErrorsService.isErrorOverridable(xpcom),
    "MOZILLA_PKIX_ERROR_SELF_SIGNED_CERT should be overridable"
  );

  xpcom = nssErrorsService.getXPCOMFromNSSError(SEC_ERROR_BAD_SIGNATURE);
  Assert.ok(
    !nssErrorsService.isErrorOverridable(xpcom),
    "SEC_ERROR_BAD_SIGNATURE should NOT be overridable"
  );

  Assert.throws(
    () => nssErrorsService.isErrorOverridable(Cr.NS_ERROR_NET_TIMEOUT),
    /NS_ERROR_FAILURE/,
    "testing a non-security error code should throw"
  );
}
