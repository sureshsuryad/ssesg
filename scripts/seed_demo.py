"""Load a realistic demo company with two years of data.  Run:  python -m scripts.seed_demo"""
from app.database import Base, SessionLocal, engine
from app.models import Company, Membership, Site, Supplier, Target, User
from app.routers.data import upsert_values
from app.schemas import ValueIn
from app.services import audit
from app.services.auth import hash_password

# Shared sign-ins for the public demo company only. They are shown on the website's sign-in page.
DEMO_PASSWORD = "esg-demo-2026"
DEMO_USERS = {
    "entry@esgcompass.demo": ("Demo Data Entry", "data_entry"),
    "approver@esgcompass.demo": ("Demo Approver", "approver"),
}
# FY2025-26 values the demo data-entry person has not submitted yet, so there is something to submit.
FY25_LEFT_AS_DRAFT = {"S_TRAINING_HRS_PER_EMP", "S_WORKPLACE_COMPLAINTS", "S_CSR_SPEND_INR"}

FY24 = {
    "F_REVENUE_INR": 4_200_000_000, "F_EBITDA_INR": 520_000_000,
    "E_ELEC_GRID_KWH": 9_800_000, "E_ELEC_RE_KWH": 1_200_000, "E_DIESEL_L": 310_000, "E_LPG_KG": 42_000,
    "E_WATER_WITHDRAWAL_KL": 185_000, "E_WATER_RECYCLED_KL": 22_000, "E_WASTE_GEN_T": 1_450, "E_WASTE_RECYCLED_T": 980,
    "S_EMP_TOTAL": 1_240, "S_EMP_FEMALE": 168, "S_WOMEN_MGMT_PCT": 9, "S_LTIFR": 0.62, "S_FATALITIES": 0,
    "S_TRAINING_HRS_PER_EMP": 14, "S_WAGE_RATIO_FM": 0.86, "S_WORKPLACE_COMPLAINTS": 3, "S_CSR_SPEND_INR": 7_800_000,
    "G_BOARD_SIZE": 8, "G_INDEP_DIRECTORS": 4, "G_WOMEN_DIRECTORS": 1, "G_ESG_COMMITTEE": 0, "G_ETHICS_POLICY": 1,
    "G_CLIMATE_TARGET": 0, "G_ETHICS_COMPLAINTS": 2, "G_DATA_BREACHES": 0,
}
FY25 = {
    "F_REVENUE_INR": 4_750_000_000, "F_EBITDA_INR": 610_000_000,
    "E_ELEC_GRID_KWH": 8_900_000, "E_ELEC_RE_KWH": 2_600_000, "E_DIESEL_L": 265_000, "E_LPG_KG": 40_000,
    "E_WATER_WITHDRAWAL_KL": 176_000, "E_WATER_RECYCLED_KL": 31_000, "E_WASTE_GEN_T": 1_380, "E_WASTE_RECYCLED_T": 1_050,
    "S_EMP_TOTAL": 1_310, "S_EMP_FEMALE": 196, "S_WOMEN_MGMT_PCT": 11, "S_LTIFR": 0.48, "S_FATALITIES": 0,
    "S_TRAINING_HRS_PER_EMP": 18, "S_WAGE_RATIO_FM": 0.88, "S_WORKPLACE_COMPLAINTS": 2, "S_CSR_SPEND_INR": 9_100_000,
    "G_BOARD_SIZE": 9, "G_INDEP_DIRECTORS": 5, "G_WOMEN_DIRECTORS": 2, "G_ESG_COMMITTEE": 1, "G_ETHICS_POLICY": 1,
    "G_CLIMATE_TARGET": 1, "G_ETHICS_COMPLAINTS": 1, "G_DATA_BREACHES": 0,
}


def seed() -> int:
    Base.metadata.create_all(engine)
    db = SessionLocal()
    company = Company(name="Deccan Auto Components Ltd (demo)", cin="L00000KA2001PLC000000",
                      sector="manufacturing", state="Karnataka", listed=True, is_demo=True)
    db.add(company)
    db.flush()
    db.add_all([
        Site(company_id=company.id, name="Hosur plant", city="Hosur", state="Tamil Nadu", hazards=["heat", "water_stress"]),
        Site(company_id=company.id, name="Chennai plant", city="Chennai", state="Tamil Nadu", hazards=["flood", "cyclone"]),
    ])
    for email, (name, role) in DEMO_USERS.items():
        user = db.query(User).filter_by(email=email).first()
        if user is None:
            user = User(email=email, name=name, password_hash=hash_password(DEMO_PASSWORD))
            db.add(user)
            db.flush()
        db.add(Membership(user_id=user.id, company_id=company.id, role=role))

    # Last year: entered and approved. This year: entered by the demo data-entry person and waiting
    # for approval, with a few values still in draft.
    entry, approver = list(DEMO_USERS)
    old = upsert_values(db, company, "FY2024-25", [ValueIn(metric_code=k, value=v) for k, v in FY24.items()], entry)
    for row in old:
        row.status = "approved"
    audit.log(db, approver, "approve", "metric_value", "seed-FY2024-25", company.id,
              after={"status": "approved", "count": len(old)})
    new = upsert_values(db, company, "FY2025-26", [ValueIn(metric_code=k, value=v) for k, v in FY25.items()], entry)
    for row in new:
        if row.metric_code not in FY25_LEFT_AS_DRAFT:
            row.status = "submitted"
    audit.log(db, entry, "submit", "metric_value", "seed-FY2025-26", company.id,
              after={"status": "submitted", "count": len(new) - len(FY25_LEFT_AS_DRAFT)})
    db.add(Target(company_id=company.id, name="Cut Scope 1+2 by 42% by 2030", base_fy="FY2024-25",
                  target_year=2030, reduction_pct=42))
    for name, cat, spend, msme in (("Shakti Castings", "castings", 380_000_000, True),
                                   ("Sundaram Steel Traders", "steel", 920_000_000, False),
                                   ("GreenPack Solutions", "packaging", 60_000_000, True)):
        db.add(Supplier(company_id=company.id, name=name, category=cat, annual_spend_inr=spend, is_msme=msme,
                        access_token=f"demo-{name.split()[0].lower()}"))
    audit.log(db, "seed@demo", "seed", "company", company.id, company.id, after={"note": "demo data loaded"})
    db.commit()
    db.close()
    return company.id


if __name__ == "__main__":
    cid = seed()
    print(f"Demo company created with id={cid}. Open http://localhost:8000/docs and try GET /companies/{cid}/dashboard?fy=FY2025-26")
