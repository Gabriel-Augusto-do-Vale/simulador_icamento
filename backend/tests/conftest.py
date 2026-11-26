import os
import pathlib

DB = pathlib.Path(__file__).parent / "test.sqlite3"
if DB.exists():
    DB.unlink()
os.environ.update({
    "DATABASE_URL": f"sqlite:///{DB}",
    "SECRET_KEY": "x" * 48,
    "ADMIN_EMAIL": "admin@teste.com",
    "ADMIN_PASSWORD": "AdminInicial123",
    "COOKIE_SECURE": "false",
})
