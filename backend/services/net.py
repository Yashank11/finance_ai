"""Network trust.

Some networks re-sign TLS traffic (corporate proxies). Python's bundled CA list then rejects hosts the
operating system trusts, and Yahoo Finance quietly returns half a dataset. We trust what the OS trusts:
`requests` through truststore, and yfinance's curl_cffi session through a CA bundle made of certifi plus
the Windows certificate store. Set TELL_SYSTEM_TRUST=off to use certifi only.
"""
from __future__ import annotations

import os
import ssl
import sys
import tempfile
import threading

import certifi

_lock = threading.Lock()
_bundle: str | None = None


def _enabled() -> bool:
    return os.getenv("TELL_SYSTEM_TRUST", "auto").strip().lower() not in ("0", "off", "false", "no")


def install() -> str:
    """Call once at startup. Returns 'system' or 'certifi'."""
    if not _enabled():
        return "certifi"
    try:
        import truststore

        truststore.inject_into_ssl()
        return "system"
    except Exception:
        return "certifi"


def ca_bundle() -> str:
    """certifi + (on Windows) every root/intermediate the OS trusts, written once per process."""
    global _bundle
    if not _enabled():
        return certifi.where()
    with _lock:
        if _bundle and os.path.exists(_bundle):
            return _bundle
        pems = [open(certifi.where(), encoding="utf-8").read()]
        if sys.platform == "win32" and hasattr(ssl, "enum_certificates"):
            for store in ("ROOT", "CA"):
                try:
                    for der, enc, _trust in ssl.enum_certificates(store):
                        if enc == "x509_asn":
                            pems.append(ssl.DER_cert_to_PEM_cert(der))
                except OSError:
                    pass
        path = os.path.join(tempfile.gettempdir(), "tell-ca-bundle.pem")
        with open(path, "w", encoding="utf-8") as f:
            f.write("\n".join(pems))
        _bundle = path
        return path


# Yahoo hands out a "crumb" tied to one session's cookie, and yfinance keeps a single crumb for the whole
# process. Separate sessions per thread therefore get "Invalid Crumb" and half-empty answers, while one
# session shared across threads isn't safe either. So: one session, and Yahoo calls take turns.
YF_LOCK = threading.RLock()
_session = None
_session_lock = threading.Lock()


def yf_session():
    global _session
    bundle = ca_bundle()  # takes _lock itself, so resolve it before taking _session_lock
    with _session_lock:
        if _session is None:
            from curl_cffi import requests as creq

            _session = creq.Session(impersonate="chrome", verify=bundle)
        return _session
