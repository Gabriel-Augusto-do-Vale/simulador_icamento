from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import current_user
from ..engine.registry import list_models, load_model
from ..schemas import SimulateIn
from ..services import run_simulation

router = APIRouter(prefix="/api", tags=["guindastes"], dependencies=[Depends(current_user)])


@router.get("/cranes")
def list_cranes(db: Session = Depends(get_db)):
    return [{
        "id": m["id"], "brand": m["brand"], "name": m["name"], "manufacturer": m["manufacturer"],
        "description": m["description"],
        "configurations": [{"id": c["id"], "label": c["label"], "kind": c["kind"]} for c in m["configurations"]],
    } for m in list_models(db)]


@router.get("/cranes/{model_id}")
def crane_detail(model_id: str, db: Session = Depends(get_db)):
    m = load_model(db, model_id)  # confere o SHA-256 de cada tabela
    if not m:
        raise HTTPException(404, "Modelo não encontrado.")
    return m


@router.post("/simulate")
def simulate(data: SimulateIn, db: Session = Depends(get_db)):
    return run_simulation(db, data.crane_model_id, data.config_id, data.scene, with_map=data.include_map)
