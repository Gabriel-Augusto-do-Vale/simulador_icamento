"""Cadastro das tabelas de carga no banco de dados e conferência de integridade (SHA-256).

* No CADASTRO, cada tabela (modelo + configuração + setor) recebe o hash SHA-256 do seu conteúdo
  normalizado, gravado junto com ela.
* A CADA CARREGAMENTO da tabela pelo sistema, o hash é recalculado e comparado com o do cadastro.
  Qualquer divergência (ex.: um valor alterado direto no banco) BLOQUEIA o uso daquela tabela:
  a simulação passa a ser "Inviável" com o motivo informado, e o evento vai para o registro de atividades.

Os arquivos JSON em data/cranes/ são a fonte do cadastro inicial (transcrição dos catálogos).
"""
from __future__ import annotations

import threading

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..crypto import canonical_json, sha256_hex
from ..models import AuditLog, CraneConfigRecord, CraneModelRecord, LoadChartRecord
from .charts import load_models as load_catalog_files

_reported: set[tuple[int, str]] = set()
_lock = threading.Lock()


def chart_hash(model_id: str, config_id: str, sector_id: str, axis: str, keys: list, columns: list) -> str:
    return sha256_hex(canonical_json({"model": model_id, "config": config_id, "sector": sector_id,
                                      "axis": axis, "keys": keys, "columns": columns}))


def register_catalog(db: Session, replace: bool = False) -> list[str]:
    """Cadastra no banco os modelos dos arquivos JSON que ainda não estão cadastrados.

    replace=True recadastra (novo hash) — usado só pelo script administrativo, após conferir a transcrição.
    """
    registered = []
    for pos, (model_id, m) in enumerate(load_catalog_files().items()):
        existing = db.get(CraneModelRecord, model_id)
        if existing and not replace:
            continue
        if existing:
            db.query(LoadChartRecord).filter_by(model_id=model_id).delete()
            db.query(CraneConfigRecord).filter_by(model_id=model_id).delete()
            db.delete(existing)
            db.flush()
        general = {k: v for k, v in m.items() if k != "configurations"}
        db.add(CraneModelRecord(id=model_id, data=general, position=pos))
        db.flush()
        for cpos, cfg in enumerate(m["configurations"]):
            db.add(CraneConfigRecord(model_id=model_id, config_id=cfg["id"], position=cpos,
                                     data={k: v for k, v in cfg.items() if k != "tables"}))
            for sid, t in cfg["tables"].items():
                db.add(LoadChartRecord(model_id=model_id, config_id=cfg["id"], sector_id=sid, axis=t["axis"],
                                       keys=t["keys"], columns=t["columns"],
                                       sha256=chart_hash(model_id, cfg["id"], sid, t["axis"], t["keys"], t["columns"])))
        db.add(AuditLog(action="tabela_cadastrada", target=model_id,
                        details={"configuracoes": len(m["configurations"]), "recadastro": bool(existing)}))
        registered.append(model_id)
    db.commit()
    return registered


def _report_violation(db: Session, chart: LoadChartRecord, actual: str) -> None:
    key = (chart.id, actual)
    with _lock:
        if key in _reported:
            return
        _reported.add(key)
    from ..db import SessionLocal  # sessão própria: o registro não depende da transação de quem chamou
    with SessionLocal() as s:
        s.add(AuditLog(action="integridade_tabela_violada",
                       target=f"{chart.model_id}/{chart.config_id}/{chart.sector_id}",
                       details={"sha256_cadastro": chart.sha256, "sha256_atual": actual}))
        s.commit()


def verify_chart(db: Session, chart: LoadChartRecord) -> bool:
    actual = chart_hash(chart.model_id, chart.config_id, chart.sector_id, chart.axis, chart.keys, chart.columns)
    if actual != chart.sha256:
        _report_violation(db, chart, actual)
        return False
    return True


def list_models(db: Session) -> list[dict]:
    out = []
    for m in db.scalars(select(CraneModelRecord).order_by(CraneModelRecord.position)).all():
        cfgs = db.scalars(select(CraneConfigRecord).where(CraneConfigRecord.model_id == m.id)
                          .order_by(CraneConfigRecord.position)).all()
        out.append({**m.data, "configurations": [{"id": c.config_id, **c.data} for c in cfgs]})
    return out


def load_model(db: Session, model_id: str) -> dict | None:
    """Carrega o modelo com as tabelas, conferindo o SHA-256 de cada uma (tabelas violadas ficam bloqueadas)."""
    m = db.get(CraneModelRecord, model_id)
    if not m:
        return None
    cfgs = db.scalars(select(CraneConfigRecord).where(CraneConfigRecord.model_id == model_id)
                      .order_by(CraneConfigRecord.position)).all()
    charts = db.scalars(select(LoadChartRecord).where(LoadChartRecord.model_id == model_id)).all()
    by_cfg: dict[str, dict] = {}
    violations = []
    for ch in charts:
        ok = verify_chart(db, ch)
        table = {"axis": ch.axis, "keys": ch.keys, "columns": ch.columns, "sha256": ch.sha256, "integrity_ok": ok}
        if not ok:
            table["blocked"] = True
            violations.append({"config_id": ch.config_id, "sector_id": ch.sector_id})
        by_cfg.setdefault(ch.config_id, {})[ch.sector_id] = table
    configurations = [{"id": c.config_id, **c.data, "tables": by_cfg.get(c.config_id, {})} for c in cfgs]
    return {**m.data, "configurations": configurations, "integrity": {"ok": not violations, "violations": violations}}


def integrity_report(db: Session) -> list[dict]:
    rows = []
    for ch in db.scalars(select(LoadChartRecord).order_by(LoadChartRecord.model_id, LoadChartRecord.id)).all():
        rows.append({"model_id": ch.model_id, "config_id": ch.config_id, "sector_id": ch.sector_id,
                     "sha256": ch.sha256, "ok": verify_chart(db, ch),
                     "registered_at": ch.registered_at})
    return rows
