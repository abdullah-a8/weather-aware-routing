"""The client address used as the rate-limit key."""

from django.test import RequestFactory

from plans.api.client_ip import client_ip


def test_the_first_forwarded_hop_is_the_client() -> None:
    request = RequestFactory().get(
        "/", headers={"X-Forwarded-For": "203.0.113.7, 76.76.21.21"}, REMOTE_ADDR="10.0.0.2"
    )

    assert client_ip(request) == "203.0.113.7"


def test_vercels_own_header_wins_over_one_the_next_proxy_replaced() -> None:
    """Railway replaces ``X-Forwarded-For`` with the address of Vercel's proxy."""
    request = RequestFactory().get(
        "/",
        headers={"X-Vercel-Forwarded-For": "203.0.113.7", "X-Forwarded-For": "76.76.21.21"},
        REMOTE_ADDR="10.0.0.2",
    )

    assert client_ip(request) == "203.0.113.7"


def test_without_a_forwarded_header_the_peer_address_is_used() -> None:
    assert client_ip(RequestFactory().get("/", REMOTE_ADDR="10.0.0.2")) == "10.0.0.2"


def test_a_forwarded_value_that_is_not_an_address_is_ignored() -> None:
    request = RequestFactory().get(
        "/", headers={"X-Forwarded-For": "<script>, 1.2.3.4"}, REMOTE_ADDR="10.0.0.2"
    )

    assert client_ip(request) == "10.0.0.2"


def test_an_ipv6_client_is_its_whole_64_bit_network() -> None:
    """One connection is handed a /64, so each address in it is the same visitor."""
    factory = RequestFactory()
    addresses = ("2001:DB8:0:7::1", "2001:db8:0:7:ffff::2")
    keys = {client_ip(factory.get("/", headers={"X-Forwarded-For": a})) for a in addresses}

    assert keys == {"2001:db8:0:7::/64"}


def test_an_ipv4_address_written_as_ipv6_is_the_ipv4_client() -> None:
    request = RequestFactory().get("/", headers={"X-Forwarded-For": "::ffff:203.0.113.7"})

    assert client_ip(request) == "203.0.113.7"


def test_no_usable_address_at_all_is_unknown() -> None:
    assert client_ip(RequestFactory().get("/", REMOTE_ADDR="")) == "unknown"
