"""The interactive API docs at ``/api/docs`` load without a static-file server.

Uvicorn serves no static files and the frontend proxies only ``/api``, so every script
and stylesheet the page needs must be an absolute URL.
"""

import re

from django.test import Client


def _asset_urls(html: str) -> list[str]:
    return re.findall(r'<(?:script|link)[^>]+(?:src|href)="([^"]+)"', html)


def test_the_docs_page_loads_swagger_ui_from_a_cdn(client: Client) -> None:
    response = client.get("/api/docs")

    assert response.status_code == 200
    html = response.content.decode()
    urls = _asset_urls(html)
    assert any(url.endswith("swagger-ui-bundle.js") for url in urls)
    assert any(url.endswith("swagger-ui.css") for url in urls)
    assert all(url.startswith("https://") for url in urls), urls


def test_the_docs_page_reads_the_schema_under_the_api_prefix(client: Client) -> None:
    html = client.get("/api/docs").content.decode()

    assert '"url": "/api/openapi.json"' in html
    assert client.get("/api/openapi.json").status_code == 200
