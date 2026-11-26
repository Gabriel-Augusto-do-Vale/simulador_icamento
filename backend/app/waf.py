"""Firewall de aplicação (WAF) da API.

A borda principal do sistema é o nginx (frontend/nginx.conf), que aplica as mesmas regras antes de a
requisição chegar à API. Este middleware repete as regras na própria API (defesa em profundidade) e
cobre a versão de demonstração (.exe), que não usa nginx.
"""
from __future__ import annotations

import re
import time
from urllib.parse import unquote_plus

from fastapi import Request
from fastapi.responses import JSONResponse

ALLOWED_METHODS = {"GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"}
MAX_BODY = 6 * 1024 * 1024

# assinaturas de ataques comuns (SQL injection, XSS, path traversal, inclusão de arquivos, comandos)
ATTACK = re.compile(
    r"(union(\s|/\*.*?\*/)+(all(\s|/\*.*?\*/)+)?select|select\s.+\sfrom\s|\binformation_schema\b|"
    r"\b(sleep|benchmark|pg_sleep)\s*\(|;\s*(drop|delete|insert|update|alter|create)\s|'\s*or\s+'?\d+'?\s*=\s*'?\d|"
    r"--\s*$|<\s*script|javascript\s*:|\bon(error|load|mouseover)\s*=|<\s*iframe|"
    r"\.\./|\.\.\\|%00|\x00|/etc/passwd|/proc/self|\bcmd\.exe\b|\$\(|`)",
    re.IGNORECASE)
SCANNERS = re.compile(r"(sqlmap|nikto|nmap|masscan|acunetix|nessus|wpscan|dirbuster|gobuster|zgrab|nuclei)",
                      re.IGNORECASE)

_last_log: dict[str, float] = {}


def inspect(method: str, raw_path: str, query: str, user_agent: str, content_length: str | None) -> str | None:
    """Devolve o motivo do bloqueio, ou None se a requisição pode seguir."""
    if method not in ALLOWED_METHODS:
        return "método não permitido"
    if content_length and content_length.isdigit() and int(content_length) > MAX_BODY:
        return "corpo da requisição grande demais"
    if SCANNERS.search(user_agent or ""):
        return "ferramenta de varredura"
    target = unquote_plus(unquote_plus(raw_path + "?" + query))
    if ATTACK.search(target):
        return "assinatura de ataque na URL"
    return None


async def waf_middleware(request: Request, call_next):
    reason = inspect(request.method, request.scope.get("raw_path", b"").decode("latin-1") or request.url.path,
                     request.url.query, request.headers.get("user-agent", ""), request.headers.get("content-length"))
    if reason:
        _log(request, reason)
        return JSONResponse({"detail": "Requisição bloqueada pelo firewall de aplicação."}, status_code=403)
    return await call_next(request)


def _log(request: Request, reason: str) -> None:
    from .db import SessionLocal
    from .deps import client_ip
    from .models import AuditLog
    ip = client_ip(request)
    now = time.monotonic()
    if now - _last_log.get(ip, 0) < 10:  # no máximo 1 registro a cada 10 s por IP (evita inundar o log)
        return
    _last_log[ip] = now
    try:
        with SessionLocal() as s:
            s.add(AuditLog(action="waf_bloqueio", target=request.url.path[:120], ip=ip, details={"motivo": reason}))
            s.commit()
    except Exception:  # nosec B110
        # o bloqueio vale mesmo se o registro falhar
        pass
