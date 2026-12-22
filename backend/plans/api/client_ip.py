"""Which client a request comes from, for per-IP rate limits."""

import ipaddress

from django.http import HttpRequest


def client_ip(request: HttpRequest) -> str:
    """The first ``X-Forwarded-For`` hop, else the socket peer, else ``"unknown"``.

    The app sits behind Vercel's rewrite (which sets ``X-Forwarded-For`` to the visitor's
    address) and Railway's proxy (which appends), so the first hop is the visitor. Anything
    that is not an IP address is ignored rather than trusted as a key. An IPv6 client is its
    /64 network: one connection holds all of it, so it could otherwise use a new address for
    every request.
    """
    forwarded = request.headers.get("X-Forwarded-For", "")
    candidates = (forwarded.split(",")[0].strip(), request.META.get("REMOTE_ADDR", ""))
    for candidate in candidates:
        try:
            address = ipaddress.ip_address(candidate)
        except ValueError:
            continue
        if isinstance(address, ipaddress.IPv4Address):
            return str(address)
        if address.ipv4_mapped is not None:
            return str(address.ipv4_mapped)
        return str(ipaddress.ip_network((address, 64), strict=False))
    return "unknown"
