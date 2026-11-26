"""Geração do relatório PDF (plano de içamento) com ReportLab."""
from __future__ import annotations

import base64
import io
from datetime import datetime
from zoneinfo import ZoneInfo

from reportlab.graphics.shapes import Drawing, Line, Polygon, Rect, String
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Image, KeepTogether, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

STATUS_COLORS = {"ok": "#16a34a", "near": "#ca8a04", "max": "#ea580c", "over": "#dc2626", "blocked": "#4b5563"}
PNG_MAGIC = b"\x89PNG\r\n\x1a\n"


def _fmt(v, unit="", dec=2):
    if v is None:
        return "—"
    if isinstance(v, float) and dec == 0:
        v = round(v)
    s = f"{v:,.{dec}f}" if isinstance(v, float) else f"{v:,}"
    s = s.replace(",", "X").replace(".", ",").replace("X", ".")
    return f"{s}{unit}" if unit == "°" else f"{s} {unit}".strip()


def _snapshot(data_url: str | None, width: float):
    if not data_url or not data_url.startswith("data:image/png;base64,"):
        return None
    try:
        raw = base64.b64decode(data_url.split(",", 1)[1], validate=True)
    except ValueError:
        return None
    if not raw.startswith(PNG_MAGIC) or len(raw) > 3_000_000:
        return None
    img = Image(io.BytesIO(raw))
    ratio = img.imageHeight / img.imageWidth
    img.drawWidth, img.drawHeight = width, width * ratio
    if img.drawHeight > 85 * mm:
        img.drawHeight, img.drawWidth = 85 * mm, 85 * mm / ratio
    return img


def _side_view(result: dict, scene, width: float, height: float = 70 * mm) -> Drawing:
    d = Drawing(width, height)
    g = result.get("geometry")
    radius = result["radius_m"]
    tip_h = result.get("tip_height_m") or 0
    need = result.get("required_hook_height_m") or 0
    max_x = max(radius, (g["tip"][0] if g else 0)) + 4
    max_y = max(tip_h, need, 5) + 3
    pad = 12
    sc = min((width - 2 * pad) / (max_x + 4), (height - 2 * pad) / max_y)
    ox, oy = pad + 4 * sc, pad

    def P(x, y):
        return ox + x * sc, oy + y * sc

    d.add(Line(pad, oy, width - pad, oy, strokeColor=colors.HexColor("#6b7280"), strokeWidth=1))
    for m in range(0, int(max_x) + 1, 5):  # régua de raio
        x, y = P(m, 0)
        d.add(Line(x, y, x, y - 3, strokeColor=colors.grey))
        d.add(String(x, y - 10, f"{m} m", fontSize=6, textAnchor="middle", fillColor=colors.grey))
    x0, y0 = P(-3.5, 0)
    x1, y1 = P(1.5, 1.2)
    d.add(Rect(x0, y0, x1 - x0, y1 - y0, fillColor=colors.HexColor("#9ca3af"), strokeColor=None))
    color = colors.HexColor(STATUS_COLORS[result["status"]])
    if g:
        px, py = P(*g["pivot"])
        bx, by = P(*g["boom_tip"])
        tx, ty = P(*g["tip"])
        d.add(Line(px, py, bx, by, strokeColor=colors.HexColor("#111827"), strokeWidth=3))
        if g["tip"] != g["boom_tip"]:
            d.add(Line(bx, by, tx, ty, strokeColor=colors.HexColor("#374151"), strokeWidth=2))
        hx, hy = P(*g["hook"])
        d.add(Line(tx, ty, hx, hy, strokeColor=colors.HexColor("#6b7280"), strokeWidth=0.8))
    lw = max(scene.load.length_m, 0.8)  # dimensão no sentido da lança
    lx0, ly0 = P(radius - lw / 2, scene.load.ground_elevation_m - scene.crane.base_elevation_m
                 + scene.load.lift_height_m)
    d.add(Rect(lx0, ly0, lw * sc, scene.load.height_m * sc, fillColor=color, strokeColor=colors.black,
               strokeWidth=0.5))
    nx, ny = P(radius, need)
    d.add(Polygon([nx - 4, ny, nx + 4, ny, nx, ny - 5], fillColor=colors.HexColor("#2563eb"), strokeColor=None))
    d.add(String(nx + 6, ny - 3, f"gancho necessário {_fmt(need, 'm')}", fontSize=6.5,
                 fillColor=colors.HexColor("#2563eb")))
    d.add(String(P(radius / 2, 0)[0], oy + 4, f"R = {_fmt(radius, 'm')}", fontSize=7, textAnchor="middle"))
    return d


def build_report(project, model: dict, cfg: dict, scene, result: dict, user, snapshot_png: str | None,
                 history_record=None) -> bytes:
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=15 * mm, rightMargin=15 * mm, topMargin=14 * mm,
                            bottomMargin=14 * mm, title=f"Plano de içamento – {project.name}",
                            author=user.name)
    ss = getSampleStyleSheet()
    h1 = ParagraphStyle("h1", parent=ss["Title"], fontSize=17, spaceAfter=2, alignment=0)
    h2 = ParagraphStyle("h2", parent=ss["Heading3"], spaceBefore=8, spaceAfter=4)
    small = ParagraphStyle("small", parent=ss["BodyText"], fontSize=8, leading=10, textColor=colors.HexColor("#4b5563"))
    body = ParagraphStyle("body", parent=ss["BodyText"], fontSize=9, leading=12)
    W = A4[0] - 30 * mm
    now = datetime.now(ZoneInfo("America/Sao_Paulo")).strftime("%d/%m/%Y %H:%M")
    color = colors.HexColor(STATUS_COLORS[result["status"]])
    util = result.get("utilization")

    story = [Paragraph("Plano de içamento — simulação", h1),
             Paragraph(f"<b>{_esc(project.name)}</b>", body), Spacer(1, 4)]
    info = [["Guindaste", f"{model['brand']} – {model['name']} ({model['manufacturer']})",
             "Configuração", cfg["label"]],
            ["Dono do projeto", project.owner.name, "Gerado por", f"{user.name} em {now}"]]
    t = Table(info, colWidths=[28 * mm, 62 * mm, 26 * mm, W - 116 * mm])
    t.setStyle(TableStyle([("FONTSIZE", (0, 0), (-1, -1), 8), ("TEXTCOLOR", (0, 0), (0, -1), colors.grey),
                           ("TEXTCOLOR", (2, 0), (2, -1), colors.grey), ("VALIGN", (0, 0), (-1, -1), "TOP")]))
    story += [t, Spacer(1, 6)]

    status_txt = result["status_label"].upper()
    util_txt = f"{_fmt(util * 100, dec=1)}% da capacidade" if util is not None else "sem capacidade válida"
    st = Table([[Paragraph(f"<font color='white' size=16><b>{status_txt}</b></font>",
                           ParagraphStyle("c", alignment=TA_CENTER, leading=20)),
                 Paragraph(f"<font color='white' size=12>{util_txt}</font>",
                           ParagraphStyle("c2", alignment=TA_CENTER, leading=15))]],
               colWidths=[W * 0.55, W * 0.45], rowHeights=[14 * mm])
    st.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), color), ("VALIGN", (0, 0), (-1, -1), "MIDDLE")]))
    story.append(st)
    for r in result["reasons"]:
        story.append(Paragraph(f"<font color='#dc2626'>• {_esc(r)}</font>", body))

    L = scene.load
    rows = [
        ["Carga (peso)", _fmt(L.weight_kg, "kg", 0), "Raio (centro de giro → carga)", _fmt(result["radius_m"], "m")],
        ["Gancho / moitão", _fmt(result["hook_kg"], "kg", 0), "Ângulo de giro / área",
         f"{_fmt(result['slew_angle_deg'], '°', 1)} – {result['sector_label']}"],
        ["Acessórios (lingas etc.)", _fmt(L.rigging_weight_kg, "kg", 0), "Comprimento da lança", _fmt(result["boom_length_m"], "m")],
        ["Carga efetiva", _fmt(result["effective_load_kg"], "kg", 0), "Ângulo da lança", _fmt(result["boom_angle_deg"], "°", 1)],
        ["Capacidade (tabela)", _fmt(result["capacity_kg"], "kg", 0), "Altura da ponta", _fmt(result["tip_height_m"], "m")],
        ["Margem", _fmt(result["margin_kg"], "kg", 0), "Gancho disponível / necessário",
         f"{_fmt(result['hook_height_available_m'], 'm')} / {_fmt(result['required_hook_height_m'], 'm')}"],
        ["Carga máx. nesta posição", _fmt(result["max_payload_kg"], "kg", 0), "Elevação da carga", _fmt(L.lift_height_m, "m")],
        ["Dimensões da carga (C × L × A)", f"{_fmt(L.length_m, dec=2)} × {_fmt(L.width_m, dec=2)} × {_fmt(L.height_m, 'm')}",
         "Relevo guindaste / carga", f"{_fmt(scene.crane.base_elevation_m, 'm')} / {_fmt(L.ground_elevation_m, 'm')}"],
    ]
    ref = result.get("table_ref")
    if ref:
        key = f"raio {_fmt(float(ref['key']), 'm')}" if ref["axis"] == "radius" else f"ângulo {ref['key']}°"
        col = f" · lança {_fmt(float(ref['boom_column_m']), 'm')}" if ref.get("boom_column_m") else ""
        rows.append(["Linha da tabela", f"{key}{col}", "Cabos no moitão", str(ref.get("parts_of_line") or "—")])
    story.append(Paragraph("Resultados", h2))
    cell = ParagraphStyle("cell", fontName="Helvetica-Bold", fontSize=8.5, leading=10)
    rows = [[r[0], Paragraph(_esc(r[1]), cell), r[2], Paragraph(_esc(r[3]), cell)] for r in rows]
    t = Table(rows, colWidths=[36 * mm, 42 * mm, 46 * mm, W - 124 * mm])
    t.setStyle(TableStyle([
        ("FONTSIZE", (0, 0), (-1, -1), 8.5), ("TEXTCOLOR", (0, 0), (0, -1), colors.HexColor("#4b5563")),
        ("TEXTCOLOR", (2, 0), (2, -1), colors.HexColor("#4b5563")), ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("ROWBACKGROUNDS", (0, 0), (-1, -1), [colors.white, colors.HexColor("#f3f4f6")]),
        ("GRID", (0, 0), (-1, -1), 0.25, colors.HexColor("#e5e7eb"))]))
    story.append(t)

    th = result["thresholds"]
    pn, pm, po = (_fmt(th[k] * 100, dec=0 if float(th[k] * 100).is_integer() else 1) for k in ("near", "max", "over"))
    story.append(Paragraph(
        f"Limites de situação deste projeto: Ok abaixo de {pn}% · Próximo do limite de {pn}% a {pm}% · "
        f"No limite máximo de {pm}% a {po}% · Ultrapassou acima de {po}% da capacidade da tabela.", small))

    story.append(Paragraph("Vista lateral (no plano da lança)", h2))
    story.append(_side_view(result, scene, W))
    img = _snapshot(snapshot_png, W)
    if img:
        story.append(KeepTogether([Paragraph("Cena 3D", h2), img]))

    notes = list(result["notes"]) + list(model.get("chart_notes", []))
    story.append(Paragraph("Observações", h2))
    for n in notes:
        story.append(Paragraph(f"• {_esc(n)}", small))
    story.append(Paragraph(f"Fonte da tabela: {_esc(model.get('source', ''))}", small))
    table = (cfg.get("tables") or {}).get(result.get("sector_id") or "")
    if table and table.get("sha256"):
        story.append(Paragraph(f"Integridade da tabela usada: SHA-256 {table['sha256']} "
                               f"({'conferido' if table.get('integrity_ok') else 'DIVERGENTE — tabela bloqueada'}).", small))
    if history_record is not None:
        story.append(Paragraph(f"Registro nº {history_record.seq} do histórico de simulações · hash "
                               f"{history_record.record_hash} · assinado digitalmente (Ed25519).", small))
    if project.description:
        story.append(Paragraph(f"<b>Descrição do projeto:</b> {_esc(project.description)}", small))
    story += [Spacer(1, 6), Paragraph(
        "<b>Aviso:</b> esta simulação é uma ferramenta de apoio baseada nas tabelas de carga do fabricante e "
        "não substitui o plano de rigging elaborado e assinado por profissional habilitado, a inspeção do "
        "equipamento, a verificação do solo/patolamento e as condições reais de vento e operação.", small)]
    doc.build(story)
    return buf.getvalue()


def _esc(s: str) -> str:
    return (s or "").replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
