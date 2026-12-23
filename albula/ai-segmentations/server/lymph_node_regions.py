"""Each LNQ lymph node network, only where its nodes are: haversack given one more way to run the lnq: tasks.

Albula version 2, 2026-12-22 (Ron: "region limit: yes"; "Can you do something yourself?"; qa/2026-12-22-lnq-region in
version 2's folder). Loaded by haversack-models.py, Albula's start file for haversack; haversack's own files are unchanged.

WHAT IT DOES. A network goes over the scan in overlapping tiles and averages them. For an lnq: task asked with the body and
20 mm (Albula's usual Field of view), TotalSegmentator's fast organs (ts.v2:total_fast, about 15 s) say where the region is,
and only the tiles that touch it are run. The scan is NOT cut: every tile that adds to a voxel of the region is still
run, so inside the region the result is what it was, voxel for voxel (measured on Apple's graphics processor and on the
CPU; not on CUDA, which runs tiles in groups). Outside it, beyond about 5 mm, nothing is marked.
Cutting the scan to the region was tried first and changes the outlines.

THE WHOLE BODY, as before, when the organs are not all found or one looks wrong (LEAST_ML), when their model files are not
on this computer (never downloaded from here), or when anything here fails: said in haversack's log and in the result's
account (`albula_region`). The whole scan and the body and 5 mm are never limited.

TO BE TAKEN OUT when haversack takes a region itself (draft to Mike Halle, 2026-12-22). Private names of haversack's it
touches: pipeline.segment, pipeline.to_nnunet_input, pipeline.worth_cropping, network.all_finite,
network.TorchModel.predict_logits, serve.result_key; and it reads the predictor's _internal_get_sliding_window_slicers. The
suite runs a small network through all of it (tools/build.test.ts), so a haversack where one has changed is noticed.
"""
import gc
import hashlib
import sys
import threading
import time
from pathlib import Path

ORGANS = "ts.v2:total_fast"
NO_ORGANS = f"the network that finds the organs, {ORGANS}, is not on this computer; run it once to look only where these nodes lie"
ENVELOPE_MM = 20                # the Field of view that means "its region": page/panel.ts
RULE = "2"                      # in the kept results' key: raise it when a region's rule changes

_side = lambda *names: [f"{n}_{s}" for n in names for s in ("left", "right")]
LUNGS = ["lung_upper_lobe_left", "lung_upper_lobe_right", "lung_lower_lobe_left", "lung_lower_lobe_right"]
SHOULDERS, HIPS = _side("scapula", "clavicula"), _side("hip")
ABDOMEN = ["liver", "spleen", *_side("kidney")]
NEEDED = {"lnq:mediastinal-v1": LUNGS, "lnq:axillary-v1": SHOULDERS, "lnq:abdominopelvic-v1": ABDOMEN, "lnq:inguinal-v1": HIPS}

# An organ smaller than this looks wrong (its largest piece, mL; far below an adult's): the whole body then. One cut by the
# scan's upper or lower end may be small: 1 mL.
LEAST_ML = {**{n: 50 for n in LUNGS}, **{n: 20 for n in SHOULDERS[:2]}, **{n: 5 for n in SHOULDERS[2:]}, **{n: 50 for n in HIPS},
            "liver": 200, "spleen": 20, "kidney_left": 20, "kidney_right": 20}
AT_END_ML = 1

_now = threading.local()        # this run's region, for the steps inside haversack that take no such argument
_kept: dict = {}                # the last scans' organs, so four networks on one scan look for them once


def base(task) -> str:
    return str(task).partition("@")[0]


def region(boxes, shape, spacing, task):
    """The region of `task` in an array whose z runs up, rows front to back (z, y, x; voxels), or None: look at the whole body.
    `boxes`: each organ's box, its largest piece only. The margins, in mm: below, above, front and back, left and right."""
    if any(n not in boxes for n in NEEDED[task]):
        return None
    mm = lambda v, k: int(round(v / spacing[k]))
    union = lambda names: [[min(boxes[n][k][0] for n in names if n in boxes), max(boxes[n][k][1] for n in names if n in boxes)] for k in range(3)]
    whole = [[0, n] for n in shape]
    if task == "lnq:mediastinal-v1":
        b, m = union(LUNGS), (30, 30, 30, 20)
    elif task == "lnq:axillary-v1":
        b, m = [union(SHOULDERS)[0], whole[1], whole[2]], (30, 20, 0, 0)
    elif task == "lnq:abdominopelvic-v1":
        hips = all(n in boxes for n in HIPS)
        b, m = union(ABDOMEN + HIPS), (30, 20, 40, 20)
        if not hips:            # no whole pelvis in the scan: down to its end
            b[0][0] = 0
    else:
        # Up to three quarters of the hip bones; to the scan's end when it ends inside them (how much is missing is not known).
        h = union(HIPS)[0]
        top = shape[0] if h[1] >= shape[0] - 2 else h[0] + int(.75 * (h[1] - h[0]))
        b, m = [[h[0], top], whole[1], whole[2]], (100, 0, 0, 0)
    e = [[b[0][0] - mm(m[0], 0), b[0][1] + mm(m[1], 0)], [b[1][0] - mm(m[2], 1), b[1][1] + mm(m[2], 1)], [b[2][0] - mm(m[3], 2), b[2][1] + mm(m[3], 2)]]
    return [[max(0, lo), min(shape[k], hi)] for k, (lo, hi) in enumerate(e)]


def organ_boxes(result):
    """The organs' boxes in a TotalSegmentator result, the largest piece of each: a stray speck must not stretch a region."""
    import numpy as np
    import SimpleITK as sitk
    from scipy import ndimage as ni
    image = sitk.DICOMOrient(result.labels, "LPS")
    a = sitk.GetArrayFromImage(image)
    names = {int(v): n for v, n in result.schema.names.items()}
    ml, boxes = float(np.prod(image.GetSpacing())) / 1000, {}
    for v, at in enumerate(ni.find_objects(a), 1):
        name = names.get(v)
        if at is None or name not in LEAST_ML:
            continue
        pieces, _ = ni.label(a[at] == v, np.ones((3, 3, 3)))
        sizes = np.bincount(pieces.ravel())[1:]
        big = int(np.argmax(sizes))
        box = [[int(o.start + i.start), int(o.start + i.stop)] for o, i in zip(at, ni.find_objects(pieces)[big])]
        at_end = box[0][0] == 0 or box[0][1] == a.shape[0]
        if sizes[big] * ml >= (AT_END_ML if at_end else LEAST_ML[name]):
            boxes[name] = box
    return boxes, image


def corners(box, image):
    """A box of the organs' image as its eight corners in space (mm)."""
    out = []
    for z in box[0]:
        for y in box[1]:
            for x in box[2]:
                out.append(image.TransformContinuousIndexToPhysicalPoint((x - .5, y - .5, z - .5)))
    return out


def on_network_grid(points, frame):
    """The corners as a box (z, y, x) on the network's grid, two voxels wider than it; `frame`: haversack's own account of how
    the network's grid lies in the scan."""
    import numpy as np
    g = frame.canonical
    d = np.array(g.direction_xyz).reshape(3, 3)
    xyz = (np.linalg.inv(d) @ (np.array(points) - np.array(g.origin_xyz)).T).T / np.array(g.spacing_zyx[::-1])
    m = frame.mapping(frame.source)
    at = xyz[:, ::-1] * np.array(m.a) + np.array(m.b)
    return [(int(np.floor(lo)) - 2, int(np.ceil(hi)) + 3) for lo, hi in zip(at.min(axis=0), at.max(axis=0))]


def say(text):
    print(f"[Albula] {text}", file=sys.stderr, flush=True)


def install():
    import torch
    from haversack import network, pipeline, serve
    from haversack.errors import Cancelled
    from haversack.progress import Reporter
    run, to_input, worth, finite, predict, key = (pipeline.segment, pipeline.to_nnunet_input, pipeline.worth_cropping,
                                                  network.all_finite, network.TorchModel.predict_logits, serve.result_key)

    def mark_of(image):
        """The same for the same scan: a file's digest, or that of an image haversack has read already."""
        if isinstance(image, (str, Path)):
            if not Path(image).is_file():
                return None
            with open(image, "rb") as f:
                return hashlib.file_digest(f, "sha256").hexdigest()
        import SimpleITK as sitk
        h = hashlib.sha256(repr((image.GetSize(), image.GetSpacing(), image.GetOrigin(), image.GetDirection(), image.GetPixelID())).encode())
        h.update(sitk.GetArrayViewFromImage(image).tobytes())
        return h.hexdigest()

    def organs(image, catalog, kw):
        """The organs of this scan and their image, from the last runs when it is the same scan."""
        mark = mark_of(image)
        if mark in _kept:
            return _kept[mark]
        report = Reporter.of(kw.get("progress"), cancel=kw.get("cancel")).nested("read")
        found = organ_boxes(run(image, ORGANS, catalog=catalog, grid=3.0, progress=report,
                                **{k: kw[k] for k in ("weights", "device", "dtype", "models", "cancel") if k in kw}))
        if mark:
            while len(_kept) > 3:
                _kept.pop(next(iter(_kept)))
            _kept[mark] = found
        return found

    def catalog_of(catalog, weights=None):
        if catalog is not None:
            return catalog
        from haversack.ecosystems import EcosystemCatalog
        from haversack.weights import as_store
        return EcosystemCatalog(root=as_store(weights).root)

    def organs_here():
        try:
            return catalog_of(None).installed(ORGANS)
        except Exception:           # noqa: BLE001
            return False

    def segment(image, task, *, catalog=None, probabilities=None, envelope_mm=None, **kw):
        plain = lambda: run(image, task, catalog=catalog, probabilities=probabilities, envelope_mm=envelope_mm, **kw)
        if not isinstance(task, str) or base(task) not in NEEDED or envelope_mm != ENVELOPE_MM or probabilities is not None:
            return plain()
        name, points, t0 = base(task), None, time.perf_counter()
        why = "the organs around these nodes were not all found"
        try:
            if not catalog_of(catalog, kw.get("weights")).installed(ORGANS):
                why = NO_ORGANS
            else:
                boxes, where = organs(image, catalog, kw)
                r = region(boxes, where.GetSize()[::-1], where.GetSpacing()[::-1], name)
                points = r and corners(r, where)
        except Cancelled:
            raise
        except Exception as e:      # noqa: BLE001 - the network itself still runs, on the whole body
            why = "the region of these nodes could not be found"
            say(f"{name}: {type(e).__name__}: {e}")
        looked = time.perf_counter() - t0
        _now.run, out, used, failed = {"points": points} if points else None, None, None, None
        try:
            out = plain()
        except Cancelled:
            raise
        except Exception as e:      # noqa: BLE001
            if not points:          # the plain run failed by itself
                raise
            failed = f"{type(e).__name__}: {e}"
        finally:
            used, _now.run = _now.run, None
        if failed is not None:
            # After the except block, never inside it: the error holds the failed run's scores (haversack's own rule, network.py).
            used, why = None, "the region of these nodes could not be used"
            say(f"{name}: the region failed ({failed}); run again on the whole body")
            gc.collect()
            for d in (torch.cuda, torch.mps):
                if d.is_available():
                    d.empty_cache()
            out = plain()
        out.timings["organs around the nodes"] = looked
        out.timings["total"] = out.timings.get("total", 0) + looked
        done = (used or {}).get("done")
        if points and not done and failed is None:
            why = "the region of these nodes could not be used"
        out.provenance["albula_region"] = ({"limited": True, "rule": RULE, "tiles": done[0], "of": done[1], "organs": ORGANS}
                                           if done else {"limited": False, "why": why})
        say(f"{name}: {done[0]} of {done[1]} tiles" if done else f"{name}: the whole body, since {why}")
        return out

    def to_nnunet_input(*a, **kw):
        x, frame = to_input(*a, **kw)
        if getattr(_now, "run", None):
            _now.run.update(frame=frame, crop=None)
        return x, frame

    def worth_cropping(env, **kw):
        out = worth(env, **kw)
        if getattr(_now, "run", None):
            _now.run["crop"] = out
        return out

    def all_finite(t):
        """Asked by haversack once a fold, on the averaged tiles: where no tile was run there is no answer (0 / 0), and it
        becomes background here, before the check that every answer is a number."""
        c = (getattr(_now, "run", None) or {}).get("covered")
        if c:
            background_outside(t, c)
            _now.run["cleaned"] += 1
        return finite(t)

    def background_outside(t, box):
        for k, (lo, hi) in enumerate(box):
            for s in (slice(0, lo), slice(hi, None)):
                at = [slice(None)] * 4
                at[k + 1] = s
                t[tuple(at)] = 0
                at[0] = 0
                t[tuple(at)] = 1

    def predict_logits(self, x, *, report=None):
        now = getattr(_now, "run", None)
        if not now or "frame" not in now:
            return predict(self, x, report=report)
        shape, crop = tuple(int(n) for n in x.shape[1:]), now["crop"]
        start = crop.start if crop is not None else (0, 0, 0)
        if shape != tuple(crop.extent if crop is not None else now["frame"].model_shape):
            return predict(self, x, report=report)      # not the grid the region was placed on
        box = [(max(0, lo - s), min(n, hi - s)) for (lo, hi), s, n in zip(on_network_grid(now["points"], now["frame"]), start, shape)]
        if any(hi <= lo for lo, hi in box):
            return predict(self, x, report=report)
        # The network's own axis order, and the padding haversack puts around a grid smaller than a tile (half on each side).
        order = self.transpose_forward
        pad = [max(0, int(p) - shape[a]) // 2 for p, a in zip(self.patch, order)]
        inner = [(box[a][0] + q, box[a][1] + q) for a, q in zip(order, pad)]
        P, ours = self.predictor, {}
        slicers = P._internal_get_sliding_window_slicers

        def touching(padded):
            every = slicers(padded)
            some = [s for s in every if all(s[k + 1].start < inner[k][1] and s[k + 1].stop > inner[k][0] for k in range(3))]
            now["covered"] = [(min(s[k + 1].start for s in some), max(s[k + 1].stop for s in some)) for k in range(3)]
            now["cleaned"], ours["tiles"] = 0, (len(some), len(every))
            return some

        P._internal_get_sliding_window_slicers = touching
        try:
            out = predict(self, x, report=report)
            if now["cleaned"] != len(self.fold_params):
                raise RuntimeError("haversack no longer checks its averaged tiles as before")
        finally:
            del P._internal_get_sliding_window_slicers      # the class's own again: a predictor that holds itself is freed late
            now.pop("covered", None)
        with torch.inference_mode():        # as haversack made it
            background_outside(out, box)
        now["done"] = ours["tiles"]
        return out

    def result_key(identity, task, options, weights_versions, *a, **kw):
        """A result limited to its region is never taken for one of the whole body, nor the other way round."""
        # Without the organ network the run is the plain one of the whole body, and kept as that: once it is here, a new run.
        if base(task) in NEEDED and (options or {}).get("envelope_mm") == ENVELOPE_MM and organs_here():
            weights_versions = [*weights_versions, f"albula-region={RULE}"]
        return key(identity, task, options, weights_versions, *a, **kw)

    pipeline.segment, pipeline.to_nnunet_input, pipeline.worth_cropping = segment, to_nnunet_input, worth_cropping
    network.all_finite, network.TorchModel.predict_logits, serve.result_key = all_finite, predict_logits, result_key
