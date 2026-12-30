from __future__ import annotations

import math
import re
import unicodedata
from copy import deepcopy

from ._asset_contract import (
    CHART_APPEARANCE_BOUNDS, CHART_ELEMENT_BOUNDS, CHART_ELEMENT_COLORS, CHART_ELEMENT_FLAGS,
    CHART_ELEMENT_ID_PATTERN, CHART_ELEMENT_LIMIT, CHART_KINDS, CHART_LAYOUT_BOUNDS, CHART_LINE_STYLES,
    CHART_THEMES, CHART_TICK_FLAGS, CHART_GLASS_FINISHES, DETAILED_CHART_VERSION, ENGRAVED_CHART_KINDS, GLASS_CHART_THEMES,
)
from ._profile import (
    AssetImportRequired, array, boolean, bounded_fields, choices, fields, frame, identifier, native_name,
    number, rgba, string,
)

APPEARANCE_FIELDS = (*CHART_APPEARANCE_BOUNDS, *CHART_TICK_FLAGS, "glassFinish", "elementStyles")
_ELEMENT_FIELDS = " ".join((*CHART_ELEMENT_COLORS, *CHART_ELEMENT_FLAGS, *CHART_ELEMENT_BOUNDS, "lineStyle"))
_ELEMENT_ID = re.compile(CHART_ELEMENT_ID_PATTERN)

_CELL_OPTIONS = {
    "alignment": ("leading", "center", "trailing"),
    "format": ("general", "integer", "decimal", "percent", "currency"),
}
_DESIGN_OPTIONS = {
    **_CELL_OPTIONS,
    "kind": CHART_KINDS, "previousChart": CHART_KINDS,
    "stack": ("grouped", "stacked", "percent"),
    "motion": ("none", "grow", "categories", "series", "sweep"),
    "legendPosition": ("top", "bottom", "leading", "trailing"),
    "curve": ("none", "straight", "smooth"),
    "pieSplit": ("none", "pie", "bar"),
    "theme": (*CHART_THEMES, None),
    "glassFinish": (*CHART_GLASS_FINISHES, None),
}
_DESIGN_FLAGS = """
    interactive showTitle showLegend showLabels grid showAxis points fillRadar depth wireframe contour
    explode showTotal volume transparentBackground fillHeader firstRowHeader firstColumnHeader banded borders pairedX
"""


def effective_glass_finish(design: dict) -> str:
    if not isinstance(design, dict) or "kind" not in design:
        raise ValueError("Expected a chart design with a kind")
    choices(design, {key: _DESIGN_OPTIONS[key] for key in ("kind", "theme", "glassFinish")})
    if design.get("glassFinish") is not None:
        return design["glassFinish"]
    if design.get("theme") in GLASS_CHART_THEMES and design["kind"] in ENGRAVED_CHART_KINDS:
        return "engraved"
    return "segmented"


def _indexed(mapping: dict, limit: int):
    if not isinstance(mapping, dict):
        raise ValueError("Expected a worksheet index map")
    for key, value in mapping.items():
        if not isinstance(key, str) or not re.fullmatch(r"0|[1-9][0-9]{0,4}", key) or int(key) >= limit:
            raise ValueError("Invalid worksheet index")
        yield int(key), value


def _element_styles(styles: dict) -> None:
    if not isinstance(styles, dict) or len(styles) > CHART_ELEMENT_LIMIT:
        raise ValueError(f"elementStyles: expected at most {CHART_ELEMENT_LIMIT} entries")
    for key, style in styles.items():
        if not isinstance(key, str) or not _ELEMENT_ID.fullmatch(key):
            raise ValueError("Invalid chart element ID")
        fields(style, "chart element style", "", _ELEMENT_FIELDS)
        if not style:
            raise ValueError("Expected a non-empty chart element style")
        bounded_fields(style, CHART_ELEMENT_BOUNDS)
        for name in CHART_ELEMENT_COLORS:
            if name in style:
                rgba(style[name], name)
        for name in CHART_ELEMENT_FLAGS:
            if name in style:
                boolean(style[name], name)
        choices(style, {"lineStyle": CHART_LINE_STYLES})


def _design(design: dict) -> None:
    fields(design, "design", _DESIGN_FLAGS + """
        kind stack motion duration curve pieSplit hole lineWidth gap bins xTitle yTitle format decimals fontSize
        fontName colors plots secondary alignment borderWidth selectedSeries
    """, "previousChart chartTitleVisible playbackInterval legendPosition minimum maximum theme foreground "
         "background borderColor " + " ".join((*CHART_LAYOUT_BOUNDS, *APPEARANCE_FIELDS)))
    choices(design, _DESIGN_OPTIONS)
    for key in _DESIGN_FLAGS.split():
        boolean(design[key], key)
    boolean(design.get("chartTitleVisible", False), "chartTitleVisible")
    for field, (minimum, maximum) in {**CHART_LAYOUT_BOUNDS, **CHART_APPEARANCE_BOUNDS}.items():
        if design.get(field) is not None:
            number(design[field], field, minimum, maximum)
    for name in CHART_TICK_FLAGS:
        if design.get(name) is not None:
            boolean(design[name], name)
    if design.get("elementStyles") is not None:
        _element_styles(design["elementStyles"])
    bounded_fields(design, {
        "duration": (0.1, 12), "playbackInterval": (0.25, 10), "hole": (0.1, 0.92),
        "lineWidth": (0.5, 15), "gap": (0, 0.85), "fontSize": (6, 100), "borderWidth": (0, 12),
        "minimum": (-1e15, 1e15), "maximum": (-1e15, 1e15),
    })
    if design.get("minimum", -math.inf) >= design.get("maximum", math.inf):
        raise ValueError("Invalid chart range")
    for key, maximum in (("bins", 100), ("decimals", 8), ("selectedSeries", 63)):
        number(design[key], key, 0, maximum, integer=True)
    for key in ("xTitle", "yTitle", "fontName"):
        string(design[key], key, 256, empty=True)
    array(design["colors"], "colors", 0, 128)
    for color in design["colors"]:
        rgba(color, "chart color")
    for key in ("foreground", "background", "borderColor"):
        if key in design:
            rgba(design[key], key)
    array(design["secondary"], "secondary", 0, 64)
    for index in design["secondary"]:
        number(index, "secondary", 0, 63, integer=True)
    for _, plot in _indexed(design["plots"], 64):
        if plot not in ("column", "line", "area"):
            raise ValueError("Invalid worksheet plot")


def set_element_style(design: dict, style: dict | None, element_id: str) -> dict:
    _design(design)
    if not isinstance(element_id, str) or not _ELEMENT_ID.fullmatch(element_id):
        raise ValueError("Invalid chart element ID")
    styles = dict(design.get("elementStyles") or {})
    if style is None or (isinstance(style, dict) and not style):
        styles.pop(element_id, None)
    else:
        styles[element_id] = deepcopy(style)
        _element_styles(styles)
    if styles:
        design["elementStyles"] = styles
    else:
        design.pop("elementStyles", None)
    return design


def _worksheet(data: dict) -> None:
    string(data["title"], "title", 512, empty=True)
    string(data["unit"], "unit", 128, empty=True)
    sheet = data["worksheet"]
    fields(sheet, "worksheet", "cells design styles spans columnWidths rowHeights categoryColumn plottedColumns")
    _design(sheet["design"])
    cells = sheet["cells"]
    array(cells, "cells", 1, 1001)
    array(cells[0], "row", 1, 64)
    rows, columns = len(cells), len(cells[0])
    if rows * columns > 16384:
        raise ValueError("Worksheet exceeds 16384 cells")
    total_bytes = 0
    for row in cells:
        array(row, "row", columns, columns)
        for value in row:
            string(value, "cell", 8192, empty=True)
            total_bytes += len(value.encode())
        if total_bytes > 2 * 1024 * 1024:
            raise ValueError("Worksheet cells exceed 2 MiB")
    number(sheet["categoryColumn"], "categoryColumn", 0, columns - 1, integer=True)
    array(sheet["plottedColumns"], "plottedColumns", 0, 63)
    selected = {sheet["categoryColumn"]}
    for column in sheet["plottedColumns"]:
        number(column, "plotted column", 0, columns - 1, integer=True)
        if column in selected:
            raise ValueError("Repeated worksheet column")
        selected.add(column)
    for key, limit in (("rowHeights", rows), ("columnWidths", columns)):
        for _, value in _indexed(sheet[key], limit):
            number(value, key, 2, 5000)
    for position, style in _indexed(sheet["styles"], rows * 64):
        if position % 64 >= columns:
            raise ValueError("Cell style outside worksheet")
        fields(style, "cell style", "", "fill ink bold italic alignment fontSize format")
        choices(style, _CELL_OPTIONS)
        number(style.get("fontSize", 12), "fontSize", 2, 256)
        for key in ("bold", "italic"):
            boolean(style.get(key, False), key)
        for key in ("fill", "ink"):
            if key in style:
                rgba(style[key], key)
    array(sheet["spans"], "spans", 0, 8192)
    occupied = set()
    for span in sheet["spans"]:
        fields(span, "span", "row column rows columns")
        for key, limit in (("row", rows), ("column", columns)):
            number(span[key], key, 0, limit - 1, integer=True)
            number(span[key + "s"], key + "s", 1, limit - span[key], integer=True)
        for row in range(int(span["row"]), int(span["row"] + span["rows"])):
            for column in range(int(span["column"]), int(span["column"] + span["columns"])):
                if (row, column) in occupied:
                    raise ValueError("Overlapping cell spans")
                occupied.add((row, column))
    array(data["categories"], "categories", 0, 1001)
    array(data["series"], "series", 0, 63)
    for entry in data["series"]:
        fields(entry, "series", "name column values", "x sizes missing")
        number(entry["column"], "column", 0, 63, integer=True)
        for key in ("values", "x", "sizes", "missing"):
            values = entry.get(key, [])
            array(values, key, 0, 1001)
            for value in values:
                number(value, key, -1e15, 1e15)
    categories, series = _chart_cache(sheet)
    if categories != data["categories"] or series != data["series"]:
        raise ValueError("Chart categories and series must match the worksheet")


def _numeric(raw: str):
    value = raw.strip()
    if value in ("", "—", "–"):
        return None
    percent = value.endswith(("%", "％"))
    if percent:
        value = value[:-1]
    if value.startswith("(") and value.endswith(")"):
        value = "-" + value[1:-1]
    value = re.sub(r"^[¥￥$€£]", "", value.replace("−", "-")).strip()
    if "," in value:
        if not re.fullmatch(r"[+-]?[0-9]+(,[0-9]{3})+(\.[0-9]*)?", value):
            return math.nan
        value = value.replace(",", "")
    if not re.fullmatch(r"[+-]?(?:[0-9]+\.?[0-9]*|\.[0-9]+)(?:[eE][+-]?[0-9]+)?", value):
        return math.nan
    amount = float(value)
    if abs(amount) > 1e15:
        return math.nan
    return amount / 100 if percent else amount


def _chart_cache(sheet: dict) -> tuple[list, list]:
    design, cells = sheet["design"], sheet["cells"]
    kind = design["kind"]
    if kind == "table":
        return [], []
    rows = cells[1:] if design["firstRowHeader"] else cells
    width = len(cells[0])
    category = int(sheet["categoryColumn"])
    hierarchy = kind in ("treemap", "sunburst")
    positive = hierarchy or kind in ("pie", "doughnut", "funnel", "pareto", "radialGauge", "rose")
    uses_x = kind in ("bubble", "scatter")
    bubble = kind == "bubble"
    paired = design["pairedX"]
    numbers = [[_numeric(value) for value in row] for row in rows]
    columns = [int(column) for column in sheet["plottedColumns"]]
    if uses_x and paired:
        columns = list(range(1, width, 3 if bubble else 2))
    elif not columns:
        for index in range(width):
            if index == category and width != 1:
                continue
            if any(row[index] is not None and math.isfinite(row[index]) for row in numbers):
                columns.append(index)
    if hierarchy:
        columns = columns[-1:]
    if not columns or (hierarchy and not columns[0]) or (kind == "radar" and len(rows) < 3):
        raise ValueError("Invalid worksheet selection")
    categories = []
    for offset, row in enumerate(rows):
        if hierarchy:
            categories.append(" / ".join(filter(None, row[:columns[0]])))
        else:
            categories.append(str(offset + 1) if width == 1 or not row[category] else row[category])
    series = []
    for index, column in enumerate(columns):
        if bubble and not paired and index % 2:
            continue
        size_index = column + 1
        if not paired:
            size_index = columns[index + 1] if index + 1 < len(columns) else width
        if bubble and size_index >= width:
            raise ValueError("Missing bubble size column")
        label = cells[0][column].strip() if design["firstRowHeader"] else ""
        prefix = chr(64 + column // 26) if column >= 26 else ""
        entry = {"name": label or prefix + chr(65 + column % 26), "column": column, "values": []}
        missing = []
        for row_index, row in enumerate(numbers):
            point = {"values": row[column]}
            if uses_x:
                point["x"] = row_index + 1 if width == 1 else row[column - 1 if paired else category]
            if bubble:
                point["sizes"] = row[size_index]
            if None in point.values():
                missing.append(row_index)
            for key, value in point.items():
                nonnegative = key == "sizes" or (key == "values" and positive)
                if value is not None and (not math.isfinite(value) or (nonnegative and value < 0)):
                    raise ValueError("Invalid worksheet number")
                entry.setdefault(key, []).append(value if value is not None else 0)
        if len(missing) == len(rows):
            continue
        if missing:
            entry["missing"] = missing
        series.append(entry)
    if not series:
        raise ValueError("Expected plotted worksheet data")
    if kind == "stock":
        incomplete = {index for entry in series for index in entry.get("missing", [])}
        if not 3 <= len(series) <= 5 or len(series) != len(columns) or len(incomplete) == len(rows):
            raise ValueError("Invalid stock series")
    if kind == "surface" and (len(series) < 2 or len(rows) < 2 or any("missing" in entry for entry in series)):
        raise ValueError("Invalid surface series")
    active = series[min(int(design["selectedSeries"]), len(series) - 1)]
    if positive and not any(active["values"]):
        raise ValueError("Selected series requires a positive value")
    return categories, series


def set_cells(data: dict, changes: list[dict]) -> None:
    sheet = data["worksheet"]
    cells = sheet["cells"]
    array(changes, "changes", 1, len(cells) * len(cells[0]))
    visited = set()
    for change in changes:
        fields(change, "cell change", "row column value")
        number(change["row"], "row", 0, len(cells) - 1, integer=True)
        number(change["column"], "column", 0, len(cells[0]) - 1, integer=True)
        string(change["value"], "cell", 8192, empty=True)
        row, column = int(change["row"]), int(change["column"])
        if (row, column) in visited:
            raise ValueError(f"Duplicate cell [{row}, {column}]")
        visited.add((row, column))
        cells[row][column] = change["value"]
    data["categories"], data["series"] = _chart_cache(sheet)


def normalize(data: dict, *, legacy: bool = False) -> dict:
    fields(data, "chartData", "title categories series", "unit palette worksheet")
    data = {"unit": "", **data}
    if "palette" in data:
        palette = data["palette"]
        fields(palette, "palette", "surface foreground series")
        array(palette["series"], "palette.series", 4, 4)
        for color in [palette["surface"], palette["foreground"], *palette["series"]]:
            rgba(color, "palette color")
            if color["opacity"] != 1:
                raise ValueError("Chart palette colors must be opaque")
    if "worksheet" in data:
        _worksheet(data)
        design = data["worksheet"]["design"]
        if legacy and (design.get("theme") in GLASS_CHART_THEMES or any(key in design for key in APPEARANCE_FIELDS)):
            raise ValueError("Detailed chart appearance requires schemaVersion 0.3")
        return data
    native_name(data["title"], "title", 128)
    native_name(data["unit"], "unit", 24, optional=True)
    categories = data["categories"]
    series = data["series"]
    array(categories, "categories", 2, 8)
    array(series, "series", 1, 4)
    for entry in series:
        fields(entry, "series", "name values")
        array(entry["values"], "values", len(categories), len(categories))
        for value in entry["values"]:
            number(value, "value", 0, 1_000_000_000)
    for names in (categories, [entry["name"] for entry in series]):
        for name in names:
            native_name(name, "chart name", 48)
        if len({unicodedata.normalize("NFC", name) for name in names}) != len(names):
            raise ValueError("Duplicate category or series name")
    return data


def chart_item(item: dict) -> int:
    fields(item, "chartItem", "id matchID data x y width height", "rotationDegrees keepsOriginalPalette")
    identifier(item["id"], "chartItem.id")
    identifier(item["matchID"], "chartItem.matchID")
    data = normalize(item["data"])
    if "unit" not in item["data"]:
        raise ValueError("chartItem.data: missing unit")
    if "keepsOriginalPalette" in item:
        boolean(item["keepsOriginalPalette"], "keepsOriginalPalette")
    frame(item, minimum=(24, 18) if "worksheet" in data else (320, 220))
    if "worksheet" in data:
        design = data["worksheet"]["design"]
        if design.get("theme") in GLASS_CHART_THEMES or any(design.get(key) is not None for key in APPEARANCE_FIELDS):
            return DETAILED_CHART_VERSION
        return 169
    return 39 if "palette" in data or "keepsOriginalPalette" in item else 21


def _table(cells: list) -> str:
    header = ",".join(cells[0]).partition("\n")[0]
    separator = ","
    if "\t" in header:
        separator = "\t"
    elif ";" in header and "," not in header:
        separator = ";"

    def escape(cell: str) -> str:
        if "\r" in cell:
            raise AssetImportRequired("chartData.worksheet.cells", "Carriage returns in cells require .sldasset import")
        if any(character in cell for character in (separator, '"', "\n", "\ufeff")):
            return '"' + cell.replace('"', '""') + '"'
        return cell

    lines = [separator.join(escape(cell) for cell in row) for row in cells]
    table = "\n".join(lines) + ("\n" if not lines[-1] else "")
    if len(table) > 65536:
        raise AssetImportRequired("chartData.worksheet.cells", "Tables longer than 65536 characters require .sldasset import")
    return table


def _grid(sheet: dict) -> list:
    result = []
    for action, axis in (("columnWidth", "column"), ("rowHeight", "row")):
        for key, value in sorted(_indexed(sheet[action + "s"], 1001)):
            result.append({"action": action, axis: key + 1, "value": value})
    for key, style in sorted(_indexed(sheet["styles"], 1001 * 64)):
        if not style:
            raise AssetImportRequired("chartData.worksheet.styles", "Empty cell styles require .sldasset import")
        row, column = divmod(key, 64)
        result.append({"action": "style", "row": row + 1, "column": column + 1, "rows": 1, "columns": 1, "style": style})
    for span in sheet["spans"]:
        if span["rows"] == span["columns"] == 1:
            raise AssetImportRequired("chartData.worksheet.spans", "Single-cell spans require .sldasset import")
        result.append({**span, "action": "merge", "row": span["row"] + 1, "column": span["column"] + 1})
    if len(result) > 128:
        raise AssetImportRequired("chartData.worksheet", "More than 128 grid operations require .sldasset import")
    return result


def _native_worksheet(data: dict) -> dict:
    sheet = data["worksheet"]
    design = sheet["design"].copy()
    kind = design.pop("kind")
    for key, limit in (("title", 128), ("unit", 24)):
        if len(data[key]) > limit:
            raise AssetImportRequired("chartData." + key, "Long chart title or unit requires .sldasset import")
    for key in ("previousChart", "chartTitleVisible"):
        if key in design:
            raise AssetImportRequired("chartData.worksheet.design." + key, "Chart history requires .sldasset import")
    plots = sorted(_indexed(design["plots"], 64))
    secondary = design["secondary"]
    if any(index != key for index, (key, _) in enumerate(plots)):
        raise AssetImportRequired("chartData.worksheet.design.plots", "Sparse series indices require .sldasset import")
    if len(set(secondary)) != len(secondary):
        raise AssetImportRequired("chartData.worksheet.design", "Duplicate series indices require .sldasset import")
    count = len(data["series"])
    if kind != "table" and (len(plots) > count or max([design["selectedSeries"], *secondary]) >= count):
        raise AssetImportRequired("chartData.worksheet.design", "Selection outside plotted series requires .sldasset import")
    design["plots"] = [plot for _, plot in plots]
    design["secondary"] = [index + 1 for index in secondary]
    design["selectedSeries"] += 1
    design["categoryColumn"] = sheet["categoryColumn"] + 1
    design["plottedColumns"] = [index + 1 for index in sheet["plottedColumns"]]
    for key in ("theme", "background", "foreground"):
        design.setdefault(key, None)
    result = {
        "title": data["title"], "unit": data["unit"], "kind": kind, "table": _table(sheet["cells"]),
        "motion": design.pop("motion"), "transparentBackground": design.pop("transparentBackground"),
        "design": design,
    }
    grid = _grid(sheet)
    if grid:
        result["grid"] = grid
    return result


def native_data(data: dict) -> dict:
    if "palette" in data:
        raise AssetImportRequired("chartData.palette", "addChart cannot preserve palette; import the .sldasset instead")
    if "worksheet" in data:
        return _native_worksheet(data)
    for key in ("title", "unit"):
        if data[key].strip() != data[key]:
            raise AssetImportRequired("chartData." + key, "addChart would trim title or unit; import the .sldasset instead")
    return data
