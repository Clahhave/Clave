#!/usr/bin/env python3
"""Applies CLV · Clave App Store icon (opaque 1024x1024), splash screens, and required Apple Info.plist strings."""
import json
import plistlib
from pathlib import Path
from PIL import Image

MOBILE_DIR = Path(__file__).resolve().parent
ROOT_DIR = MOBILE_DIR.parent
IOS_APP_DIR = MOBILE_DIR / "ios" / "App" / "App"
ASSETS_DIR = IOS_APP_DIR / "Assets.xcassets"
INFO_PLIST = IOS_APP_DIR / "Info.plist"
ICON_SRC = ROOT_DIR / "icons" / "icon-512.png"

BRAND_BG_RGB = (14, 77, 44)  # #0E4D2C


def make_opaque_icon(src: Image.Image, size: int) -> Image.Image:
    # Apple App Store rejects any AppIcon PNG with an alpha channel
    bg = Image.new("RGBA", (size, size), (*BRAND_BG_RGB, 255))
    inner = int(size * 0.88)
    resized = src.resize((inner, inner), Image.Resampling.LANCZOS)
    offset = (size - inner) // 2
    bg.alpha_composite(resized, (offset, offset))
    return bg.convert("RGB")


def make_splash(src: Image.Image, size: int) -> Image.Image:
    bg = Image.new("RGBA", (size, size), (*BRAND_BG_RGB, 255))
    logo_px = int(size * 0.28)
    logo = src.resize((logo_px, logo_px), Image.Resampling.LANCZOS)
    offset = (size - logo_px) // 2
    bg.alpha_composite(logo, (offset, offset))
    return bg.convert("RGB")


def main() -> None:
    if not IOS_APP_DIR.exists():
        raise SystemExit(f"Diretório iOS não encontrado: {IOS_APP_DIR}. Rode 'npm run ios:add' primeiro.")

    src = Image.open(ICON_SRC).convert("RGBA")

    # 1. AppIcon 1024x1024 opaque RGB (Capacitor 7 single-size universal iconset)
    iconset = ASSETS_DIR / "AppIcon.appiconset"
    iconset.mkdir(parents=True, exist_ok=True)
    for old_png in iconset.glob("*.png"):
        old_png.unlink()

    icon_file = "AppIcon-512@2x.png"
    make_opaque_icon(src, 1024).save(iconset / icon_file, "PNG")
    (iconset / "Contents.json").write_text(
        json.dumps(
            {
                "images": [
                    {
                        "filename": icon_file,
                        "idiom": "universal",
                        "platform": "ios",
                        "size": "1024x1024",
                    }
                ],
                "info": {"author": "xcode", "version": 1},
            },
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )

    # 2. Splash screen images (2732x2732 universal)
    splashset = ASSETS_DIR / "Splash.imageset"
    if splashset.exists():
        splash_img = make_splash(src, 2732)
        for png in splashset.glob("*.png"):
            splash_img.save(png, "PNG")

    # 3. Mandatory Apple Info.plist descriptions & export compliance flag
    if INFO_PLIST.exists():
        with INFO_PLIST.open("rb") as f:
            plist = plistlib.load(f)

        plist["CFBundleDisplayName"] = "CLV Clave"
        plist["CFBundleDevelopmentRegion"] = "pt_BR"
        plist["ITSAppUsesNonExemptEncryption"] = False
        plist["NSLocationWhenInUseUsageDescription"] = (
            "O CLV · Clave usa sua localização para mostrar instrumentos musicais, "
            "luthiers e lojas perto de você."
        )
        plist["NSCameraUsageDescription"] = (
            "O CLV · Clave acessa a câmera apenas quando você fotografa ou grava vídeo "
            "de sonoridade do seu instrumento para anunciar."
        )
        plist["NSPhotoLibraryUsageDescription"] = (
            "O CLV · Clave acessa sua galeria apenas quando você escolhe fotos ou vídeos "
            "do instrumento que deseja publicar."
        )
        plist["NSMicrophoneUsageDescription"] = (
            "O CLV · Clave usa o microfone apenas para captar o áudio quando você grava "
            "o vídeo de sonoridade do instrumento."
        )

        with INFO_PLIST.open("wb") as f:
            plistlib.dump(plist, f)

    print("Branding iOS (AppIcon 1024x1024 sem transparência, Splash e Info.plist) aplicado com sucesso.")


if __name__ == "__main__":
    main()
