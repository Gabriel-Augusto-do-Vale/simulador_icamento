from fastapi import HTTPException
from sqlalchemy.orm import Session

from .engine.calc import Scene, simulate
from .engine.charts import get_config
from .engine.registry import load_model
from .schemas import SceneIn


def to_engine_scene(scene: SceneIn) -> Scene:
    c, l, b = scene.crane, scene.load, scene.boom
    return Scene(
        crane_x=c.x, crane_z=c.z, crane_heading_deg=c.heading_deg,
        crane_base_elevation_m=c.base_elevation_m,
        load_x=l.x, load_z=l.z, load_weight_kg=l.weight_kg,
        rigging_weight_kg=l.rigging_weight_kg, hook_weight_kg=l.hook_weight_kg,
        load_height_m=l.height_m, load_ground_elevation_m=l.ground_elevation_m,
        lift_height_m=l.lift_height_m, rigging_height_m=l.rigging_height_m,
        boom_mode=b.mode, boom_length_m=b.length_m,
        load_width_m=l.width_m, load_length_m=l.length_m,
        limit_near=scene.limits.near_pct / 100, limit_max=scene.limits.max_pct / 100,
        limit_over=scene.limits.over_pct / 100,
    )


def resolve(db: Session, model_id: str, config_id: str) -> tuple[dict, dict]:
    """Carrega do banco o modelo e a configuração (com a conferência SHA-256 das tabelas)."""
    model = load_model(db, model_id)
    if not model:
        raise HTTPException(422, "Modelo de guindaste desconhecido.")
    cfg = get_config(model, config_id)
    if not cfg:
        raise HTTPException(422, "Configuração de lança desconhecida para este modelo.")
    return model, cfg


def run_simulation(db: Session, model_id: str, config_id: str, scene: SceneIn, with_map: bool = True) -> dict:
    model, cfg = resolve(db, model_id, config_id)
    return simulate(model, cfg, to_engine_scene(scene), with_map=with_map)


def summary(result: dict) -> dict:
    keys = ("status", "status_label", "utilization", "capacity_kg", "effective_load_kg", "radius_m",
            "sector_label", "boom_length_m", "collisions")
    return {k: result.get(k) for k in keys}
