"""Verificação completa do motor contra as tabelas cadastradas (seção 3.8 do artigo): zero divergências."""
import sys
from pathlib import Path

from fastapi.testclient import TestClient

from app.main import app

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import verificar_tabelas as v  # noqa: E402


def test_motor_reproduz_as_tabelas_sem_divergencias():
    with TestClient(app) as c:
        r = c.post("/api/auth/login", json={"email": "admin@teste.com", "password": "AdminNova12345"})
        if r.status_code != 200:
            t = c.post("/api/auth/login", json={"email": "admin@teste.com", "password": "AdminInicial123"}).json()
            r = c.post("/api/auth/change-password", headers={"Authorization": f"Bearer {t['access_token']}"},
                       json={"current_password": "AdminInicial123", "new_password": "AdminNova12345"})
        out = v.run(c, r.json()["access_token"])
    rows = out["rows"]
    assert len(rows) == 1518
    assert [r for r in rows if r["outcome"] == "divergencia"] == []
    assert all(r["outcome"] == "ok" for r in rows if r["cat"] == "vazia")


def test_centro_dos_setores():
    assert v.sector_center([[-55, 55]]) == 0
    assert v.sector_center([[55, 180], [-180, -55]]) == 180
    assert v.sector_center([[120, 164], [-164, -120]]) == 142
