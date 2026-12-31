#!/usr/bin/env python3
"""Generates ready-to-upload App Store & Google Play Store graphics in mobile/store-assets/."""
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageFilter

MOBILE_DIR = Path(__file__).resolve().parent
ROOT_DIR = MOBILE_DIR.parent
OUT_DIR = MOBILE_DIR / "store-assets"
ICON_SRC = ROOT_DIR / "icons" / "icon-512.png"

FONT_BOLD = "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf"
FONT_REG = "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf"

BRAND_DEEP = (9, 46, 27)     # #092E1B
BRAND_MAIN = (18, 97, 56)    # #126138
BRAND_GOLD = (246, 200, 33)  # #F6C821
WHITE = (255, 255, 255)


def make_gradient(w: int, h: int, c1: tuple, c2: tuple) -> Image.Image:
    base = Image.new("RGB", (w, h), c1)
    px = base.load()
    for y in range(h):
        ty = y / max(1, h - 1)
        for x in range(w):
            tx = x / max(1, w - 1)
            t = 0.65 * tx + 0.35 * ty
            px[x, y] = (
                int(c1[0] + (c2[0] - c1[0]) * t),
                int(c1[1] + (c2[1] - c1[1]) * t),
                int(c1[2] + (c2[2] - c1[2]) * t),
            )
    return base


def clean_native_screenshot(path: Path, crop_width: int = 375, mask_topbar_download: bool = True) -> Image.Image:
    im = Image.open(path).convert("RGB")
    w, h = im.size
    if w > crop_width:
        im = im.crop((0, 0, crop_width, h))
    if mask_topbar_download:
        # Mask topbar "Baixar" pill (hidden automatically when running inside installed native app)
        draw = ImageDraw.Draw(im)
        draw.rectangle((226, 6, 322, 48), fill=(255, 255, 255))
    return im


def make_rounded_mockup(screen: Image.Image, target_w: int, target_h: int, radius: int, bezel: int = 12) -> Image.Image:
    screen_resized = screen.resize((target_w, target_h), Image.Resampling.LANCZOS)
    outer_w = target_w + bezel * 2
    outer_h = target_h + bezel * 2
    canvas = Image.new("RGBA", (outer_w + 40, outer_h + 40), (0, 0, 0, 0))

    shadow = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    sdraw = ImageDraw.Draw(shadow)
    sdraw.rounded_rectangle((20, 26, 20 + outer_w, 26 + outer_h), radius=radius + bezel, fill=(0, 0, 0, 120))
    shadow = shadow.filter(ImageFilter.GaussianBlur(14))
    canvas.alpha_composite(shadow)

    bdraw = ImageDraw.Draw(canvas)
    bdraw.rounded_rectangle(
        (20, 20, 20 + outer_w, 20 + outer_h),
        radius=radius + bezel,
        fill=(18, 24, 21, 255),
        outline=(255, 255, 255, 65),
        width=2,
    )

    mask = Image.new("L", (target_w, target_h), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, target_w - 1, target_h - 1), radius=radius, fill=255)
    canvas.paste(screen_resized.convert("RGBA"), (20 + bezel, 20 + bezel), mask)
    return canvas


def generate_icons(icon_src: Image.Image) -> None:
    bg1024 = Image.new("RGBA", (1024, 1024), (14, 77, 44, 255))
    inner = icon_src.resize((900, 900), Image.Resampling.LANCZOS)
    bg1024.alpha_composite(inner, (62, 62))
    bg1024.convert("RGB").save(OUT_DIR / "app-store-icon-1024x1024.png", "PNG")

    bg512 = Image.new("RGBA", (512, 512), (14, 77, 44, 255))
    inner512 = icon_src.resize((452, 452), Image.Resampling.LANCZOS)
    bg512.alpha_composite(inner512, (30, 30))
    bg512.convert("RGB").save(OUT_DIR / "play-store-icon-512x512.png", "PNG")


def generate_feature_graphic(icon_src: Image.Image, home_screen: Image.Image | None) -> None:
    w, h = 1024, 500
    img = make_gradient(w, h, BRAND_DEEP, BRAND_MAIN).convert("RGBA")

    glow = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    gdraw = ImageDraw.Draw(glow)
    gdraw.ellipse((620, -140, 1140, 380), fill=(246, 200, 33, 32))
    gdraw.ellipse((-120, 260, 340, 680), fill=(36, 168, 98, 38))
    glow = glow.filter(ImageFilter.GaussianBlur(40))
    img.alpha_composite(glow)

    draw = ImageDraw.Draw(img)

    badge = icon_src.resize((78, 78), Image.Resampling.LANCZOS)
    img.alpha_composite(badge, (56, 54))

    f_eyebrow = ImageFont.truetype(FONT_BOLD, 18)
    f_title = ImageFont.truetype(FONT_BOLD, 56)
    f_sub = ImageFont.truetype(FONT_REG, 24)
    f_pill = ImageFont.truetype(FONT_BOLD, 17)

    draw.text((152, 64), "MARKETPLACE MUSICAL", font=f_eyebrow, fill=BRAND_GOLD)
    draw.text((152, 88), "CLV · Clave", font=ImageFont.truetype(FONT_BOLD, 34), fill=WHITE)

    draw.text((56, 166), "Instrumentos perto", font=f_title, fill=WHITE)
    draw.text((56, 228), "de você com segurança", font=f_title, fill=BRAND_GOLD)

    draw.text((56, 308), "Ouça a sonoridade real, teste pessoalmente e só", font=f_sub, fill=(224, 240, 231))
    draw.text((56, 338), "libere o pagamento com seu código PIN de 4 dígitos.", font=f_sub, fill=(224, 240, 231))

    pill_layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    pdraw = ImageDraw.Draw(pill_layer)
    pills = ["Vídeo de Sonoridade", "CLV Pay Escrow 5%", "Código PIN"]
    px = 56
    py = 402
    for label in pills:
        bbox = pdraw.textbbox((0, 0), label, font=f_pill)
        tw = bbox[2] - bbox[0]
        pw = tw + 30
        pdraw.rounded_rectangle((px, py, px + pw, py + 40), radius=20, fill=(255, 255, 255, 32), outline=(246, 200, 33, 145), width=1)
        pdraw.text((px + 15, py + 10), label, font=f_pill, fill=WHITE)
        px += pw + 12
    img.alpha_composite(pill_layer)

    if home_screen is not None:
        mock = make_rounded_mockup(home_screen, target_w=236, target_h=510, radius=24, bezel=9)
        img.alpha_composite(mock, (718, 22))

    img.convert("RGB").save(OUT_DIR / "play-store-feature-1024x500.png", "PNG")


def generate_store_screenshot(screen: Image.Image, out_name: str, eyebrow: str, line1: str, line2: str, subtitle: str) -> None:
    w, h = 1290, 2796
    img = make_gradient(w, h, BRAND_DEEP, BRAND_MAIN).convert("RGBA")

    glow = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    ImageDraw.Draw(glow).ellipse((180, -180, 1110, 620), fill=(246, 200, 33, 28))
    glow = glow.filter(ImageFilter.GaussianBlur(70))
    img.alpha_composite(glow)

    draw = ImageDraw.Draw(img)
    f_eyebrow = ImageFont.truetype(FONT_BOLD, 34)
    f_title = ImageFont.truetype(FONT_BOLD, 88)
    f_sub = ImageFont.truetype(FONT_REG, 42)

    def draw_centered(text: str, y: int, font: ImageFont.FreeTypeFont, color: tuple) -> None:
        bbox = draw.textbbox((0, 0), text, font=font)
        tw = bbox[2] - bbox[0]
        draw.text(((w - tw) // 2, y), text, font=font, fill=color)

    draw_centered(eyebrow, 118, f_eyebrow, BRAND_GOLD)
    draw_centered(line1, 184, f_title, WHITE)
    draw_centered(line2, 286, f_title, WHITE)
    draw_centered(subtitle, 412, f_sub, (218, 238, 226))

    mock = make_rounded_mockup(screen, target_w=956, target_h=2152, radius=64, bezel=24)
    mx = (w - mock.width) // 2
    img.alpha_composite(mock, (mx, 535))

    img.convert("RGB").save(OUT_DIR / out_name, "PNG")


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    icon_src = Image.open(ICON_SRC).convert("RGBA")
    generate_icons(icon_src)

    home_path = Path(sys.argv[1]) if len(sys.argv) > 1 else None
    detail_path = Path(sys.argv[2]) if len(sys.argv) > 2 else None
    bag_path = Path(sys.argv[3]) if len(sys.argv) > 3 else None

    home_screen = clean_native_screenshot(home_path, crop_width=375, mask_topbar_download=True) if home_path and home_path.exists() else None
    detail_screen = clean_native_screenshot(detail_path, crop_width=358, mask_topbar_download=False) if detail_path and detail_path.exists() else None
    bag_screen = clean_native_screenshot(bag_path, crop_width=375, mask_topbar_download=False) if bag_path and bag_path.exists() else None

    generate_feature_graphic(icon_src, home_screen)

    if home_screen is not None:
        generate_store_screenshot(
            home_screen,
            "screenshot-01-inicio-1290x2796.png",
            "CLV · CLAVE",
            "Instrumentos musicais",
            "perto de você",
            "Lojas, luthiers, vídeo de sonoridade e entrega protegida",
        )
    if detail_screen is not None:
        generate_store_screenshot(
            detail_screen,
            "screenshot-02-instrumento-1290x2796.png",
            "PROCEDÊNCIA E SEGURANÇA",
            "Teste pessoalmente",
            "antes de liberar",
            "Número de série verificado, ofertas e retirada grátis",
        )
    if bag_screen is not None:
        generate_store_screenshot(
            bag_screen,
            "screenshot-03-sacola-1290x2796.png",
            "CLV PAY · ESCROW 5%",
            "Compra protegida com",
            "código PIN na entrega",
            "Resumo transparente na sacola com Pix ou cartão",
        )

    print("Store assets gerados em:", OUT_DIR)


if __name__ == "__main__":
    main()
