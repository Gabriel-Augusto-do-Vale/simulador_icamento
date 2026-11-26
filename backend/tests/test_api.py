import pytest
from fastapi.testclient import TestClient

from app.main import app

PWD = "SenhaForte123"


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


def login(client, email, password):
    r = client.post("/api/auth/login", json={"email": email, "password": password})
    return r


def h(token):
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture(scope="module")
def admin_token(client):
    r = login(client, "admin@teste.com", "AdminInicial123")
    assert r.status_code == 200 and r.json()["user"]["must_change_password"]
    tok = r.json()["access_token"]
    # enquanto não troca a senha, não acessa nada
    assert client.get("/api/projects", headers=h(tok)).status_code == 403
    r = client.post("/api/auth/change-password", headers=h(tok),
                    json={"current_password": "AdminInicial123", "new_password": "fraca"})
    assert r.status_code == 400
    r = client.post("/api/auth/change-password", headers=h(tok),
                    json={"current_password": "AdminInicial123", "new_password": "AdminNova12345"})
    assert r.status_code == 200
    # token antigo foi invalidado
    assert client.get("/api/auth/me", headers=h(tok)).status_code == 401
    return r.json()["access_token"]


def make_user(client, admin_token, email, name):
    r = client.post("/api/admin/users", headers=h(admin_token),
                    json={"email": email, "name": name, "temporary_password": "Temporaria123"})
    assert r.status_code == 201, r.text
    tok = login(client, email, "Temporaria123").json()["access_token"]
    r = client.post("/api/auth/change-password", headers=h(tok),
                    json={"current_password": "Temporaria123", "new_password": PWD})
    return r.json()["access_token"], r.json()["user"]["id"]


@pytest.fixture(scope="module")
def users(client, admin_token):
    a = make_user(client, admin_token, "ana@teste.com", "Ana")
    b = make_user(client, admin_token, "bruno@teste.com", "Bruno")
    c = make_user(client, admin_token, "carla@teste.com", "Carla")
    return {"ana": a, "bruno": b, "carla": c}


def test_non_admin_cannot_manage_users(client, users):
    assert client.get("/api/admin/users", headers=h(users["ana"][0])).status_code == 403


def test_simulate_requires_auth(client):
    assert client.post("/api/simulate", json={}).status_code == 401


def test_project_privacy_and_sharing(client, users):
    ana, bruno, carla = users["ana"][0], users["bruno"][0], users["carla"][0]
    bruno_id = users["bruno"][1]
    r = client.post("/api/projects", headers=h(ana), json={
        "name": "Içamento transformador", "crane_model_id": "md300l", "config_id": "principal",
        "scene": {"load": {"x": 8, "z": 0, "weight_kg": 7000}, "boom": {"mode": "manual", "length_m": 10.5}}})
    assert r.status_code == 201, r.text
    p = r.json()
    assert p["result_summary"]["status"] == "ok"
    pid = p["id"]

    # privado: Bruno não vê (404, nem sabe que existe)
    assert client.get(f"/api/projects/{pid}", headers=h(bruno)).status_code == 404
    assert client.get("/api/projects?scope=shared", headers=h(bruno)).json() == []

    # compartilhado como leitura
    r = client.post(f"/api/projects/{pid}/shares", headers=h(ana), json={"email": "bruno@teste.com", "permission": "view"})
    assert r.status_code == 201
    assert client.get(f"/api/projects/{pid}", headers=h(bruno)).json()["my_permission"] == "view"
    assert [x["id"] for x in client.get("/api/projects?scope=shared", headers=h(bruno)).json()] == [pid]
    r = client.put(f"/api/projects/{pid}", headers=h(bruno), json={"version": 1, "name": "hack"})
    assert r.status_code == 403
    # leitor não pode recompartilhar nem excluir
    assert client.post(f"/api/projects/{pid}/shares", headers=h(bruno),
                       json={"email": "carla@teste.com"}).status_code == 403
    assert client.delete(f"/api/projects/{pid}", headers=h(bruno)).status_code == 403
    # Carla continua sem acesso
    assert client.get(f"/api/projects/{pid}", headers=h(carla)).status_code == 404

    # promove para edição
    assert client.patch(f"/api/projects/{pid}/shares/{bruno_id}", headers=h(ana),
                        json={"permission": "edit"}).status_code == 200
    r = client.put(f"/api/projects/{pid}", headers=h(bruno), json={
        "version": 1, "scene": {"load": {"x": 8, "z": 0, "weight_kg": 11000}, "boom": {"mode": "manual", "length_m": 10.5}}})
    assert r.status_code == 200 and r.json()["version"] == 2
    assert r.json()["result_summary"]["status"] == "max"   # 11235/11300
    assert r.json()["updated_by"]["name"] == "Bruno"

    # conflito de versão (Ana ainda estava na versão 1)
    r = client.put(f"/api/projects/{pid}", headers=h(ana), json={"version": 1, "name": "x"})
    assert r.status_code == 409 and "Bruno" in r.json()["detail"]

    # relatório PDF
    r = client.post(f"/api/projects/{pid}/report", headers=h(bruno), json={})
    assert r.status_code == 200 and r.content.startswith(b"%PDF")

    # Bruno duplica => cópia é dele
    r = client.post(f"/api/projects/{pid}/duplicate", headers=h(bruno))
    assert r.status_code == 201 and r.json()["my_permission"] == "owner"

    # Bruno sai do projeto
    assert client.delete(f"/api/projects/{pid}/shares/{bruno_id}", headers=h(bruno)).status_code == 204
    assert client.get(f"/api/projects/{pid}", headers=h(bruno)).status_code == 404


def test_refresh_rotation_and_reuse_detection(client, users):
    r = login(client, "carla@teste.com", PWD)
    first = r.cookies.get("rt")
    assert first
    r2 = client.post("/api/auth/refresh")
    assert r2.status_code == 200
    # reutilizar o token antigo => todas as sessões caem
    client.cookies.set("rt", first, path="/api/auth")
    assert client.post("/api/auth/refresh").status_code == 401
    client.cookies.clear()


def test_lockout_after_failed_attempts(client, users):
    for _ in range(5):
        assert login(client, "carla@teste.com", "errada123").status_code == 401
    assert login(client, "carla@teste.com", PWD).status_code == 423


def test_deactivated_user_loses_access_immediately(client, admin_token, users):
    tok, uid = make_user(client, admin_token, "davi@teste.com", "Davi")
    assert client.get("/api/projects", headers=h(tok)).status_code == 200
    client.patch(f"/api/admin/users/{uid}", headers=h(admin_token), json={"is_active": False})
    assert client.get("/api/projects", headers=h(tok)).status_code == 401
    assert login(client, "davi@teste.com", PWD).status_code == 401


def test_project_limits_are_saved_and_validated(client, users):
    hd = h(users["carla"][0])
    body = {"name": "Limites", "crane_model_id": "tm130",
            "scene": {"load": {"x": 0, "z": -8, "weight_kg": 12000}, "boom": {"mode": "manual", "length_m": 10},
                      "limits": {"near_pct": 80, "max_pct": 95, "over_pct": 100}}}
    r = client.post("/api/projects", json=body, headers=hd)
    assert r.status_code == 201 and r.json()["result_summary"]["status"] == "ok"
    assert r.json()["scene"]["limits"]["near_pct"] == 80
    body["scene"]["limits"] = {"near_pct": 95, "max_pct": 90, "over_pct": 100}
    assert client.post("/api/projects", json=body, headers=hd).status_code == 422
