CHART_KINDS = (
    "table",
    "column",
    "bar",
    "line",
    "area",
    "pie",
    "doughnut",
    "scatter",
    "bubble",
    "combo",
    "radar",
    "stock",
    "surface",
    "treemap",
    "sunburst",
    "histogram",
    "pareto",
    "box",
    "waterfall",
    "funnel",
    "map",
    "radialGauge",
    "rose",
    "ridge",
    "voxel3D",
    "auraQuadrant",
    "stream",
)
CHART_THEMES = (
    "obsidianGlow",
    "neonAurora",
    "nordicGold",
    "acidVolt",
    "cyberRose",
    "nebulaRidge",
    "frostedCobalt",
    "etherealAura",
    "arcticVoxel",
    "solarThermal",
    "opticPrism",
    "clearGlass",
    "frostedGlass",
)
GLASS_CHART_THEMES = ("clearGlass", "frostedGlass",)
CHART_GLASS_FINISHES = ("engraved", "segmented", "shapeOnly",)
ENGRAVED_CHART_KINDS = ("table", "column", "bar", "combo", "histogram", "pareto", "waterfall", "pie", "doughnut", "treemap", "sunburst", "funnel", "rose", "map", "area", "stream",)
DETAILED_CHART_VERSION = 180
CHART_APPEARANCE_BOUNDS = {
    "bodyOpacity": (0, 1),
    "barCornerRadius": (0, 40),
}
CHART_TICK_FLAGS = ("showXTicks", "showYTicks",)
CHART_ELEMENT_LIMIT = 16384
CHART_ELEMENT_ID_PATTERN = "^(?!__proto__$)[A-Za-z0-9._-]{1,112}$"
CHART_ELEMENT_COLORS = ("color", "strokeColor",)
CHART_ELEMENT_FLAGS = ("bold", "italic",)
CHART_LINE_STYLES = ("solid", "dashed", "dotted",)
CHART_ELEMENT_BOUNDS = {
    "opacity": (0, 1),
    "fontSize": (6, 100),
    "lineWidth": (0, 15),
    "scale": (0.25, 3),
    "barCornerRadius": (0, 40),
}
CHART_LAYOUT_BOUNDS = {
    "titleOffsetX": (-1.5, 1.5),
    "titleOffsetY": (-1.5, 1.5),
    "legendOffsetX": (-1.5, 1.5),
    "legendOffsetY": (-1.5, 1.5),
}
NATIVE_ASSET_SIZES = {
    "code_animation": {"width": 960, "height": 540},
    "code_component": {"width": 1280, "height": 720},
    "scene_3d": {"width": 1280, "height": 720},
    "chart": {"width": 1280, "height": 720},
}
NATIVE_OMITTED_FIELDS = {
    "code_component": [
        "id",
        "author",
        "license",
        "description",
        "tags",
        "recommendedSize",
        "parameters[].label"
    ],
    "code_animation": [
        "id",
        "author",
        "license",
        "description",
        "tags",
        "recommendedSize",
        "editableTextSlots"
    ],
    "scene_3d": [
        "id",
        "author",
        "license",
        "description",
        "tags",
        "recommendedSize"
    ],
    "flowing_background": [
        "id",
        "author",
        "license",
        "description",
        "tags",
        "recommendedSize",
        "title"
    ],
    "chart": [
        "id",
        "author",
        "license",
        "description",
        "tags",
        "recommendedSize",
        "title"
    ],
    "shape": [
        "id",
        "author",
        "license",
        "description",
        "tags",
        "recommendedSize",
        "title",
        "shapeItem.id",
        "shapeItem.matchID"
    ],
    "text": [
        "id",
        "author",
        "license",
        "description",
        "tags",
        "recommendedSize",
        "title",
        "textItem.id",
        "textItem.morphID"
    ],
    "react_reference": [],
    "vector_drawing": []
}
ANIMATION_LIMITS = {
    "author": 120,
    "license": 64,
    "description": 1024,
    "markup": 50000,
    "stylesheet": 30000
}
ANIMATION_PATTERNS = {
    "web": "https?:\\/\\/",
    "cssToken": "\\/\\*[\\s\\S]*?(?:\\*\\/|$)|\"(?:[^\"\\\\\\r\\n\\f]|\\\\(?:\\r\\n|[\\s\\S]))*\"?|'(?:[^'\\\\\\r\\n\\f]|\\\\(?:\\r\\n|[\\s\\S]))*'?|\\\\(?:[0-9a-fA-F]{1,6}(?:\\r\\n|[ \\t\\r\\n\\f])?|\\r\\n|[\\s\\S])",
    "resource": "@import\\b|(?:^|[^a-z0-9_-])(?:url|src)[ \\t\\r\\n\\f]*\\((?![ \\t\\r\\n\\f]*#)|\\b(?:image-set|image)[ \\t\\r\\n\\f]*\\([^;{}]*\"|\\b(?:javascript:|(?:file|https?):[\\/\\\\])",
    "inURL": "(?:^|[^a-z0-9_-])(?:url|src)[ \\t\\r\\n\\f]*\\([^)]*$",
    "raster": "\\burl\\([ \\t\\r\\n\\f]*([\"']?)data:image\\/(?:png|jpeg|gif|webp|avif);base64,[a-z0-9+/]+={0,2}\\1[ \\t\\r\\n\\f]*\\)",
    "author": "^(?:from[ \\t]+[a-z0-9.-]+[ \\t]+by[ \\t]+|(?:author|作者)[ \\t]*[:：][ \\t]*)(.+)$",
    "license": "^(?:license|licence|spdx-license-identifier|许可证|许可)[ \\t]*[:：][ \\t]*(.+)$",
    "mitLicense": "^MIT[ \\t]+License(?:,[ \\t]*Copyright[ \\t]+(?:\\(c\\)[ \\t]*|©[ \\t]*)?(?!.*\\b(?:or|and|licen[cs]e)\\b)[^,;|/]+)?$",
    "source": "^(?:©|\\(c\\)|copyright\\b|版权|(?:credit[s]?|attribution|source|署名|来源)[ \\t]*[:：]|https?:\\/\\/[^ \\t]+$)",
    "linkSuffix": "(?:[ \\t]+|[-–—|(][ \\t]*)https?:\\/\\/.*$",
    "pinned": "\\bmust (?:remain|stay|be (?:kept|retained)) (?:at|in) (?:the |this )?(?:file )?(?:top|header)\\b|必须(?:在文件头|原位)保留"
}
ANIMATION_DIAGNOSTICS = {
    "markup": "Expected offline XML elements and local references, no raw comments, directives or scripts. 仅允许离线 XML 片段和本地引用，不能直接写入注释、指令或脚本。",
    "stylesheet": "External references are not allowed. Move attribution to description when creating the asset. 禁止外部引用；创建时请将完整署名放入 description。",
    "ambiguous": "Cannot identify a complete attribution. Keep the source and supply explicit credits. 无法确定完整署名，请保留原文并明确署名字段。",
    "pinned": "The credit must remain in place; keep the original instead of relocating it. 署名须原位保留，不能转移，请保留原件。",
    "conflict": "Credit conflicts with the existing field. Keep both originals for review. 署名与既有字段冲突，请保留两份原文核对。",
    "overflow": "Credit does not fit; do not truncate. 署名超出字段容量，不能截断。"
}
