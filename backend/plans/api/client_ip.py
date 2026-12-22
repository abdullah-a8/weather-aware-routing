"""Which client a request comes from, for per-IP rate limits."""

import ipaddress

from django.http import HttpRequest


def client_ip(request: HttpRequest) -> str:
    """The visitor's address as Vercel's proxy reports it, else the first ``X-Forwarded-For``
    hop, else the socket peer, else ``"unknown"``.

    Deployed, the app sits behind Vercel's rewrite and then Railway's proxy. Railway replaces
    ``X-Forwarded-For`` with the address of Vercel's proxy, which many visitors share, but
    passes on ``X-Vercel-Forwarded-For``, which Vercel sets itself. Anything that is not an
    IP address is ignored rather than trusted as a key. An IPv6 client is its /64 network:
    one connection holds all of it, so it could otherwise use a new address for every request.
    """
    candidates = (
        *(
            request.headers.get(name, "").split(",")[0].strip()
            for name in ("X-Vercel-Forwarded-For", "X-Forwarded-For")
        ),
        request.META.get("REMOTE_ADDR", ""),
    )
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
