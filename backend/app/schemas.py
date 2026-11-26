import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, model_validator


class ORM(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# ---------- auth / usuários
class LoginIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class UserOut(ORM):
    id: uuid.UUID
    email: str
    name: str
    role: str
    is_active: bool
    must_change_password: bool
    created_at: datetime
    last_login_at: datetime | None = None


class UserBrief(ORM):
    id: uuid.UUID
    email: str
    name: str


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int
    user: UserOut


class ChangePasswordIn(BaseModel):
    current_password: str = Field(max_length=128)
    new_password: str = Field(max_length=128)


class UserCreateIn(BaseModel):
    email: EmailStr
    name: str = Field(min_length=2, max_length=120)
    role: Literal["admin", "user"] = "user"
    temporary_password: str = Field(max_length=128)


class UserUpdateIn(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    role: Literal["admin", "user"] | None = None
    is_active: bool | None = None


class ResetPasswordIn(BaseModel):
    temporary_password: str = Field(max_length=128)


# ---------- cena / simulação
class CraneIn(BaseModel):
    x: float = Field(0, ge=-500, le=500)
    z: float = Field(0, ge=-500, le=500)
    heading_deg: float = Field(0, ge=-360, le=360)
    base_elevation_m: float = Field(0, ge=-50, le=100)


class LoadIn(BaseModel):
    x: float = Field(0, ge=-500, le=500)
    z: float = Field(8, ge=-500, le=500)
    weight_kg: float = Field(1000, gt=0, le=200000)
    rigging_weight_kg: float = Field(0, ge=0, le=20000)
    hook_weight_kg: float | None = Field(None, ge=0, le=5000)
    height_m: float = Field(1, gt=0, le=50)
    width_m: float = Field(1.5, gt=0, le=50)
    length_m: float = Field(2, gt=0, le=50)
    ground_elevation_m: float = Field(0, ge=-50, le=100)
    lift_height_m: float = Field(3, ge=0, le=100)
    rigging_height_m: float = Field(2, ge=0, le=30)
    name: str = Field("Carga", max_length=80)


class BoomIn(BaseModel):
    mode: Literal["auto", "manual"] = "auto"
    length_m: float | None = Field(None, gt=0, le=100)


class LimitsIn(BaseModel):
    """Percentuais de utilização que separam as situações, definidos em cada projeto."""
    near_pct: float = Field(75, ge=1, le=100)    # Ok abaixo disso
    max_pct: float = Field(90, ge=1, le=100)     # Próximo do limite abaixo disso
    over_pct: float = Field(100, ge=1, le=100)   # No limite máximo até aqui; acima = ultrapassou

    @model_validator(mode="after")
    def _ordered(self):
        if not (self.near_pct < self.max_pct < self.over_pct):
            raise ValueError("Os limites devem ser crescentes: Ok < Próximo do limite < No limite máximo "
                             "(no máximo 100%).")
        return self


class SceneIn(BaseModel):
    crane: CraneIn = CraneIn()
    load: LoadIn = LoadIn()
    boom: BoomIn = BoomIn()
    limits: LimitsIn = LimitsIn()


class SimulateIn(BaseModel):
    crane_model_id: str = Field(max_length=40)
    config_id: str = Field(max_length=40)
    scene: SceneIn
    include_map: bool = True


# ---------- projetos
class ProjectCreateIn(BaseModel):
    name: str = Field(min_length=1, max_length=150)
    description: str = Field("", max_length=5000)
    crane_model_id: str = Field(max_length=40)
    config_id: str = Field("principal", max_length=40)
    scene: SceneIn = SceneIn()


class ProjectUpdateIn(BaseModel):
    version: int  # versão que o cliente abriu; se outra pessoa salvou antes => 409
    name: str | None = Field(None, min_length=1, max_length=150)
    description: str | None = Field(None, max_length=5000)
    crane_model_id: str | None = Field(None, max_length=40)
    config_id: str | None = Field(None, max_length=40)
    scene: SceneIn | None = None


class ShareIn(BaseModel):
    email: EmailStr
    permission: Literal["view", "edit"] = "view"


class ShareUpdateIn(BaseModel):
    permission: Literal["view", "edit"]


class ShareOut(ORM):
    user: UserBrief
    permission: str
    created_at: datetime


class ProjectListItem(BaseModel):
    id: uuid.UUID
    name: str
    description: str
    crane_model_id: str
    config_id: str
    owner: UserBrief
    my_permission: Literal["owner", "edit", "view"]
    result_summary: dict | None
    shared_count: int
    updated_at: datetime
    updated_by: UserBrief | None


class ProjectOut(ProjectListItem):
    scene: SceneIn
    version: int
    created_at: datetime


class ReportIn(BaseModel):
    snapshot_png: str | None = Field(None, max_length=4_000_000)  # data URL da cena 3D
