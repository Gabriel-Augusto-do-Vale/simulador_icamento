"""Histórico de simulações: encriptado em repouso, encadeado por hash e assinado digitalmente.

record_hash(n) = SHA-256( seq, prev_hash = record_hash(n-1), projeto, usuário, evento, data, conteúdo cifrado )
signature(n)   = Ed25519( record_hash(n) )

Alterar, apagar ou reordenar qualquer registro quebra a cadeia a partir dele, e a assinatura impede
recalcular a cadeia sem a chave privada do servidor. No PostgreSQL, o papel da API só tem
SELECT/INSERT nesta tabela (sem UPDATE/DELETE).
"""
from __future__ import annotations

import json
import uuid
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .crypto import GENESIS, canonical_json, decrypt, encrypt, sha256_hex, sign, verify_signature
from .models import SimulationRecord


def _iso(dt: datetime) -> str:
    if dt.tzinfo:
        dt = dt.astimezone(timezone.utc).replace(tzinfo=None)
    return dt.isoformat(timespec="microseconds")


def _hash(r: SimulationRecord) -> str:
    return sha256_hex(canonical_json({
        "seq": r.seq, "prev_hash": r.prev_hash, "project_id": str(r.project_id) if r.project_id else None,
        "user_id": str(r.user_id) if r.user_id else None, "event": r.event, "created_at": _iso(r.created_at),
        "payload_enc": r.payload_enc,
    }))


def _aad(project_id) -> bytes:
    return f"historico:{project_id}".encode()


def record(db: Session, project, user, event: str, result: dict) -> SimulationRecord:
    payload = {
        "project_name": project.name, "crane_model_id": project.crane_model_id, "config_id": project.config_id,
        "version": project.version, "scene": project.scene,
        "result": {k: result.get(k) for k in ("status", "status_label", "utilization", "capacity_kg",
                                              "effective_load_kg", "margin_kg", "radius_m", "slew_angle_deg",
                                              "sector_label", "boom_length_m", "boom_angle_deg", "table_ref",
                                              "reasons", "collisions", "thresholds")},
    }
    enc = encrypt(json.dumps(payload, ensure_ascii=False, default=str).encode(), _aad(project.id))
    for _ in range(5):  # outro registro pode ter entrado ao mesmo tempo: refaz o encadeamento
        last = db.scalar(select(SimulationRecord).order_by(SimulationRecord.seq.desc()).limit(1))
        r = SimulationRecord(seq=(last.seq + 1) if last else 1, prev_hash=last.record_hash if last else GENESIS,
                             project_id=project.id, user_id=user.id, event=event,
                             created_at=datetime.now(timezone.utc),
                             payload_enc=enc)
        r.record_hash = _hash(r)
        r.signature = sign(r.record_hash.encode())
        try:
            with db.begin_nested():
                db.add(r)
            return r
        except IntegrityError:
            continue
    raise RuntimeError("Não foi possível registrar o histórico de simulações.")


def verify_chain(db: Session) -> dict:
    """Confere toda a cadeia: sequência, encadeamento, hash e assinatura de cada registro."""
    prev, expected_seq, total = GENESIS, 1, 0
    for r in db.scalars(select(SimulationRecord).order_by(SimulationRecord.seq)).all():
        total += 1
        problem = None
        if r.seq != expected_seq:
            problem = f"registro faltando antes do nº {r.seq}"
        elif r.prev_hash != prev:
            problem = "encadeamento quebrado (hash anterior não confere)"
        elif _hash(r) != r.record_hash:
            problem = "conteúdo alterado (hash não confere)"
        elif not verify_signature(r.record_hash.encode(), r.signature):
            problem = "assinatura digital inválida"
        if problem:
            return {"ok": False, "total": total, "broken_at": r.seq, "problem": problem}
        prev, expected_seq = r.record_hash, r.seq + 1
    return {"ok": True, "total": total, "last_hash": prev if total else None}


def entry_ok(r: SimulationRecord) -> bool:
    return _hash(r) == r.record_hash and verify_signature(r.record_hash.encode(), r.signature)


def list_for_project(db: Session, project_id: uuid.UUID, limit: int = 100) -> list[dict]:
    from .models import User
    rows = db.scalars(select(SimulationRecord).where(SimulationRecord.project_id == project_id)
                      .order_by(SimulationRecord.seq.desc()).limit(limit)).all()
    names = {u.id: u.name for u in db.scalars(select(User).where(User.id.in_({r.user_id for r in rows}))).all()}
    out = []
    for r in rows:
        raw = decrypt(r.payload_enc, _aad(r.project_id))
        data = json.loads(raw) if raw else None
        res = (data or {}).get("result") or {}
        out.append({"seq": r.seq, "event": r.event, "created_at": r.created_at, "user": names.get(r.user_id),
                    "version": (data or {}).get("version"), "status": res.get("status"),
                    "status_label": res.get("status_label"), "utilization": res.get("utilization"),
                    "capacity_kg": res.get("capacity_kg"), "effective_load_kg": res.get("effective_load_kg"),
                    "radius_m": res.get("radius_m"), "boom_length_m": res.get("boom_length_m"),
                    "record_hash": r.record_hash, "integrity_ok": entry_ok(r) and raw is not None})
    return out
