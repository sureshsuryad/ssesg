"""Test setup. The numbers below are TEST INPUTS typed in by the tests through the API,
exactly as a user would on the Settings and Data entry screens. The product ships with none of them."""
import os

os.environ["DATABASE_URL"] = os.getenv("TEST_DATABASE_URL", "sqlite:///./test_esg.db")
os.environ["ANTHROPIC_API_KEY"] = ""  # tests always run the deterministic offline AI
os.environ["API_KEY"] = ""
os.environ["READ_ONLY"] = ""  # a developer's .env must not change test behaviour
os.environ["ALLOW_SIGNUP"] = "true"
os.environ["ADMIN_EMAIL"] = "admin@test.in"
os.environ["ADMIN_PASSWORD"] = "admin-pass-123"

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app import config  # noqa: E402
from app.database import Base, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.services.auth import limiter  # noqa: E402

FY = "FY2025-26"
PREV_FY = "FY2024-25"

TEST_FACTORS = [
    {"metric_code": "E_DIESEL_L", "value": 2.68, "source": "test input", "year": 2025},
    {"metric_code": "E_PETROL_L", "value": 2.31, "source": "test input", "year": 2025},
    {"metric_code": "E_LPG_KG", "value": 2.98, "source": "test input", "year": 2025},
    {"metric_code": "E_NG_M3", "value": 2.02, "source": "test input", "year": 2025},
    {"metric_code": "E_COAL_T", "value": 1850, "source": "test input", "year": 2025},
    {"metric_code": "E_ELEC_GRID_KWH", "value": 0.727, "source": "test input", "year": 2025},
    {"metric_code": "E_ELEC_RE_KWH", "value": 0.0, "source": "test input", "year": 2025},
]

TEST_SECTOR = {
    "weights": {"E": 0.45, "S": 0.30, "G": 0.25},
    "benchmarks": {
        "ghg_intensity_t_per_cr": {"worst": 120, "best": 10, "weight": 0.35},
        "renewable_share_pct": {"worst": 0, "best": 80, "weight": 0.25},
        "water_recycling_pct": {"worst": 0, "best": 50, "weight": 0.2},
        "waste_recycling_pct": {"worst": 20, "best": 95, "weight": 0.2},
        "women_workforce_pct": {"worst": 5, "best": 45, "weight": 0.2},
        "women_mgmt_pct": {"worst": 0, "best": 35, "weight": 0.15},
        "ltifr": {"worst": 2.0, "best": 0.0, "weight": 0.2},
        "fatalities": {"worst": 2, "best": 0, "weight": 0.15},
        "training_hours": {"worst": 0, "best": 40, "weight": 0.15},
        "wage_parity": {"worst": 0.6, "best": 1.0, "weight": 0.15},
        "independent_director_pct": {"worst": 20, "best": 66, "weight": 0.25},
        "women_director_pct": {"worst": 0, "best": 40, "weight": 0.2},
        "esg_committee": {"worst": 0, "best": 1, "weight": 0.15},
        "ethics_policy": {"worst": 0, "best": 1, "weight": 0.15},
        "climate_target": {"worst": 0, "best": 1, "weight": 0.1},
        "data_breaches": {"worst": 3, "best": 0, "weight": 0.15},
    },
}

TEST_SCENARIOS = {
    "orderly": {"label": "Orderly transition", "source": "test input",
                "carbon_price_inr_per_t": {"2030": 11760, "2040": 21840, "2050": 33600},
                "grid_factor_change_pct": {"2030": -30, "2040": -65, "2050": -90},
                "physical_risk_pct_revenue": {"2030": 0.2, "2040": 0.3, "2050": 0.4},
                "hazard_uplift_pct": {"flood": 25, "heat": 15, "water_stress": 20, "cyclone": 25}},
    "hot_house": {"label": "Current policies", "source": "test input",
                  "carbon_price_inr_per_t": {"2030": 420, "2040": 672, "2050": 840},
                  "grid_factor_change_pct": {"2030": -5, "2040": -15, "2050": -25},
                  "physical_risk_pct_revenue": {"2030": 0.4, "2040": 1.0, "2050": 2.0}},
}

TEST_SCOPE3_FACTORS = [
    {"key": "road_freight_tkm", "label": "Road freight, diesel truck", "method": "activity", "unit": "tonne-km",
     "value": 0.1, "source": "test input", "year": 2025},
    {"key": "steel_spend", "label": "Steel products (spend)", "method": "spend", "unit": "INR",
     "value": 0.0005, "source": "test input", "year": 2025},
]

DATA_PREV = {
    "F_REVENUE_INR": 4_200_000_000, "F_EBITDA_INR": 520_000_000,
    "E_ELEC_GRID_KWH": 9_800_000, "E_ELEC_RE_KWH": 1_200_000, "E_DIESEL_L": 310_000, "E_LPG_KG": 42_000,
    "E_WATER_WITHDRAWAL_KL": 185_000, "E_WATER_RECYCLED_KL": 22_000, "E_WASTE_GEN_T": 1_450, "E_WASTE_RECYCLED_T": 980,
    "S_EMP_TOTAL": 1_240, "S_EMP_FEMALE": 168, "S_WOMEN_MGMT_PCT": 9, "S_LTIFR": 0.62, "S_FATALITIES": 0,
    "S_TRAINING_HRS_PER_EMP": 14, "S_WAGE_RATIO_FM": 0.86, "G_BOARD_SIZE": 8, "G_INDEP_DIRECTORS": 4,
    "G_WOMEN_DIRECTORS": 1, "G_ESG_COMMITTEE": 0, "G_ETHICS_POLICY": 1, "G_CLIMATE_TARGET": 0, "G_DATA_BREACHES": 0,
}
DATA_NOW = {
    "F_REVENUE_INR": 4_750_000_000, "F_EBITDA_INR": 610_000_000,
    "E_ELEC_GRID_KWH": 8_900_000, "E_ELEC_RE_KWH": 2_600_000, "E_DIESEL_L": 265_000, "E_LPG_KG": 40_000,
    "E_WATER_WITHDRAWAL_KL": 176_000, "E_WATER_RECYCLED_KL": 31_000, "E_WASTE_GEN_T": 1_380, "E_WASTE_RECYCLED_T": 1_050,
    "S_EMP_TOTAL": 1_310, "S_EMP_FEMALE": 196, "S_WOMEN_MGMT_PCT": 11, "S_LTIFR": 0.48, "S_FATALITIES": 0,
    "S_TRAINING_HRS_PER_EMP": 18, "S_WAGE_RATIO_FM": 0.88, "G_BOARD_SIZE": 9, "G_INDEP_DIRECTORS": 5,
    "G_WOMEN_DIRECTORS": 2, "G_ESG_COMMITTEE": 1, "G_ETHICS_POLICY": 1, "G_CLIMATE_TARGET": 1, "G_DATA_BREACHES": 0,
}

# A test electricity bill (input for the upload tests), turned into a real one-page text PDF below.
TEST_BILL_LINES = ["Maharashtra State Electricity Board", "Bill month: March 2026",
                   "Units consumed: 12,500 kWh", "Diesel issued to DG set: 1,800 litres"]


def make_text_pdf(lines: list[str]) -> bytes:
    """A minimal valid PDF with a text layer, so pypdf can read it (test helper)."""
    body = "BT /F1 12 Tf 50 750 Td 16 TL " + " ".join(f"({ln}) Tj T*" for ln in lines) + " ET"
    objs = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
            "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R "
            "/Resources << /Font << /F1 5 0 R >> >> >>",
            f"<< /Length {len(body)} >>\nstream\n{body}\nendstream",
            "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"]
    out, offsets = b"%PDF-1.4\n", []
    for i, o in enumerate(objs, start=1):
        offsets.append(len(out))
        out += f"{i} 0 obj\n{o}\nendobj\n".encode()
    xref = len(out)
    out += f"xref\n0 {len(objs) + 1}\n0000000000 65535 f \n".encode()
    out += "".join(f"{o:010d} 00000 n \n" for o in offsets).encode()
    out += f"trailer\n<< /Size {len(objs) + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF".encode()
    return out


PASSWORD = "test-pass-123"
ADMIN = "admin@test.in"
MAKER = "maker@test.in"
CHECKER = "checker@test.in"


def bearer(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def login(c: TestClient, email: str, password: str = PASSWORD) -> dict:
    r = c.post("/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200, r.text
    return bearer(r.json()["access_token"])


def signup(c: TestClient, email: str, name: str = "Test Person") -> dict:
    r = c.post("/auth/register", json={"name": name, "email": email, "password": PASSWORD})
    assert r.status_code == 201, r.text
    return bearer(r.json()["access_token"])


def add_member(c: TestClient, cid: int, email: str, role: str) -> dict:
    """The company admin (the client's default sign-in) adds a colleague; returns their sign-in headers."""
    r = c.post(f"/companies/{cid}/members", json={"email": email, "role": role, "name": "Colleague",
                                                   "password": PASSWORD})
    assert r.status_code == 201, r.text
    return login(c, email)


NO_LOGIN = {"Authorization": ""}


@pytest.fixture()
def client():
    """Signed in as the platform admin (from ADMIN_EMAIL / ADMIN_PASSWORD) unless a test sends other headers."""
    config.ANTHROPIC_API_KEY = ""
    config.API_KEY = ""
    config.ALLOW_SIGNUP = True
    config.ADMIN_EMAIL, config.ADMIN_PASSWORD = ADMIN, "admin-pass-123"
    limiter.reset()
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    with TestClient(app) as c:
        c.headers.update(login(c, ADMIN, "admin-pass-123"))
        yield c
    Base.metadata.drop_all(engine)


@pytest.fixture()
def configured(client):
    """Settings entered through the API by the platform admin, as on the Settings screen."""
    assert client.put("/settings/emission-factors", json=TEST_FACTORS).status_code == 200
    assert client.put("/settings/sectors/manufacturing", json=TEST_SECTOR).status_code == 200
    for key, sc in TEST_SCENARIOS.items():
        assert client.put(f"/settings/scenarios/{key}", json=sc).status_code == 200
    return client


@pytest.fixture()
def team():
    """Filled in by `company`: sign-in headers of the data-entry person and the approver."""
    return {}


@pytest.fixture()
def company(configured, team):
    """A company with two years of data entered through the API, as on the Data entry screen."""
    c = configured
    cid = c.post("/companies", json={"name": "Test Components Ltd", "sector": "manufacturing"}).json()["id"]
    c.post(f"/companies/{cid}/sites", json={"name": "Plant A", "hazards": ["heat", "water_stress"]})
    team["maker"] = add_member(c, cid, MAKER, "data_entry")
    team["checker"] = add_member(c, cid, CHECKER, "approver")
    for fy, data in ((PREV_FY, DATA_PREV), (FY, DATA_NOW)):
        r = c.put(f"/companies/{cid}/values", headers=team["maker"],
                  json={"fy": fy, "values": [{"metric_code": k, "value": v} for k, v in data.items()]})
        assert r.status_code == 200, r.text
    return cid
