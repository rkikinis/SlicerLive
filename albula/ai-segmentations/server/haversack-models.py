"""haversack started with more models: published nnU-Net models haversack's own catalogs do not have yet.

Albula version 2, 2026-12-22 (Ron: "yes b2"; UPDATE-SCHEDULE.md and qa/2026-12-22-haversack-0.17 in version 2's folder).
Albula's start (tools/haversack-start.ts) runs this file with haversack's own Python instead of haversack's command; it puts
one more catalog on haversack's list, then calls haversack's command line as it is. So such a model runs through haversack's
server like any other: its model files got at the first run, the queue, Stop, the progress, the record.

ITS SECOND JOB (2026-12-22, evening): the lymph node networks only where their nodes lie (lymph_node_regions.py, put in below).
So THIS FILE STAYS until haversack does both by itself.

THE EXTRA CATALOG IS TO BE TAKEN OUT when haversack's server takes a model folder or a Hugging Face model by itself (asked of Mike Halle,
2026-12-22). It touches one private name of haversack's, `_NNUNET_CATALOGS` (ecosystems.py); a haversack where that has
changed starts without this catalog, said in its log, never not at all.

A MODEL HERE is pinned: one revision of its repository, and the sha256 of every file, checked before it is put in place.
The files land where haversack keeps its models, in a folder of this catalog's own (`dkfz`).
"""
import hashlib
import importlib.util
import os
import shutil
import sys
import tempfile
from pathlib import Path

_HUB = "https://huggingface.co"

MODELS = {
    # Read from the model's own page and files, 2026-12-22.
    "175_coronaries": {
        "repository": "MIC-DKFZ/nnUNet_imagecas",
        "url": f"{_HUB}/MIC-DKFZ/nnUNet_imagecas",
        "tag": "b5f926b5d408646c659e65dc4ccd2ecbec8bf8e5",
        # Its folder on this computer carries the revision: a later one is got anew, never taken for this one.
        "folder": "Dataset175_ImageCAS_b5f926b5",
        "path": "Dataset175_ImageCAS",
        "model": "nnUNetTrainer__nnUNetResEncUNetLPlans__3d_fullres",
        "files": {
            "dataset.json": (816, "408babbc7ecacdf95418c143056715c33937d57c6d6bb2a6666763fadb6bc942"),
            "plans.json": (16354, "95f8c7291b4c9f77adce5c1f1d11b0afe864859dd32aef7ff12a03e4fc649c02"),
            "dataset_fingerprint.json": (156835, "4143b4b8ad902212c1add4301745fa0a0c251a6fe432d391245edcd1a430376e"),
            "fold_all/checkpoint_final.safetensors": (205225741, "69a71ddc4b116e507180b9d0be2cff632967031ed0befad3bb82856b18a95eb9"),
        },
        "modality": "CT",
        "structures": ["coronary artery"],
        "license": "CC-BY-NC-4.0",
        "description": "Coronary arteries on CT angiography; trained on the 1000 scans of ImageCAS",
    },
}

ATTRIBUTION = {
    "title": "nnU-Net models of the German Cancer Research Center (DKFZ)",
    "description": "published by nnU-Net's makers on Hugging Face",
    "group": "Division of Medical Image Computing (MIC), German Cancer Research Center (DKFZ)",
    "repository": f"{_HUB}/MIC-DKFZ/nnUNet_imagecas",
    "license": {"weights": "CC-BY-NC-4.0", "url": "https://creativecommons.org/licenses/by-nc/4.0/"},
    # The model page asks for these two and nnU-Net's own paper, which haversack adds for its engine.
    "cite": [
        {"title": "ImageCAS: A large-scale dataset and benchmark for coronary artery segmentation based on computed "
                  "tomography angiography images",
         "authors": "Zeng A, Wu C, Lin G, et al.", "journal": "Computerized Medical Imaging and Graphics 109, 102287",
         "year": 2023, "doi": "10.1016/j.compmedimag.2023.102287"},
        {"title": "nnU-Net Revisited: A Call for Rigorous Validation in 3D Medical Image Segmentation",
         "authors": "Isensee F, Wald T, Ulrich C, Baumgartner M, Roy S, Maier-Hein K, Jaeger PF", "journal": "MICCAI",
         "year": 2024, "doi": "10.1007/978-3-031-72114-4_47"},
    ],
}


def add_catalog() -> None:
    """The catalog `dkfz` on haversack's list, and who made it."""
    from haversack import attribution, ecosystems, fetchlib
    from haversack.errors import InputError, ModelNotFound
    from haversack.progress import InstallProgress
    from haversack.weights_fetch import _write_sidecar, installed_version

    class DKFZEcosystem(ecosystems.ZipManifestEcosystem):
        """haversack's catalog of downloaded nnU-Net models; only the download differs: loose files, not a zip."""

        name = bucket = "dkfz"
        description = ATTRIBUTION["title"]
        generator = "Albula's haversack-models.py"

        def __init__(self):
            self._entries = MODELS

        def info(self, task, root):
            out = super().info(task, root)
            out.setdefault("structures", list(MODELS[task]["structures"]))
            return out

        def label_version(self, task):
            return {"tag": MODELS[task]["tag"]}

        def _resolved(self, task, root):
            """Here only when every file is, at its size: one lost is got again, not run without."""
            model = self._folder(task, root) / MODELS[task]["model"]
            whole = all((model / n).is_file() and (model / n).stat().st_size == size
                        for n, (size, _) in MODELS[task]["files"].items())
            return super()._resolved(task, root) if whole else None

        def _ensure_locked(self, task, root, progress=None, version=None):
            entry = MODELS[task]
            if version is not None and version != entry["tag"]:
                raise ModelNotFound(f"{task}@{version}: only {entry['tag']} is offered")
            if self.materialized(task, root):
                return
            folder = self._folder(task, root)
            ours = (installed_version(folder) or {}).get("tag") == entry["tag"]
            if folder.exists() and not ours:    # not put there by this file: never removed (haversack's own rule)
                raise ModelNotFound(f"{folder} exists but is not a complete install of this model - remove it to install")
            say = InstallProgress.of(progress)
            total, done = sum(size for size, _ in entry["files"].values()), 0
            say.download(0, total, "downloading the model files")
            ecosystems._sweep_install_debris(folder.parent)
            staging = Path(tempfile.mkdtemp(dir=folder.parent, prefix=".install-"))
            try:
                for name, (size, sha256) in entry["files"].items():
                    out = staging / entry["model"] / name
                    out.parent.mkdir(parents=True, exist_ok=True)
                    url = f"{_HUB}/{entry['repository']}/resolve/{entry['tag']}/{entry['path']}/{entry['model']}/{name}"
                    digest, got = hashlib.sha256(), 0
                    try:
                        with fetchlib.open(url, timeout=60) as r, open(out, "wb") as f:
                            while chunk := r.read(1 << 20):
                                got += len(chunk)
                                if got > size:
                                    break
                                f.write(chunk)
                                digest.update(chunk)
                                say.download(done + got, total, "downloading the model files")
                    except OSError as e:
                        raise InputError(f"weights download failed: {name}: {e}") from e
                    if got < size:
                        raise InputError(f"weights download failed: {name}: {got} of {size} bytes came (the connection "
                                         "ended early, or another page answered in the file's place)")
                    if got != size or digest.hexdigest() != sha256:
                        raise InputError(f"{name}: not the file this model was tested with (its size or sha256 differs)")
                    done += size
                _write_sidecar(staging, task, entry["tag"], {"url": entry["url"]},
                               entry["files"]["fold_all/checkpoint_final.safetensors"][1])
                if ours:                        # a file of it was lost: the whole one in its place
                    shutil.rmtree(folder)
                os.replace(staging, folder)
            finally:
                shutil.rmtree(staging, ignore_errors=True)

    if any(c.name == DKFZEcosystem.name for c in ecosystems._NNUNET_CATALOGS):
        # haversack refuses two catalogs of one name and would not start at all
        raise RuntimeError("haversack has a catalog named dkfz of its own now: that part of this file can go")
    attribution.load()["ecosystems"]["dkfz"] = ATTRIBUTION
    ecosystems._NNUNET_CATALOGS = (*ecosystems._NNUNET_CATALOGS, DKFZEcosystem)


try:
    add_catalog()
except Exception as e:      # noqa: BLE001 - another haversack: its own models still run
    print(f"[Albula] the models of haversack-models.py are not offered: {type(e).__name__}: {e}", file=sys.stderr)

try:
    # From this folder, by its place: Python is started alone (-I), and nothing is left beside the source files.
    spec = importlib.util.spec_from_file_location("lymph_node_regions", Path(__file__).with_name("lymph_node_regions.py"))
    lymph_node_regions = importlib.util.module_from_spec(spec)
    was, sys.dont_write_bytecode = sys.dont_write_bytecode, True
    spec.loader.exec_module(lymph_node_regions)
    sys.dont_write_bytecode = was
    lymph_node_regions.install()
except Exception as e:      # noqa: BLE001 - another haversack: the lymph node networks run on the whole body, as they did
    print(f"[Albula] the lymph node networks look at the whole body: {type(e).__name__}: {e}", file=sys.stderr)

if __name__ == "__main__":
    from haversack.cli import main
    sys.exit(main())
