"""Which client a request comes from, for per-IP rate limits."""

import ipaddress

from django.http import HttpRequest


def client_ip(request: HttpRequest) -> str:
    """The first ``X-Forwarded-For`` hop, else the socket peer, else ``"unknown"``.

    The app sits behind Vercel's rewrite (which sets ``X-Forwarded-For`` to the visitor's
    address) and Railway's proxy (which appends), so the first hop is the visitor. Anything
    that is not an IP address is ignored rather than trusted as a key.
    """
    forwarded = request.headers.get("X-Forwarded-For", "")
    candidates = (forwarded.split(",")[0].strip(), request.META.get("REMOTE_ADDR", ""))
    for candidate in candidates:
        try:
            return str(ipaddress.ip_address(candidate))
        except ValueError:
            continue
    return "unknown"
