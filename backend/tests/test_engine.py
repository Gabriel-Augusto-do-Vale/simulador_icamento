import pytest

from app.engine.calc import Scene, classify, simulate
from app.engine.charts import get_config, load_models

M = load_models()
MD, TM = M["md300l"], M["tm130"]


def run(model, cfg, **kw):
    return simulate(model, get_config(model, cfg), Scene(**kw), with_map=False)


@pytest.mark.parametrize("u,expected", [(0.5, "ok"), (0.7499, "ok"), (0.75, "near"), (0.8999, "near"),
                                        (0.9, "max"), (1.0, "max"), (1.0001, "over"), (None, "blocked")])
def test_classify(u, expected):
    assert classify(u) == expected


def test_md_lateral_basic_and_hook_added():
    r = run(MD, "principal", load_x=8, load_z=0, load_weight_kg=7000, lift_height_m=3, boom_length_m=10.5)
    assert r["sector_id"] == "lateral_traseira"
    assert r["capacity_kg"] == 11300           # 8,0 m / lança 10,5 m
    assert r["effective_load_kg"] == 7000 + 235
    assert r["status"] == "ok"


def test_radius_rounds_up_to_next_row():
    r = run(MD, "principal", load_x=0, load_z=6.2, load_weight_kg=1000, boom_mode="manual", boom_length_m=14.1)
    assert r["sector_id"] == "frontal"
    assert r["table_ref"]["key"] == 7 and r["capacity_kg"] == 11500


def test_intermediate_boom_uses_next_longer_column():
    r = run(MD, "principal", load_x=0, load_z=6.0, load_weight_kg=1000, boom_mode="manual", boom_length_m=15)
    assert r["table_ref"]["boom_column_m"] == 17.7 and r["capacity_kg"] == 13000


def test_blank_cell_is_blocked():
    r = run(MD, "principal", load_x=0, load_z=10, load_weight_kg=500, boom_mode="manual", boom_length_m=10.5)
    assert r["status"] == "blocked" and r["capacity_kg"] is None


def test_boom_length_is_required_and_never_chosen_by_system():
    r = run(MD, "principal", load_x=9, load_z=0, load_weight_kg=5000, lift_height_m=2)
    assert r["status"] == "blocked" and r["capacity_kg"] is None
    assert "Informe o comprimento da lança" in r["reasons"][0]


def test_boom_length_out_of_range_is_not_adjusted():
    r = run(MD, "principal", load_x=9, load_z=0, load_weight_kg=5000, boom_length_m=40)
    assert r["status"] == "blocked" and "fora da faixa" in r["reasons"][0]
    assert r["boom_length_m"] == 40


def test_operator_boom_length_is_used_exactly():
    r = run(TM, "principal", load_x=0, load_z=-8, load_weight_kg=1000, boom_length_m=11.3)
    assert r["boom_length_m"] == 11.3
    r = run(MD, "principal", load_x=9, load_z=0, load_weight_kg=5000, lift_height_m=2, boom_length_m=14.1)
    assert r["boom_length_m"] == 14.1 and r["capacity_kg"] == 8650


def test_tm_work_area_and_zones():
    front = run(TM, "principal", load_x=0, load_z=8, load_weight_kg=1000)
    assert front["status"] == "blocked" and front["sector_id"] is None
    z1 = run(TM, "principal", load_x=1, load_z=-8, load_weight_kg=1000, boom_length_m=10)   # ~173° => zona I
    z2 = run(TM, "principal", load_x=6, load_z=-6, load_weight_kg=1000, boom_length_m=10)   # 135° => zona II
    assert z1["sector_id"] == "zona_1" and z2["sector_id"] == "zona_2"
    assert z2["radius_m"] == pytest.approx(8.485, abs=1e-3)
    assert z2["capacity_kg"] == 6100          # 8,49 m => próxima linha: 9 m


def test_tm_zone1_value_and_near_limit():
    r = run(TM, "principal", load_x=0, load_z=-8, load_weight_kg=12000, boom_length_m=10)
    assert r["capacity_kg"] == 16000 and r["status"] == "near"


def test_tm_jib_angle_takes_lower_neighbour():
    # força ângulo ~37° na zona II e confere o valor conservador (35° = 2550)
    import math
    L = 12.4 + 5.1
    radius = L * math.cos(math.radians(37))
    r = run(TM, "jib", load_x=radius * math.sin(math.radians(135)), load_z=radius * math.cos(math.radians(135)),
            load_weight_kg=500, lift_height_m=0)
    assert r["sector_id"] == "zona_2"
    assert abs(r["boom_angle_deg"] - 37) < 0.2 and r["capacity_kg"] == 2550


def test_height_insufficient():
    r = run(TM, "principal", load_x=0, load_z=-8, load_weight_kg=500, lift_height_m=30, boom_length_m=12.4)
    assert r["status"] == "blocked" and "Altura insuficiente" in r["reasons"][0]


def test_out_of_reach():
    r = run(MD, "principal", load_x=0, load_z=40, load_weight_kg=100, boom_length_m=32.1)
    assert r["status"] == "blocked"


def test_capacity_map_has_bands():
    r = simulate(MD, get_config(MD, "principal"), Scene(load_weight_kg=5000, boom_length_m=21.3))
    assert r["capacity_map"] and {b["status"] for b in r["capacity_map"]} >= {"ok", "over"}


# ---------------------------------------------------------------- colisão

def parts(r):
    return {c["part"] for c in r["collisions"]}


def test_no_collision_in_normal_position():
    r = run(MD, "principal", load_x=8, load_z=0, load_weight_kg=7000, boom_length_m=10.5)
    assert r["collisions"] == [] and r["status"] == "ok"


def test_collision_with_truck_blocks_position():
    # 4 m à frente do centro de giro da MD = em cima da carroceria
    r = run(MD, "principal", load_x=0, load_z=4, load_weight_kg=1000, boom_length_m=10.5)
    assert "caminhao" in parts(r) and r["status"] == "blocked"
    assert r["reasons"][0].startswith("Colisão") and "não é permitida" in r["reasons"][0]
    assert r["capacity_kg"] is not None      # os números continuam disponíveis para consulta


def test_collision_with_cab_and_outriggers():
    cab = run(MD, "principal", load_x=0, load_z=7.5, load_weight_kg=1000, boom_length_m=14.1)
    assert "cabine" in parts(cab)
    # sapata traseira da MD: 3,5 m atrás do centro de giro, 3,25 m para cada lado
    pad = run(MD, "principal", load_x=3.2, load_z=-3.5, load_weight_kg=1000, boom_length_m=10.5)
    assert "sapatas" in parts(pad) and pad["status"] == "blocked"


def test_load_resting_on_truck_deck_is_not_a_collision():
    r = run(MD, "principal", load_x=0, load_z=4, load_weight_kg=1000, boom_length_m=10.5,
            load_ground_elevation_m=1.4)
    assert "caminhao" not in parts(r)


def test_collision_with_boom_for_tall_long_load():
    # carga comprida e alta sob a lança baixa: o canto de cima encosta na lança
    r = run(MD, "principal", load_x=12, load_z=0, load_weight_kg=500, boom_length_m=14.1,
            load_length_m=10, load_height_m=5.5, lift_height_m=0.2, rigging_height_m=0.5)
    assert "lanca" in parts(r) and r["status"] == "blocked"


# ---------------------------------------------------------------- limites por projeto

def test_custom_limits_change_status():
    kw = dict(load_x=0, load_z=-8, load_weight_kg=12000, boom_length_m=10)     # 75,9% da tabela
    assert run(TM, "principal", **kw)["status"] == "near"
    r = run(TM, "principal", **kw, limit_near=0.80, limit_max=0.95)
    assert r["status"] == "ok" and r["thresholds"] == {"near": 0.80, "max": 0.95, "over": 1.0}
    assert run(TM, "principal", **kw, limit_near=0.5, limit_max=0.6, limit_over=0.7)["status"] == "over"
