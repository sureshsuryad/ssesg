import os

os.environ["DATABASE_URL"] = "sqlite:///./test_esg.db"
os.environ["ANTHROPIC_API_KEY"] = ""  # tests always run the deterministic offline AI
os.environ["API_KEY"] = ""
os.environ["READ_ONLY"] = ""  # a developer's .env must not change test behaviour
os.environ["SEED_DEMO"] = ""

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app import config  # noqa: E402
from app.database import Base, engine  # noqa: E402
from app.main import app  # noqa: E402


@pytest.fixture()
def client():
    config.ANTHROPIC_API_KEY = ""
    config.API_KEY = ""
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    with TestClient(app) as c:
        yield c
    Base.metadata.drop_all(engine)


@pytest.fixture()
def demo(client):
    from scripts.seed_demo import seed
    return seed()
