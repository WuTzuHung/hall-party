#!/usr/bin/env python3
"""把 Codex 生成的冠軍英雄美術圖（綠幕背景）烘焙成雕像用的貼圖：
  statue-<名>.webp      去背後的彩色圖（含透明度）
  statue-<名>-h.png     低解析度高度圖（L = 高度、A = 不透明度），網頁端拿來長出立體網格
  statue-<名>-n.jpg     法線貼圖（細節光影）
並印出每張圖的裁切資訊（寬高比、腳底中心）給 statues.js 使用。
用法: python3 tools/bake_statues.py <來源資料夾> [輸出資料夾=public/assets/statues]
只需要 Pillow 與 numpy。"""
import sys, os, json
import numpy as np
from PIL import Image

NAMES = ['gwen', 'wukong', 'ahri', 'locke', 'ezreal', 'lulu']

def gauss(a, sigma):
    if sigma <= 0: return a
    r = int(sigma * 3 + 0.5); x = np.arange(-r, r + 1); k = np.exp(-x * x / (2 * sigma * sigma)); k /= k.sum()
    for axis in (0, 1):
        p = np.pad(a, [(r, r) if i == axis else (0, 0) for i in range(2)], mode='constant'); out = np.zeros_like(a)
        n = a.shape[axis]
        for i, w in enumerate(k):
            out += w * (p[i:i + n, :] if axis == 0 else p[:, i:i + n])
        a = out
    return a

def sstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t)

def bake(src, name, out, gh=192):
    rgb = np.asarray(Image.open(src).convert('RGB')).astype(np.float32) / 255
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    # 綠幕去背：綠色比紅藍都高出越多，越透明
    d = g - np.maximum(r, b)
    a = 1 - sstep(0.18, 0.42, d)
    a = np.clip((gauss(a, 0.8) - 0.5) * 3 + 0.5, 0, 1)     # 邊緣收乾淨一點
    # 去綠邊：綠色不准比紅藍的最大值還高
    g2 = np.minimum(g, np.maximum(r, b) * 1.02 + 0.02)
    rgb = np.stack([r, g2, b], -1)
    # 裁到角色範圍
    ys, xs = np.where(a > 0.5)
    pad = 6
    y0, y1 = max(0, ys.min() - pad), min(a.shape[0], ys.max() + pad + 1)
    x0, x1 = max(0, xs.min() - pad), min(a.shape[1], xs.max() + pad + 1)
    rgb, a = rgb[y0:y1, x0:x1], a[y0:y1, x0:x1]
    H, W = a.shape
    # 腳底中心：最下面 6% 的不透明像素，左右兩端的中點（兩隻腳中間）
    band = a[int(H * 0.94):, :] > 0.5
    bx = np.where(band)[1]
    fx = float((bx.min() + bx.max()) / 2 + 0.5) / W if band.any() else 0.5
    # ---- 高度：多尺度「吹氣」讓剪影鼓起來 + 亮度細節 ----
    m = (a > 0.5).astype(np.float32)
    s = max(W, H) / 1024
    infl = 0.45 * gauss(m, 7 * s) + 0.35 * gauss(m, 20 * s) + 0.3 * gauss(m, 48 * s)
    infl = np.clip(infl, 0, None) * m   # 不開根號：邊緣緩緩收薄，斜看時側面不會被拉成條紋
    infl /= max(infl.max(), 1e-3)
    L = rgb @ np.array([0.299, 0.587, 0.114], np.float32)
    detail = (L - gauss(L * m, 5 * s) / np.maximum(gauss(m, 5 * s), 1e-3)) * m
    h = np.clip(infl + detail * 0.03, 0, 1) * m
    # ---- 輸出 ----
    os.makedirs(out, exist_ok=True)
    tall = 1024
    size = (max(8, round(W * tall / H)), tall)
    rgba = np.dstack([rgb, a])
    Image.fromarray((np.clip(rgba, 0, 1) * 255 + 0.5).astype(np.uint8), 'RGBA').resize(size, Image.LANCZOS).save(os.path.join(out, f'statue-{name}.webp'), quality=88, method=6)
    # 法線貼圖（細節用高度：吹氣 + 較強的亮度細節）
    hd = np.clip(infl * 0.6 + detail * 0.5, 0, 1) * m
    hd = np.asarray(Image.fromarray((hd * 65535).astype(np.uint16)).resize(size, Image.BILINEAR)).astype(np.float32) / 65535 if False else np.asarray(Image.fromarray(hd).resize(size, Image.BILINEAR))
    k = 9.0
    gy, gx = np.gradient(hd)
    n = np.dstack([-gx * k, gy * k, np.ones_like(hd)]); n /= np.linalg.norm(n, axis=2, keepdims=True)
    Image.fromarray(((n * 0.5 + 0.5) * 255 + 0.5).astype(np.uint8), 'RGB').save(os.path.join(out, f'statue-{name}-n.jpg'), quality=88)
    # 低解析度高度圖（給網格用）
    gsize = (max(4, round(W * gh / H)), gh)
    hs = np.asarray(Image.fromarray(gauss(h, 3 * s)).resize(gsize, Image.BILINEAR))
    am = np.asarray(Image.fromarray(a).resize(gsize, Image.BILINEAR))
    la = np.dstack([np.clip(hs, 0, 1), np.clip(am, 0, 1)])
    Image.fromarray((la * 255 + 0.5).astype(np.uint8), 'LA').save(os.path.join(out, f'statue-{name}-h.png'), optimize=True)
    return {'aspect': round(W / H, 4), 'foot': round(fx, 4), 'grid': list(gsize)}

TITANS = ['founder', 'attack', 'colossal', 'armored', 'female', 'beast', 'jaw', 'cart', 'hammer']

if __name__ == '__main__':
    # 九大巨人：python3 tools/bake_statues.py <來源資料夾> public/assets/titans titan
    src = sys.argv[1]; out = sys.argv[2] if len(sys.argv) > 2 else 'public/assets/statues'
    kind = sys.argv[3] if len(sys.argv) > 3 else 'blg'
    meta = {}
    for nm in (TITANS if kind == 'titan' else NAMES):
        meta[nm] = bake(os.path.join(src, f'{kind}-{nm}.png'), nm, out, gh=256 if kind == 'titan' else 192)
        print(nm, meta[nm])
    print(json.dumps(meta))
