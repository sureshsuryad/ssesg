"""Public demo settings: read-only mode and seeding the demo company at startup."""
from app import config
from app.main import seed_if_empty

FY = "FY2025-26"


def test_read_only_blocks_changes_but_allows_reading(client, demo, monkeypatch):
    monkeypatch.setattr(config, "READ_ONLY", True)
    assert client.get("/health").json()["read_only"] is True

    # Reading and calculating still work
    assert client.get(f"/companies/{demo}/dashboard", params={"fy": FY}).status_code == 200
    assert client.post(f"/companies/{demo}/scenarios", json={"fy": FY}).status_code == 200
    assert client.post(f"/companies/{demo}/ai/copilot",
                       json={"fy": FY, "question": "What are our emissions?"}).status_code == 200

    # Anything that saves data is refused
    blocked = [
        client.post("/companies", json={"name": "Hacker Co"}),
        client.put(f"/companies/{demo}/values", json={"fy": FY, "values": [
            {"metric_code": "E_DIESEL_L", "value": 1}]}),
        client.post(f"/companies/{demo}/values/approve", json={"value_ids": [1]}),
        client.post(f"/companies/{demo}/documents", json={"filename": "x.txt", "text": "hello world"}),
        client.post("/supplier-portal/demo-shakti", json={"scope1_tco2e": 1}),
    ]
    assert [r.status_code for r in blocked] == [403] * len(blocked)
    assert "read-only demo" in blocked[0].json()["detail"]
    assert len(client.get("/companies").json()) == 1


def test_writes_allowed_when_not_read_only(client):
    assert client.get("/health").json()["read_only"] is False
    assert client.post("/companies", json={"name": "Normal Co"}).status_code == 201


def test_seed_if_empty_runs_once(client, monkeypatch):
    monkeypatch.setattr(config, "SEED_DEMO", False)
    assert seed_if_empty() is False
    assert client.get("/companies").json() == []

    monkeypatch.setattr(config, "SEED_DEMO", True)
    assert seed_if_empty() is True
    assert seed_if_empty() is False  # already has a company: no duplicate
    assert len(client.get("/companies").json()) == 1


def test_read_only_demo_needs_no_key_and_still_blocks_changes(client, demo, monkeypatch):
    monkeypatch.setattr(config, "API_KEY", "secret")
    monkeypatch.setattr(config, "READ_ONLY", True)
    assert client.get("/companies").status_code == 200
    assert client.post("/companies", json={"name": "Hacker Co"}).status_code == 403

    monkeypatch.setattr(config, "READ_ONLY", False)
    assert client.get("/companies").status_code == 401


def test_render_defaults_to_read_only_demo(monkeypatch):
    """On Render the demo stays safe even if READ_ONLY / SEED_DEMO are deleted."""
    import importlib

    from app import config as cfg

    for name in ("READ_ONLY", "SEED_DEMO"):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setenv("RENDER", "true")
    importlib.reload(cfg)
    assert cfg.READ_ONLY is True and cfg.SEED_DEMO is True

    monkeypatch.setenv("READ_ONLY", "false")  # an explicit setting still wins
    importlib.reload(cfg)
    assert cfg.READ_ONLY is False

    monkeypatch.delenv("RENDER")
    monkeypatch.setenv("READ_ONLY", "")
    monkeypatch.setenv("SEED_DEMO", "")
    importlib.reload(cfg)
    assert cfg.READ_ONLY is False and cfg.SEED_DEMO is False
