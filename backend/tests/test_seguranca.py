"""Diretrizes de cibersegurança do artigo (Quadro 2): integridade das tabelas, histórico encadeado,
encriptação em repouso, assinatura digital e WAF."""
import base64
import json

import jwt
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select, text

from app.db import SessionLocal
from app.main import app
from app.models import LoadChartRecord, SimulationRecord

PWD = "SenhaForte123"


def h(tok):
    return {"Authorization": f"Bearer {tok}"}


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


@pytest.fixture(scope="module")
def tok(client):
    r = client.post("/api/auth/login", json={"email": "admin@teste.com", "password": "AdminNova12345"})
    if r.status_code != 200:
        r = client.post("/api/auth/login", json={"email": "admin@teste.com", "password": "AdminInicial123"})
        t = r.json()["access_token"]
        r = client.post("/api/auth/change-password", headers=h(t),
                        json={"current_password": "AdminInicial123", "new_password": "AdminNova12345"})
    return r.json()["access_token"]


SCENE = {"load": {"x": 8, "z": 0, "weight_kg": 7000}, "boom": {"mode": "manual", "length_m": 14.1}}


def test_token_is_digitally_signed_ed25519(client, tok):
    assert jwt.get_unverified_header(tok)["alg"] == "EdDSA"
    pem = client.get("/api/auth/public-key").json()["public_key_pem"]
    data = jwt.decode(tok, pem, algorithms=["EdDSA"])
    assert data["type"] == "access"
    # token com algoritmo trocado (HS256) não é aceito
    forged = jwt.encode({**data, "role": "admin"}, "x" * 48, algorithm="HS256")
    assert client.get("/api/auth/me", headers=h(forged)).status_code == 401


def test_tables_are_registered_with_sha256(client, tok):
    with SessionLocal() as db:
        charts = db.scalars(select(LoadChartRecord)).all()
    assert len(charts) >= 22 and all(len(c.sha256) == 64 for c in charts)
    r = client.get("/api/admin/integrity", headers=h(tok)).json()
    assert all(t["ok"] for t in r["tables"])


def test_tampered_table_is_blocked(client, tok):
    body = {"crane_model_id": "md300l", "config_id": "principal", "scene": SCENE, "include_map": False}
    assert client.post("/api/simulate", headers=h(tok), json=body).json()["capacity_kg"] == 10500
    with SessionLocal() as db:
        ch = db.scalar(select(LoadChartRecord).where(LoadChartRecord.model_id == "md300l",
                                                     LoadChartRecord.config_id == "principal",
                                                     LoadChartRecord.sector_id == "lateral_traseira"))
        original = ch.columns
        cols = json.loads(json.dumps(original))
        cols[1]["values"][7] = 20500  # alguém "aumenta" a capacidade direto no banco
        db.execute(text("UPDATE load_charts SET columns = :c WHERE id = :i"), {"c": json.dumps(cols), "i": ch.id})
        db.commit()
    try:
        r = client.post("/api/simulate", headers=h(tok), json=body).json()
        assert r["status"] == "blocked" and r["capacity_kg"] is None
        assert any("integridade" in x for x in r["reasons"])
        rep = client.get("/api/admin/integrity", headers=h(tok)).json()
        assert [t["sector_id"] for t in rep["tables"] if not t["ok"]] == ["lateral_traseira"]
        audit = client.get("/api/admin/audit", headers=h(tok)).json()
        assert any(a["action"] == "integridade_tabela_violada" for a in audit)
        # o outro setor da mesma configuração continua funcionando
        front = {**body, "scene": {**SCENE, "load": {"x": 0, "z": 12, "weight_kg": 1000}}}
        assert client.post("/api/simulate", headers=h(tok), json=front).json()["capacity_kg"] is not None
    finally:
        with SessionLocal() as db:
            db.execute(text("UPDATE load_charts SET columns = :c WHERE id = :i"),
                       {"c": json.dumps(original), "i": ch.id})
            db.commit()
    assert client.post("/api/simulate", headers=h(tok), json=body).json()["capacity_kg"] == 10500


def test_history_is_encrypted_chained_and_signed(client, tok):
    p = client.post("/api/projects", headers=h(tok), json={"name": "Histórico", "crane_model_id": "md300l",
                                                           "scene": SCENE}).json()
    p = client.put(f"/api/projects/{p['id']}", headers=h(tok), json={"version": 1, "description": "x"}).json()
    client.post(f"/api/projects/{p['id']}/report", headers=h(tok), json={})
    hist = client.get(f"/api/projects/{p['id']}/history", headers=h(tok)).json()
    assert [e["event"] for e in hist] == ["relatorio", "salvamento", "criacao"]
    assert all(e["integrity_ok"] for e in hist) and hist[0]["capacity_kg"] == 10500
    with SessionLocal() as db:
        rows = db.scalars(select(SimulationRecord).order_by(SimulationRecord.seq)).all()
        assert all(b.prev_hash == a.record_hash for a, b in zip(rows, rows[1:]))
        raw = base64.b64decode(rows[-1].payload_enc)
        assert b"Hist" not in raw and b"10500" not in raw  # conteúdo cifrado em repouso
    assert client.get("/api/admin/integrity", headers=h(tok)).json()["history"]["ok"] is True

    # adulterar um registro antigo quebra a cadeia a partir dele
    with SessionLocal() as db:
        first = db.scalar(select(SimulationRecord).order_by(SimulationRecord.seq).limit(1))
        db.execute(text("UPDATE simulation_history SET event = 'salvamento' WHERE id = :i"), {"i": first.id})
        db.commit()
    chain = client.get("/api/admin/integrity", headers=h(tok)).json()["history"]
    assert chain["ok"] is False and chain["broken_at"] == first.seq
    with SessionLocal() as db:
        db.execute(text("UPDATE simulation_history SET event = :e WHERE id = :i"), {"e": first.event, "i": first.id})
        db.commit()
    assert client.get("/api/admin/integrity", headers=h(tok)).json()["history"]["ok"] is True


@pytest.mark.parametrize("url", [
    "/api/projects?q=1%27%20UNION%20SELECT%20password_hash%20FROM%20users--",
    "/api/projects?q=%3Cscript%3Ealert(1)%3C/script%3E",
    "/api/../../etc/passwd",
    "/api/projects?q=1;%20DROP%20TABLE%20users",
])
def test_waf_blocks_attacks(client, tok, url):
    assert client.get(url, headers=h(tok)).status_code == 403


def test_waf_allows_normal_search_and_blocks_scanners(client, tok):
    assert client.get("/api/projects?q=Selecionar viga de aço", headers=h(tok)).status_code == 200
    assert client.get("/api/health", headers={"User-Agent": "sqlmap/1.7"}).status_code == 403


def test_out_of_domain_input_is_rejected(client, tok):
    bad = {"crane_model_id": "md300l", "config_id": "principal", "include_map": False,
           "scene": {"load": {"x": 8, "z": 0, "weight_kg": -5}}}
    assert client.post("/api/simulate", headers=h(tok), json=bad).status_code == 422
