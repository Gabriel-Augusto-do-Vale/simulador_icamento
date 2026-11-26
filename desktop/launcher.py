"""Simulador de Içamento – versão de demonstração para Windows (.exe).

Roda tudo no próprio computador, sem Docker, sem PostgreSQL e sem internet:
  * a API FastAPI serve também o frontend React já compilado;
  * os dados ficam num banco SQLite em %LOCALAPPDATA%\\SimuladorIcamento;
  * o sistema só aceita conexões do próprio computador (127.0.0.1);
  * ao abrir, o navegador padrão é aberto na tela de login.
"""
from __future__ import annotations

import os
import secrets
import socket
import sys
import threading
import time
import urllib.request
import webbrowser
from pathlib import Path

APP_NAME = "Simulador de Içamento"
DEMO_EMAIL = "admin@simulador.com.br"
DEMO_PASSWORD = "Guindaste2026"
PREFERRED_PORT = 8765


def resource_dir() -> Path:
    # dentro do .exe (PyInstaller) os arquivos embutidos ficam em sys._MEIPASS
    return Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent.parent))


def data_dir() -> Path:
    base = os.environ.get("LOCALAPPDATA") or os.path.join(Path.home(), "AppData", "Local")
    d = Path(base) / "SimuladorIcamento"
    d.mkdir(parents=True, exist_ok=True)
    return d


def secret_key(d: Path) -> str:
    f = d / "chave.txt"
    if not f.exists():
        f.write_text(secrets.token_hex(32), encoding="utf-8")
    return f.read_text(encoding="utf-8").strip()


def is_our_app(port: int) -> bool:
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/api/health", timeout=1) as r:
            return b"simulador-icamento" in r.read()
    except Exception:
        return False


def port_free(port: int) -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        return s.connect_ex(("127.0.0.1", port)) != 0


def pick_port() -> int:
    if port_free(PREFERRED_PORT):
        return PREFERRED_PORT
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def configure_env(d: Path, res: Path) -> None:
    os.environ.update({
        "ENVIRONMENT": "production",
        "SECRET_KEY": secret_key(d),
        "DATABASE_URL": "sqlite:///" + (d / "simulador.db").as_posix(),
        "ADMIN_EMAIL": DEMO_EMAIL,
        "ADMIN_PASSWORD": DEMO_PASSWORD,
        "ADMIN_NAME": "Administrador",
        # conexão local (http://127.0.0.1): o cookie de sessão não pode exigir HTTPS
        "COOKIE_SECURE": "false",
        "FRONTEND_DIR": str(res / "frontend"),
    })


def first_run_setup(d: Path) -> None:
    """Na primeira execução: libera o admin de demonstração e cria dois projetos de exemplo."""
    flag = d / ".configurado"
    if flag.exists():
        return
    from sqlalchemy import select
    from app import history
    from app.db import SessionLocal
    from app.main import init_db
    from app.models import Project, User
    from app.schemas import SceneIn
    from app.services import run_simulation, summary

    init_db()
    with SessionLocal() as db:
        admin = db.scalar(select(User).where(User.email == DEMO_EMAIL))
        if admin:
            admin.must_change_password = False  # demonstração: entra direto
            exemplos = [
                ("Exemplo – MD 300L, carga na lateral", "md300l",
                 {"crane": {"x": 0, "z": 0, "heading_deg": 0}, "load": {"x": 8, "z": 0, "weight_kg": 7000, "name": "Transformador"},
                  "boom": {"mode": "manual", "length_m": 14.1}}),
                ("Exemplo – TM 130, carga na traseira", "tm130",
                 {"crane": {"x": 0, "z": 0, "heading_deg": 0}, "load": {"x": 0, "z": -8, "weight_kg": 12000, "name": "Viga metálica"},
                  "boom": {"mode": "manual", "length_m": 9.5}}),
            ]
            for nome, modelo, cena in exemplos:
                scene = SceneIn.model_validate(cena)
                res = run_simulation(db, modelo, "principal", scene, with_map=False)
                p = Project(owner_id=admin.id, name=nome, description="Projeto de demonstração criado na instalação.",
                            crane_model_id=modelo, config_id="principal", scene=scene.model_dump(),
                            result_summary=summary(res), updated_by_id=admin.id, version=1)
                db.add(p)
                db.flush()
                history.record(db, p, admin, "criacao", res)
            db.commit()
    flag.write_text("ok", encoding="utf-8")


def banner(url: str, d: Path) -> None:
    line = "=" * 64
    print(line)
    print(f"  {APP_NAME} – versão de demonstração")
    print(line)
    print(f"  Endereço:  {url}")
    print(f"  Login:     {DEMO_EMAIL}")
    print(f"  Senha:     {DEMO_PASSWORD}")
    print(f"  Dados em:  {d}")
    print(line)
    print("  O navegador vai abrir sozinho. Se não abrir, copie o endereço acima.")
    print("  Para ENCERRAR o sistema, feche esta janela.")
    print(line, flush=True)


def open_browser_when_ready(url: str, port: int) -> None:
    for _ in range(100):
        if is_our_app(port):
            webbrowser.open(url)
            return
        time.sleep(0.2)


def main() -> None:
    if os.name == "nt":
        os.system("chcp 65001 >nul")  # acentos corretos na janela
        os.system(f"title {APP_NAME}")
    # já está aberto? só abre o navegador de novo
    if is_our_app(PREFERRED_PORT):
        webbrowser.open(f"http://127.0.0.1:{PREFERRED_PORT}/")
        print("O Simulador já está aberto; abrindo o navegador.")
        time.sleep(2)
        return

    d, res = data_dir(), resource_dir()
    configure_env(d, res)
    sys.path.insert(0, str(res / "backend"))
    try:
        first_run_setup(d)
        import uvicorn
        from app.main import app
    except Exception as e:  # mostra o erro em vez de fechar a janela sem explicação
        print("Não foi possível iniciar o Simulador:", e)
        input("Pressione Enter para sair...")
        raise

    port = pick_port()
    url = f"http://127.0.0.1:{port}/"
    banner(url, d)
    threading.Thread(target=open_browser_when_ready, args=(url, port), daemon=True).start()
    uvicorn.run(app, host="127.0.0.1", port=port, log_level="warning")


if __name__ == "__main__":
    main()
