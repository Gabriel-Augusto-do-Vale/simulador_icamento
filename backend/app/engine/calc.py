"""Motor de cálculo da simulação de içamento.

Regras principais (conservadoras, como na prática de planos de rigging):
  * Raio = distância horizontal do CENTRO DE GIRO ao centro de gravidade da carga.
  * Tabela por raio  -> usa o PRÓXIMO RAIO MAIOR da tabela (nunca interpola para cima).
  * O comprimento da lança é SEMPRE o informado pelo operador (sem escolha automática);
    para a capacidade, um comprimento entre duas colunas usa a PRÓXIMA COLUNA MAIOR da tabela.
  * Tabela por ângulo -> usa o MENOR valor entre os dois ângulos tabelados vizinhos.
  * Célula vazia na tabela = operação não permitida.
  * Carga efetiva = carga + gancho/moitão + acessórios (lingas, manilhas, balancim).
  * Utilização = carga efetiva / capacidade da tabela.
"""
from __future__ import annotations

import math
from dataclasses import dataclass

EPS = 1e-6
# tolerância de 1 mm na comparação do raio com as linhas da tabela: as coordenadas da carga são gravadas
# com 3 casas decimais, então um raio digitado como 5 m pode virar 5,0004 m e cair na linha de 6 m.
RADIUS_TOL = 1e-3

# Faixas de utilização PADRÃO (fração da capacidade de tabela). Cada projeto pode definir as suas
# (ver Scene.limit_*), sempre com near < max < over <= 100%.
LIMIT_NEAR = 0.75   # a partir daqui: próximo do limite
LIMIT_MAX = 0.90    # a partir daqui: no limite máximo
LIMIT_OVER = 1.00   # acima disso: ultrapassou

STATUS_LABELS = {
    "ok": "Ok",
    "near": "Próximo do limite",
    "max": "No limite máximo",
    "over": "Ultrapassou o limite",
    "blocked": "Inviável",
}


def classify(utilization: float | None, near: float = LIMIT_NEAR, max_: float = LIMIT_MAX,
             over: float = LIMIT_OVER) -> str:
    if utilization is None:
        return "blocked"
    if utilization < near:
        return "ok"
    if utilization < max_:
        return "near"
    if utilization <= over + EPS:
        return "max"
    return "over"


@dataclass
class Scene:
    crane_x: float = 0.0
    crane_z: float = 0.0
    crane_heading_deg: float = 0.0          # direção da frente do caminhão
    crane_base_elevation_m: float = 0.0     # cota do terreno onde o guindaste está
    load_x: float = 0.0
    load_z: float = 8.0
    load_weight_kg: float = 1000.0
    rigging_weight_kg: float = 0.0          # lingas, manilhas, balancim...
    hook_weight_kg: float | None = None     # None = padrão da configuração
    load_height_m: float = 1.0              # altura do objeto
    load_ground_elevation_m: float = 0.0    # cota do terreno onde a carga está
    lift_height_m: float = 3.0              # quanto a base da carga será elevada
    rigging_height_m: float = 2.0           # altura das lingas (topo da carga até o gancho)
    boom_mode: str = "auto"                 # "auto" | "manual"
    boom_length_m: float | None = None
    load_width_m: float = 1.5               # dimensão transversal à lança
    load_length_m: float = 2.0              # dimensão no sentido da lança (radial)
    limit_near: float = LIMIT_NEAR          # limites de situação definidos no projeto
    limit_max: float = LIMIT_MAX
    limit_over: float = LIMIT_OVER


# ---------------------------------------------------------------- geometria

def horizontal_radius(s: Scene) -> float:
    return math.hypot(s.load_x - s.crane_x, s.load_z - s.crane_z)


def slew_angle_deg(s: Scene) -> float:
    """Ângulo da carga em relação à frente do caminhão, em (-180, 180]."""
    dx, dz = s.load_x - s.crane_x, s.load_z - s.crane_z
    if abs(dx) < EPS and abs(dz) < EPS:
        return 0.0
    phi = math.degrees(math.atan2(dx, dz))
    a = (phi - s.crane_heading_deg + 180.0) % 360.0 - 180.0
    return 180.0 if a == -180.0 else a


def find_sector(model: dict, angle: float) -> dict | None:
    for sector in model["sectors"]:
        for lo, hi in sector["ranges"]:
            if lo - EPS <= angle <= hi + EPS:
                return sector
    return None


def distance_to_sector_edge(model: dict, angle: float) -> float:
    """Menor distância angular até uma divisa entre setores (para avisos)."""
    edges = {e for s in model["sectors"] for r in s["ranges"] for e in r if abs(e) != 180}
    if not edges:
        return 999.0
    return min(abs(((angle - e) + 180) % 360 - 180) for e in edges)


def _reach(theta: float, boom: float, jib: float, off: float) -> float:
    return boom * math.cos(theta) + jib * math.cos(theta - off)


def solve_boom_angle(radius: float, boom: float, jib: float, off_deg: float, max_deg: float):
    """Retorna (ângulo_em_graus, None) ou (None, motivo)."""
    off, tmax = math.radians(off_deg), math.radians(max_deg)
    r_max, r_min = _reach(0.0, boom, jib, off), _reach(tmax, boom, jib, off)
    if radius > r_max + EPS:
        return None, "fora_alcance"
    if radius < r_min - EPS:
        return None, "raio_pequeno"
    if jib == 0:
        return math.degrees(math.acos(min(1.0, radius / boom))), None
    lo, hi = 0.0, tmax  # reach é decrescente em theta neste intervalo
    for _ in range(60):
        mid = (lo + hi) / 2
        if _reach(mid, boom, jib, off) > radius:
            lo = mid
        else:
            hi = mid
    return math.degrees((lo + hi) / 2), None


# ---------------------------------------------------------------- tabela

def column_for(table: dict, boom_length: float) -> dict | None:
    cols = table["columns"]
    if len(cols) == 1 and cols[0]["boom_length_m"] is None:
        return cols[0]
    for col in cols:  # colunas em ordem crescente de comprimento
        if col["boom_length_m"] >= boom_length - EPS:
            return col
    return None


def lookup(table: dict, column: dict, radius: float, angle_deg: float):
    """Retorna (capacidade_kg | None, chave_usada | None)."""
    keys, vals = table["keys"], column["values"]
    if table["axis"] == "radius":
        if radius > keys[-1] + RADIUS_TOL:
            return None, None
        i = next(i for i, k in enumerate(keys) if k >= radius - RADIUS_TOL)
        return vals[i], keys[i]
    # eixo = ângulo da lança
    if angle_deg < keys[0] - EPS or angle_deg > keys[-1] + EPS:
        return None, None
    lo = max(i for i, k in enumerate(keys) if k <= angle_deg + EPS)
    hi = min(i for i, k in enumerate(keys) if k >= angle_deg - EPS)
    if vals[lo] is None or vals[hi] is None:
        return None, None
    i = lo if vals[lo] <= vals[hi] else hi
    return vals[i], keys[i]


def boom_is_fixed(cfg: dict) -> bool:
    b = cfg["boom"]
    return abs(b["max_length_m"] - b["min_length_m"]) < EPS


def boom_length_problem(cfg: dict, length: float | None) -> str | None:
    """O comprimento da lança é informado pelo operador; o sistema não sugere nem ajusta."""
    if boom_is_fixed(cfg):
        return None
    b = cfg["boom"]
    if length is None:
        return (f"Informe o comprimento da lança (entre {_br(b['min_length_m'])} e "
                f"{_br(b['max_length_m'])} m) para calcular.")
    if length < b["min_length_m"] - EPS or length > b["max_length_m"] + EPS:
        return (f"Comprimento da lança de {_br(length)} m fora da faixa deste guindaste "
                f"({_br(b['min_length_m'])} a {_br(b['max_length_m'])} m).")
    return None


def _br(v: float) -> str:
    return f"{v:.2f}".rstrip("0").rstrip(".").replace(".", ",")


def boom_candidates(cfg: dict, mode: str, manual: float | None) -> list[float]:
    """Comprimento usado no cálculo: o informado pelo operador (ou o fixo da configuração)."""
    if boom_is_fixed(cfg):
        return [cfg["boom"]["max_length_m"]]
    if boom_length_problem(cfg, manual):
        return []
    return [manual]


def evaluate(model: dict, cfg: dict, sector_id: str, radius: float, required_hook_m: float,
             mode: str = "auto", manual_length: float | None = None) -> dict:
    """Calcula a geometria e a capacidade com o comprimento de lança informado pelo operador."""
    table = cfg["tables"].get(sector_id)
    if table is None or table.get("blocked"):
        # tabela ausente ou com integridade violada (SHA-256 divergente): uso bloqueado
        return {"boom_length_m": manual_length, "reason": "tabela_bloqueada", "capacity_kg": None,
                "feasible": False}
    jib = cfg["jib"] or {"length_m": 0.0, "offset_deg": 0.0}
    geo = model["geometry"]
    tries = []
    for length in boom_candidates(cfg, mode, manual_length):
        t = {"boom_length_m": length, "reason": None, "capacity_kg": None}
        angle, why = solve_boom_angle(radius, length, jib["length_m"], jib["offset_deg"],
                                      cfg["boom"]["max_angle_deg"])
        if angle is None:
            t["reason"] = why
            tries.append(t)
            continue
        th, off = math.radians(angle), math.radians(jib["offset_deg"])
        boom_tip = (length * math.cos(th), geo["pivot_height_m"] + length * math.sin(th))
        tip = (boom_tip[0] + jib["length_m"] * math.cos(th - off),
               boom_tip[1] + jib["length_m"] * math.sin(th - off))
        hook_avail = tip[1] - geo["hook_clearance_m"]
        col = column_for(table, length)
        cap, key = lookup(table, col, radius, angle) if col else (None, None)
        t.update(boom_angle_deg=angle, boom_tip=boom_tip, tip=tip, hook_available_m=hook_avail,
                 capacity_kg=cap, table_key=key,
                 table_column_m=col["boom_length_m"] if col else None,
                 parts_of_line=col.get("parts_of_line") if col else None)
        if cap is None:
            t["reason"] = "sem_tabela"
        elif hook_avail + EPS < required_hook_m:
            t["reason"] = "altura"
        tries.append(t)

    if not tries:
        return {"boom_length_m": manual_length, "reason": "sem_lanca", "capacity_kg": None, "feasible": False}
    ok = [t for t in tries if t["reason"] is None]
    if ok:
        best = max(ok, key=lambda t: (t["capacity_kg"], -t["boom_length_m"]))
        best["feasible"] = True
        return best
    # nenhuma opção viável: devolve a "menos pior" para explicar o motivo
    order = {"altura": 0, "sem_tabela": 1, "raio_pequeno": 2, "fora_alcance": 3}
    best = min(tries, key=lambda t: (order.get(t["reason"], 9), -(t.get("hook_available_m") or 0)))
    best["feasible"] = False
    return best


# ---------------------------------------------------------------- colisão

# Volumes aproximados do guindaste (m), no sistema do caminhão: x = lateral, z = frente, y = altura
CAB_HEIGHT_M = 3.0
CHASSIS_HEIGHT_M = 1.4
OUTRIGGER_HEIGHT_M = 1.05
OUTRIGGER_HALF_WIDTH_M = 0.35
SUPERSTRUCTURE = {"x": 1.15, "z0": -2.2, "z1": 1.0, "y0": 1.15, "y1": 2.25}
BOOM_HALF_THICKNESS_M = 0.45
TOUCH = 0.01  # encostar (ex.: carga apoiada sobre a carroceria) não conta como colisão


def _rect_corners(cx: float, cz: float, half_radial: float, half_tan: float, ang_deg: float):
    """Cantos de um retângulo cujo eixo 'radial' aponta no ângulo dado (0° = +z, 90° = +x)."""
    a = math.radians(ang_deg)
    ux, uz = math.sin(a), math.cos(a)     # radial
    vx, vz = math.cos(a), -math.sin(a)    # tangencial
    return [(cx + sr * half_radial * ux + st * half_tan * vx, cz + sr * half_radial * uz + st * half_tan * vz)
            for sr, st in ((1, 1), (1, -1), (-1, -1), (-1, 1))]


def _convex_overlap(a: list, b: list) -> bool:
    """Teste do eixo separador (SAT) para dois polígonos convexos; encostar não conta."""
    for poly in (a, b):
        n = len(poly)
        for i in range(n):
            x1, z1 = poly[i]
            x2, z2 = poly[(i + 1) % n]
            nx, nz = z2 - z1, x1 - x2
            pa = [nx * x + nz * z for x, z in a]
            pb = [nx * x + nz * z for x, z in b]
            norm = math.hypot(nx, nz) or 1.0
            if max(pa) <= min(pb) + TOUCH * norm or max(pb) <= min(pa) + TOUCH * norm:
                return False
    return True


def _segment_hits_rect(p0, p1, z0: float, z1: float, y0: float, y1: float) -> bool:
    """Segmento (z, y) cruza o retângulo? (recorte de Liang–Barsky)"""
    dz, dy = p1[0] - p0[0], p1[1] - p0[1]
    t0, t1 = 0.0, 1.0
    for p, q in ((-dz, p0[0] - z0), (dz, z1 - p0[0]), (-dy, p0[1] - y0), (dy, y1 - p0[1])):
        if abs(p) < EPS:
            if q < 0:
                return False
            continue
        t = q / p
        if p < 0:
            t0 = max(t0, t)
        else:
            t1 = min(t1, t)
        if t0 > t1:
            return False
    return True


def find_collisions(model: dict, cfg: dict, s: Scene, radius: float, angle: float,
                    best: dict | None) -> list[dict]:
    """Partes do guindaste em que a carga encosta, do chão até a altura de elevação.

    A carga é um bloco (largura x comprimento x altura) alinhado com a lança, que sobe na vertical
    do piso onde está apoiada até a altura de elevação informada.
    """
    t = model["geometry"]["truck"]
    front = t["rotation_center_from_front_m"]
    rear = front - t["length_m"]
    half_w = t["width_m"] / 2
    a = math.radians(angle)
    cx, cz = radius * math.sin(a), radius * math.cos(a)
    hl, hw = s.load_length_m / 2, s.load_width_m / 2
    load = _rect_corners(cx, cz, hl, hw, angle)
    y0 = s.load_ground_elevation_m - s.crane_base_elevation_m
    y1 = y0 + s.lift_height_m + s.load_height_m

    def box(x0, x1, z0, z1):
        return [(x0, z0), (x1, z0), (x1, z1), (x0, z1)]

    def hits(poly, top, bottom=0.0):
        return y0 < top - TOUCH and y1 > bottom + TOUCH and _convex_overlap(load, poly)

    found: list[dict] = []
    cab_z = front - t["cab_length_m"]
    if hits(box(-half_w, half_w, cab_z, front), CAB_HEIGHT_M):
        found.append({"part": "cabine", "label": "na cabine do caminhão"})
    if hits(box(-half_w, half_w, rear, cab_z), CHASSIS_HEIGHT_M):
        found.append({"part": "caminhao", "label": "no caminhão"})
    half_spread = t["outrigger_spread_m"] / 2 + OUTRIGGER_HALF_WIDTH_M
    for from_front in (t["outrigger_front_from_front_m"], t["outrigger_rear_from_front_m"]):
        z = front - from_front
        if hits(box(-half_spread, half_spread, z - OUTRIGGER_HALF_WIDTH_M, z + OUTRIGGER_HALF_WIDTH_M),
                OUTRIGGER_HEIGHT_M):
            found.append({"part": "sapatas", "label": "nas sapatas (pés de apoio)"})
            break
    # no plano da lança a carga ocupa z de (raio - comp/2) a (raio + comp/2)
    sup = SUPERSTRUCTURE
    if (radius - hl < sup["z1"] - TOUCH and radius + hl > sup["z0"] + TOUCH and hw > 0
            and y0 < sup["y1"] - TOUCH and y1 > sup["y0"] + TOUCH):
        found.append({"part": "base_giratoria", "label": "na base giratória da lança"})
    if best and best.get("boom_tip") is not None and best.get("reason") != "altura":
        pivot = (0.0, model["geometry"]["pivot_height_m"])
        m = BOOM_HALF_THICKNESS_M
        rect = (radius - hl - m, radius + hl + m, y0 - m, y1 + m)
        if (_segment_hits_rect(pivot, best["boom_tip"], *rect)
                or (best["tip"] != best["boom_tip"] and _segment_hits_rect(best["boom_tip"], best["tip"], *rect))):
            found.append({"part": "lanca", "label": "na lança"})
    return found


def _join_pt(items: list[str]) -> str:
    return items[0] if len(items) == 1 else ", ".join(items[:-1]) + " e " + items[-1]


# ---------------------------------------------------------------- simulação

def simulate(model: dict, cfg: dict, s: Scene, with_map: bool = True) -> dict:
    radius = horizontal_radius(s)
    angle = slew_angle_deg(s)
    sector = find_sector(model, angle)
    hook_kg = cfg["hook_weight_kg"] if s.hook_weight_kg is None else s.hook_weight_kg
    effective = s.load_weight_kg + hook_kg + s.rigging_weight_kg
    required_hook = ((s.load_ground_elevation_m - s.crane_base_elevation_m)
                     + s.lift_height_m + s.load_height_m + s.rigging_height_m)

    best = None
    res: dict = {
        "radius_m": round(radius, 3),
        "slew_angle_deg": round(angle, 1),
        "sector_id": sector["id"] if sector else None,
        "sector_label": sector["label"] if sector else "Fora da área de giro",
        "load_kg": s.load_weight_kg,
        "hook_kg": hook_kg,
        "rigging_kg": s.rigging_weight_kg,
        "effective_load_kg": effective,
        "required_hook_height_m": round(required_hook, 2),
        "capacity_kg": None, "utilization": None, "margin_kg": None, "max_payload_kg": None,
        "boom_length_m": None, "boom_angle_deg": None, "tip_height_m": None,
        "hook_height_available_m": None, "table_ref": None, "geometry": None,
        "reasons": [], "notes": [],
        "thresholds": {"near": s.limit_near, "max": s.limit_max, "over": s.limit_over},
        "collisions": [],
    }

    boom_problem = boom_length_problem(cfg, s.boom_length_m)
    res["boom_length_m"] = cfg["boom"]["max_length_m"] if boom_is_fixed(cfg) else s.boom_length_m
    if sector is None:
        res["reasons"].append("A carga está fora da área de giro permitida para este guindaste.")
    if boom_problem:
        res["reasons"].append(boom_problem)
    if sector is not None and not boom_problem:
        best = evaluate(model, cfg, sector["id"], radius, required_hook, s.boom_mode, s.boom_length_m)
        _fill_geometry(res, model, cfg, best, radius)
        if best["feasible"]:
            cap = best["capacity_kg"]
            res["capacity_kg"] = cap
            res["utilization"] = round(effective / cap, 4)
            res["margin_kg"] = round(cap - effective, 1)
            res["max_payload_kg"] = round(cap - hook_kg - s.rigging_weight_kg, 1)
        else:
            res["reasons"].append(_reason_text(best, radius, required_hook, cfg))
        if distance_to_sector_edge(model, angle) < 5:
            res["notes"].append("A carga está perto da divisa entre áreas de trabalho: ao girar, "
                                "a capacidade pode mudar.")

    # colisão da carga com o próprio guindaste: a posição não é permitida
    best_geo = best if (sector is not None and not boom_problem) else None
    res["collisions"] = find_collisions(model, cfg, s, radius, angle, best_geo)
    if res["collisions"]:
        res["reasons"].insert(0, "Colisão: a carga encosta " + _join_pt([c["label"] for c in res["collisions"]])
                              + ". Esta posição não é permitida.")

    status = classify(res["utilization"], s.limit_near, s.limit_max, s.limit_over)
    if res["collisions"]:
        status = "blocked"
    res["status"] = status
    res["status_label"] = STATUS_LABELS[status]
    if cfg["hook_weight_note"] and "ESTIMADO" in cfg["hook_weight_note"] and s.hook_weight_kg is None:
        res["notes"].append(cfg["hook_weight_note"])
    if with_map:
        res["capacity_map"] = [] if boom_problem else capacity_map(model, cfg, s, effective, required_hook)
    return res


def _fill_geometry(res: dict, model: dict, cfg: dict, best: dict, radius: float) -> None:
    res["boom_length_m"] = best["boom_length_m"]
    if best.get("boom_angle_deg") is None:
        return
    res["boom_angle_deg"] = round(best["boom_angle_deg"], 1)
    res["tip_height_m"] = round(best["tip"][1], 2)
    res["hook_height_available_m"] = round(best["hook_available_m"], 2)
    res["table_ref"] = {
        "axis": cfg["tables"][res["sector_id"]]["axis"],
        "key": best.get("table_key"),
        "boom_column_m": best.get("table_column_m"),
        "parts_of_line": best.get("parts_of_line"),
    }
    res["geometry"] = {
        "pivot": [0.0, model["geometry"]["pivot_height_m"]],
        "boom_tip": [round(best["boom_tip"][0], 3), round(best["boom_tip"][1], 3)],
        "tip": [round(best["tip"][0], 3), round(best["tip"][1], 3)],
        "hook": [round(radius, 3), round(best["hook_available_m"], 3)],
    }


def _reason_text(best: dict, radius: float, required: float, cfg: dict) -> str:
    r = best["reason"]
    if r == "tabela_bloqueada":
        return ("A tabela de carga deste setor falhou na verificação de integridade (SHA-256 diferente do "
                "cadastro) e está bloqueada. Avise o administrador.")
    if r == "fora_alcance":
        return f"Raio de {radius:.2f} m é maior que o alcance da lança nesta configuração."
    if r == "raio_pequeno":
        return (f"Carga muito próxima do centro de giro: exigiria ângulo de lança acima do máximo "
                f"({cfg['boom']['max_angle_deg']}°).")
    if r == "sem_tabela":
        return (f"A tabela do fabricante não tem capacidade para raio de {radius:.2f} m "
                f"com esta configuração de lança.")
    if r == "altura":
        return (f"Altura insuficiente: o gancho alcança {best['hook_available_m']:.2f} m, "
                f"mas são necessários {required:.2f} m.")
    return "Configuração inviável."


def capacity_map(model: dict, cfg: dict, s: Scene, effective: float, required_hook: float,
                 step: float = 0.5) -> list[dict]:
    """Faixas de raio coloridas por setor (para os anéis no chão da cena 3D)."""
    jib = (cfg["jib"] or {}).get("length_m", 0.0)
    max_reach = cfg["boom"]["max_length_m"] + jib + step
    bands: list[dict] = []
    for sector in model["sectors"]:
        tbl = cfg["tables"].get(sector["id"])
        if tbl is None or tbl.get("blocked"):
            continue  # tabela bloqueada (integridade) => nenhuma faixa nesse setor
        current = None
        r = step
        while r <= max_reach + EPS:
            best = evaluate(model, cfg, sector["id"], r, required_hook, s.boom_mode, s.boom_length_m)
            cap = best["capacity_kg"] if best["feasible"] else None
            status = classify(effective / cap, s.limit_near, s.limit_max, s.limit_over) if cap else None
            if current and current["capacity_kg"] == cap and current["status"] == status:
                current["r_outer"] = round(r, 2)
            else:
                if current and current["status"]:
                    bands.append(current)
                current = {"sector_id": sector["id"], "ranges": sector["ranges"],
                           "r_inner": round(r - step, 2), "r_outer": round(r, 2),
                           "capacity_kg": cap, "status": status}
            r += step
        if current and current["status"]:
            bands.append(current)
    return bands
