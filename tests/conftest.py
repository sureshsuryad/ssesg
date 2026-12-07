import os

os.environ["DATABASE_URL"] = os.getenv("TEST_DATABASE_URL", "sqlite:///./test_esg.db")
os.environ["ANTHROPIC_API_KEY"] = ""  # tests always run the deterministic offline AI
os.environ["API_KEY"] = ""
os.environ["READ_ONLY"] = ""  # a developer's .env must not change test behaviour
os.environ["SEED_DEMO"] = ""
os.environ["ADMIN_EMAIL"] = ""
os.environ["ADMIN_PASSWORD"] = ""

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app import config  # noqa: E402
from app.database import Base, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.services.auth import limiter  # noqa: E402

PASSWORD = "correct-horse-1"


@pytest.fixture()
def client():
    config.ANTHROPIC_API_KEY = ""
    config.API_KEY = ""
    limiter.reset()
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    with TestClient(app) as c:
        yield c
    Base.metadata.drop_all(engine)


def bearer(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture()
def signup(client):
    """signup("maker@test") -> auth headers for a new account."""
    def make(email: str, name: str = "Test Person") -> dict:
        r = client.post("/auth/register", json={"name": name, "email": email, "password": PASSWORD})
        assert r.status_code == 201, r.text
        return bearer(r.json()["access_token"])
    return make


@pytest.fixture()
def login(client):
    def do(email: str, password: str = PASSWORD) -> dict:
        r = client.post("/auth/login", json={"email": email, "password": password})
        assert r.status_code == 200, r.text
        return bearer(r.json()["access_token"])
    return do


@pytest.fixture()
def demo(client):
    from scripts.seed_demo import seed
    return seed()


@pytest.fixture()
def demo_entry(demo, login):
    from scripts.seed_demo import DEMO_PASSWORD
    return login("entry@esgcompass.demo", DEMO_PASSWORD)


@pytest.fixture()
def demo_approver(demo, login):
    from scripts.seed_demo import DEMO_PASSWORD
    return login("approver@esgcompass.demo", DEMO_PASSWORD)
