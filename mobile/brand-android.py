#!/usr/bin/env python3
"""Applies CLV · Clave icons, splash screens, status bar color, and location permissions to mobile/android."""
from pathlib import Path
from PIL import Image, ImageDraw

MOBILE_DIR = Path(__file__).resolve().parent
ROOT_DIR = MOBILE_DIR.parent
RES_DIR = MOBILE_DIR / "android" / "app" / "src" / "main" / "res"
MANIFEST_PATH = MOBILE_DIR / "android" / "app" / "src" / "main" / "AndroidManifest.xml"
ICON_SRC = ROOT_DIR / "icons" / "icon-512.png"

BRAND_BG = (8, 46, 28, 255)  # #082E1C matches new Clave emerald emblem

MIPMAP_SIZES = {
    "mdpi": (48, 108),
    "hdpi": (72, 162),
    "xhdpi": (96, 216),
    "xxhdpi": (144, 324),
    "xxxhdpi": (192, 432),
}


def make_circle_icon(src: Image.Image, size: int) -> Image.Image:
    base = Image.new("RGBA", (size, size), BRAND_BG)
    resized = src.resize((size, size), Image.Resampling.LANCZOS)
    base.alpha_composite(resized)
    mask = Image.new("L", (size, size), 0)
    draw = ImageDraw.Draw(mask)
    draw.ellipse((0, 0, size - 1, size - 1), fill=255)
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    out.paste(base, (0, 0), mask)
    return out


def make_foreground_icon(src: Image.Image, size: int) -> Image.Image:
    # Adaptive icon safe zone is center 66% (72dp inside 108dp)
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    inner = int(size * 0.70)
    resized = src.resize((inner, inner), Image.Resampling.LANCZOS)
    offset = (size - inner) // 2
    canvas.alpha_composite(resized, (offset, offset))
    return canvas


def main() -> None:
    if not RES_DIR.exists():
        raise SystemExit(f"Diretório Android não encontrado: {RES_DIR}. Rode 'npm run android:add' primeiro.")

    src = Image.open(ICON_SRC).convert("RGBA")

    # 1. Launcher icons
    for density, (icon_px, fg_px) in MIPMAP_SIZES.items():
        mip_dir = RES_DIR / f"mipmap-{density}"
        mip_dir.mkdir(parents=True, exist_ok=True)
        square = src.resize((icon_px, icon_px), Image.Resampling.LANCZOS)
        square.save(mip_dir / "ic_launcher.png", "PNG")
        make_circle_icon(src, icon_px).save(mip_dir / "ic_launcher_round.png", "PNG")
        make_foreground_icon(src, fg_px).save(mip_dir / "ic_launcher_foreground.png", "PNG")

    # 2. Adaptive icon background color
    bg_xml = RES_DIR / "values" / "ic_launcher_background.xml"
    bg_xml.write_text(
        '<?xml version="1.0" encoding="utf-8"?>\n'
        '<resources>\n'
        '    <color name="ic_launcher_background">#082E1C</color>\n'
        '</resources>\n',
        encoding="utf-8",
    )

    # 3. Splash screens (preserve exact dimensions of every generated splash.png)
    for splash_path in RES_DIR.glob("drawable*/splash.png"):
        with Image.open(splash_path) as existing:
            w, h = existing.size
        canvas = Image.new("RGBA", (w, h), BRAND_BG)
        logo_px = max(96, int(min(w, h) * 0.34))
        logo = src.resize((logo_px, logo_px), Image.Resampling.LANCZOS)
        canvas.alpha_composite(logo, ((w - logo_px) // 2, (h - logo_px) // 2))
        canvas.convert("RGB").save(splash_path, "PNG")

    # 4. Status bar color in styles.xml
    styles_path = RES_DIR / "values" / "styles.xml"
    styles_text = styles_path.read_text(encoding="utf-8")
    if "android:statusBarColor" not in styles_text:
        styles_text = styles_text.replace(
            '<item name="android:background">@null</item>',
            '<item name="android:background">@null</item>\n'
            '        <item name="android:statusBarColor">#126138</item>',
        )
        styles_path.write_text(styles_text, encoding="utf-8")

    # 5. Geolocation permissions in AndroidManifest.xml
    manifest_text = MANIFEST_PATH.read_text(encoding="utf-8")
    perms = [
        '<uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />',
        '<uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />',
    ]
    insert_block = "\n    ".join(p for p in perms if p not in manifest_text)
    if insert_block:
        manifest_text = manifest_text.replace(
            '<uses-permission android:name="android.permission.INTERNET" />',
            '<uses-permission android:name="android.permission.INTERNET" />\n    ' + insert_block,
        )
        MANIFEST_PATH.write_text(manifest_text, encoding="utf-8")

    print("Branding Android CLV · Clave aplicado com sucesso.")


if __name__ == "__main__":
    main()
