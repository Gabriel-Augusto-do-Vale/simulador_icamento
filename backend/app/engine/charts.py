"""Carregamento das tabelas de carga normalizadas (um JSON por modelo de guindaste).

Cada fabricante publica a tabela num formato diferente (MD: matriz raio x comprimento de
lança por área; TM: diagrama radial por zona + tabela por ângulo). Na digitalização, tudo
foi convertido para o mesmo formato, e o motor de cálculo só conhece esse formato.
"""
from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path

DATA_DIR = Path(__file__).resolve().parent.parent / "data" / "cranes"


@lru_cache
def load_models() -> dict[str, dict]:
    models: dict[str, dict] = {}
    for path in sorted(DATA_DIR.glob("*.json")):
        data = json.loads(path.read_text(encoding="utf-8"))
        _validate(data)
        models[data["id"]] = data
    return models


def get_model(model_id: str) -> dict | None:
    return load_models().get(model_id)


def get_config(model: dict, config_id: str) -> dict | None:
    return next((c for c in model["configurations"] if c["id"] == config_id), None)


def _validate(m: dict) -> None:
    sector_ids = {s["id"] for s in m["sectors"]}
    for cfg in m["configurations"]:
        if set(cfg["tables"]) != sector_ids:
            raise ValueError(f"{m['id']}/{cfg['id']}: tabelas não cobrem todos os setores")
        for sid, table in cfg["tables"].items():
            keys = table["keys"]
            if keys != sorted(keys):
                raise ValueError(f"{m['id']}/{cfg['id']}/{sid}: chaves fora de ordem")
            for col in table["columns"]:
                if len(col["values"]) != len(keys):
                    raise ValueError(f"{m['id']}/{cfg['id']}/{sid}: coluna com tamanho errado")
