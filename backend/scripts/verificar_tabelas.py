"""Verificação do motor de cálculo contra as tabelas de carga (procedimento da seção 3.8 do artigo).

Submete à rota de simulação da API (POST /api/simulate, autenticada) consultas correspondentes a:
  * todas as células das tabelas indexadas por raio dos modelos cadastrados, com o giro no centro de cada setor;
  * pontos intermediários entre duas linhas de raio;
  * pontos intermediários entre duas colunas de lança;
  * células vazias e intermediários cuja célula superior é vazia (bloqueio esperado).

A capacidade devolvida é comparada com a esperada: a da própria célula nos pontos tabelados e a da linha
ou coluna imediatamente superior nos intermediários. Posições que a tabela permite, mas que a geometria do
guindaste impede (ângulo de lança acima do máximo, alcance, colisão), são contadas à parte como
"bloqueadas por restrição geométrica", com o motivo. Também mede o tempo de resposta de cada consulta.

Uso (na pasta backend):
    python scripts/verificar_tabelas.py                 # banco SQLite temporário, API em processo
    python scripts/verificar_tabelas.py --csv saida.csv # também grava todas as consultas
"""
from __future__ import annotations

import argparse
import csv
import math
import os
import statistics
import sys
import tempfile
import time
from collections import Counter
from pathlib import Path

CATEGORIES = [
    ("celula", "Célula preenchida (raio e lança tabelados)"),
    ("raio_intermediario", "Raio entre duas linhas da tabela"),
    ("lanca_intermediaria", "Lança entre duas colunas da tabela"),
    ("vazia", "Célula vazia ou posição fora da tabela"),
]
GEOMETRIC = [("ângulo de lança acima", "ângulo de lança acima do máximo"),
             ("maior que o alcance", "raio maior que o alcance da lança"),
             ("Colisão", "colisão da carga com o guindaste"),
             ("Altura insuficiente", "altura do gancho insuficiente")]


def sector_center(ranges: list) -> float:
    """Centro angular do setor.

    Trechos que se encontram em ±180° formam uma única área contínua (ex.: lateral/traseira da MD,
    de 55° a 305°). Setores simétricos em dois trechos separados (ex.: Zona II da TM, de 120° a 164° de
    cada lado) usam o centro do primeiro trecho.
    """
    pieces = [list(r) for r in ranges]
    up = next((p for p in pieces if p[1] == 180), None)
    down = next((p for p in pieces if p[0] == -180), None)
    if up and down and up is not down:
        pieces.remove(down)
        up[1] = down[1] + 360
    lo, hi = pieces[0]
    c = (lo + hi) / 2
    return round(((c + 180) % 360) - 180 if c != 180 else 180.0, 3)


def build_queries(models: list[dict]) -> list[dict]:
    q = []
    for m in models:
        centers = {s["id"]: sector_center(s["ranges"]) for s in m["sectors"]}
        for cfg in m["configurations"]:
            fixed = cfg["boom"]["min_length_m"] == cfg["boom"]["max_length_m"]
            for sid, t in cfg["tables"].items():
                if t["axis"] != "radius":
                    continue  # tabela indexada por ângulo (JIB da TM 130): fora deste procedimento
                keys, cols = t["keys"], t["columns"]
                base = {"model": m["id"], "config": cfg["id"], "sector": sid, "slew": centers[sid]}

                def boom_of(col):
                    return col["boom_length_m"] or cfg["boom"]["max_length_m"]

                for ci, col in enumerate(cols):
                    vals = col["values"]
                    for i, k in enumerate(keys):
                        cat = "celula" if vals[i] is not None else "vazia"
                        q.append({**base, "cat": cat, "radius": k, "boom": boom_of(col), "expected": vals[i]})
                        if i + 1 < len(keys):
                            r = round((k + keys[i + 1]) / 2, 3)
                            exp = vals[i + 1]
                            q.append({**base, "cat": "raio_intermediario" if exp is not None else "vazia",
                                      "radius": r, "boom": boom_of(col), "expected": exp})
                    if not fixed and ci + 1 < len(cols) and col["boom_length_m"] and cols[ci + 1]["boom_length_m"]:
                        b = round((col["boom_length_m"] + cols[ci + 1]["boom_length_m"]) / 2, 2)
                        for i, k in enumerate(keys):
                            exp = cols[ci + 1]["values"][i]
                            q.append({**base, "cat": "lanca_intermediaria" if exp is not None else "vazia",
                                      "radius": k, "boom": b, "expected": exp})
    return q


def scene_for(item: dict) -> dict:
    a = math.radians(item["slew"])
    return {"crane": {"x": 0, "z": 0, "heading_deg": 0, "base_elevation_m": 0},
            "load": {"x": round(item["radius"] * math.sin(a), 4), "z": round(item["radius"] * math.cos(a), 4),
                     "weight_kg": 100, "rigging_weight_kg": 0, "height_m": 0.3, "width_m": 0.5, "length_m": 0.5,
                     "ground_elevation_m": 0, "lift_height_m": 0, "rigging_height_m": 0.3},
            "boom": {"mode": "manual", "length_m": item["boom"]}}


def classify(item: dict, res: dict) -> tuple[str, str | None]:
    """'ok' | 'geometrico' | 'divergencia', com o motivo geométrico quando houver."""
    reasons = " ".join(res.get("reasons") or [])
    geo = next((label for key, label in GEOMETRIC if key in reasons), None)
    cap = res.get("capacity_kg")
    if item["expected"] is None:
        return ("ok", None) if res["status"] == "blocked" and cap is None else ("divergencia", None)
    if geo and (cap is None or res.get("collisions")):
        return "geometrico", geo
    if res["status"] != "blocked" and cap == item["expected"]:
        return "ok", None
    return "divergencia", None


def run(client, token: str) -> dict:
    hdr = {"Authorization": f"Bearer {token}"}
    ids = [c["id"] for c in client.get("/api/cranes", headers=hdr).json()]
    models = [client.get(f"/api/cranes/{i}", headers=hdr).json() for i in ids]
    rows, times = [], []
    for item in build_queries(models):
        body = {"crane_model_id": item["model"], "config_id": item["config"], "scene": scene_for(item),
                "include_map": False}
        t0 = time.perf_counter()
        r = client.post("/api/simulate", headers=hdr, json=body)
        times.append((time.perf_counter() - t0) * 1000)
        res = r.json()
        outcome, geo = classify(item, res)
        rows.append({**item, "capacity": res.get("capacity_kg"), "status": res.get("status"),
                     "outcome": outcome, "geometric_reason": geo, "ms": round(times[-1], 2)})
    return {"rows": rows, "times": times}


def summarize(rows: list[dict], times: list[float]) -> str:
    lines = ["", f"{'Tipo de ponto consultado':<46}{'Consultas':>10}{'Igual':>8}{'Geom.':>8}{'Diverg.':>9}"]
    tot = Counter()
    for key, label in CATEGORIES:
        sub = [r for r in rows if r["cat"] == key]
        c = Counter(r["outcome"] for r in sub)
        igual = str(c["ok"]) if key != "vazia" else f"{c['ok']}*"
        lines.append(f"{label:<46}{len(sub):>10}{igual:>8}{c['geometrico']:>8}{c['divergencia']:>9}")
        tot.update({"n": len(sub), "ok": c["ok"], "geo": c["geometrico"], "div": c["divergencia"]})
    lines.append(f"{'Total':<46}{tot['n']:>10}{tot['ok']:>8}{tot['geo']:>8}{tot['div']:>9}")
    lines.append("* células vazias: bloqueio esperado e obtido")
    geo = Counter(r["geometric_reason"] for r in rows if r["outcome"] == "geometrico")
    lines.append("\nBloqueios por restrição geométrica: " + "; ".join(f"{k}: {v}" for k, v in geo.most_common()))
    ts = sorted(times)
    p95 = ts[max(0, math.ceil(0.95 * len(ts)) - 1)]
    lines.append(f"Tempo de resposta: mediana {statistics.median(ts):.1f} ms · percentil 95 {p95:.1f} ms "
                 f"· {len(ts)} consultas")
    return "\n".join(lines)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--csv", help="grava todas as consultas neste arquivo CSV")
    args = ap.parse_args()

    tmp = tempfile.mkdtemp(prefix="verificacao-")
    os.environ.setdefault("DATABASE_URL", f"sqlite:///{Path(tmp) / 'verificacao.db'}")
    os.environ.setdefault("SECRET_KEY", os.urandom(32).hex())
    os.environ.setdefault("ADMIN_EMAIL", "verificacao@exemplo.com.br")
    os.environ.setdefault("ADMIN_PASSWORD", "Verificacao123")
    os.environ.setdefault("COOKIE_SECURE", "false")
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
    from fastapi.testclient import TestClient
    from app.main import app

    with TestClient(app) as client:
        r = client.post("/api/auth/login", json={"email": os.environ["ADMIN_EMAIL"],
                                                 "password": os.environ["ADMIN_PASSWORD"]})
        tok = r.json()["access_token"]
        if r.json()["user"]["must_change_password"]:
            tok = client.post("/api/auth/change-password", headers={"Authorization": f"Bearer {tok}"},
                              json={"current_password": os.environ["ADMIN_PASSWORD"],
                                    "new_password": "Verificacao12345"})  # nosec B105 (banco temporário).json()["access_token"]
        out = run(client, tok)
    print(summarize(out["rows"], out["times"]))
    if args.csv:
        with open(args.csv, "w", newline="", encoding="utf-8") as f:
            w = csv.DictWriter(f, fieldnames=list(out["rows"][0].keys()))
            w.writeheader()
            w.writerows(out["rows"])
        print(f"Consultas gravadas em {args.csv}")
    return 1 if any(r["outcome"] == "divergencia" for r in out["rows"]) else 0


if __name__ == "__main__":
    raise SystemExit(main())
