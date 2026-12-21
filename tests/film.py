"""Filma o que o navegador pinta (CDP screencast) e aponta quadros com o editor original à mostra.

O editor original e a ribbon são claros; o fundo do tema e a IDE são escuros. Um bloco de 16x16
claro em média é área do SESuite visível. O texto claro da IDE é fino e não enche um bloco.
"""
from base64 import b64decode
from io import BytesIO
from time import monotonic
from PIL import Image
import numpy as np


class Film:
    def __init__(self, page):
        self.page, self.frames = page, []
        self.cdp = page.context.new_cdp_session(page)
        self.cdp.on("Page.screencastFrame", self._frame)
        self.cdp.send("Page.startScreencast", {"format": "png", "everyNthFrame": 1})

    def _frame(self, event):
        self.frames.append((monotonic(), event["data"], event["metadata"]))
        try:
            self.cdp.send("Page.screencastFrameAck", {"sessionId": event["sessionId"]})
        except Exception:
            pass

    def stop(self):
        try:
            self.cdp.send("Page.stopScreencast")
        except Exception:
            pass

    @staticmethod
    def blocks(data, allowed=(), region=None):
        """Blocos 16x16 claros fora das áreas permitidas: (com conteúdo, vazios).

        Com conteúdo: fundo claro com texto ou borda escura, o editor original ou a ribbon.
        Vazio: branco liso, frame ainda sem documento pintado."""
        img = np.asarray(Image.open(BytesIO(b64decode(data))).convert("L"), dtype=np.int16)
        h, w = img.shape[0] // 16 * 16, img.shape[1] // 16 * 16
        grid = img[:h, :w].reshape(h // 16, 16, w // 16, 16).swapaxes(1, 2)
        mean, low = grid.mean(axis=(2, 3)), grid.min(axis=(2, 3))
        x0, y0, x1, y1 = region or (0, 0, w, h)
        content = blank = 0
        for by, bx in zip(*np.nonzero(mean > 170)):
            cx, cy = bx * 16 + 8, by * 16 + 8
            if not (x0 <= cx < x1 and y0 <= cy < y1) or any(a[0] <= cx < a[2] and a[1] <= cy < a[3] for a in allowed):
                continue
            if low[by, bx] < 110:
                content += 1
            else:
                blank += 1
        return content, blank

    def leaks(self, since=0, until=None, allowed=(), region=None, blank=False):
        """Quadros pintados no intervalo com o original à mostra (ou, com blank, também branco vazio)."""
        out = []
        for t, data, _ in self.frames:
            if t < since or (until is not None and t > until):
                continue
            content, empty = self.blocks(data, allowed, region)
            if content > 2 or (blank and empty > 2):
                out.append((round(t - since, 2), content, empty))
        return out

    def save(self, path, since=0):
        for i, (t, data, _) in enumerate(f for f in self.frames if f[0] >= since):
            open(f"{path}-{i:03d}.png", "wb").write(b64decode(data))
