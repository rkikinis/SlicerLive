# dcm2niix, its maker's ready-made programs

Stage 1 of the single copy (`~/Albula-v2/ONE-COPY-STAGE-1.md`, sections 3 and 7, piece 4): the second reader of the
image check (database/server/image-check.ts). Here, in Albula's shared vendor folder beside dcmjs, not inside the database
module as the design said: the one list of programs the server may start (programs.ts) is read by every module's
server half and may not point into a module (the build's structure check); the diffusion module will use it from here
too. Ron, 2026-12-05, about 16:55: "A, ship the separate program"; 2026-12-10: "yes, download them".

- **Version:** v1.0.20260724, the version the image-check trial measured (2026-12-05). A newer one exists
  (v1.0.20261029, with fixes for compressed files); moving to it means running the trial again.
- **From:** https://github.com/rordenlab/dcm2niix/releases/tag/v1.0.20260724, downloaded 2026-12-10 with `gh release
  download`. The zip files' SHA-256: mac `d393006d…008f`, win `8310549e…6ada`, lnx `2916a7bc…e06f` (full values in the
  commit message).
- **What is here:**
  - `mac/dcm2niix`: one program for both Mac processors (Intel and Apple). Signed only by the build itself ("ad hoc"),
    not by an Apple developer: macOS refuses it when it carries the quarantine mark of a download (tried 2026-12-10:
    `spctl` "rejected, no usable signature"). Nothing signs it yet: when Albula is packaged for other
    Macs it must be signed with Albula, and tried there (the critic of the image check, finding 10).
  - `windows/dcm2niix.exe` with the Microsoft C++ runtime files its maker ships beside it (Intel and AMD 64-bit).
  - `linux/dcm2niix`: Intel and AMD 64-bit only. **No ARM program for Linux** in this release; a Linux on ARM has no
    image check until one is built from the sources (said to Ron).
  - `license.txt`: the maker's license: BSD 2-clause for dcm2niix, with its line "developed for research purposes only and
    is not a clinical tool"; its parts' own licenses listed. Shipping the programs means reproducing the notice in
    Albula's documentation (its clause 2): Load / Save's acknowledgments name it and point to this file. OpenJPEG and
    CharLS are built into all three programs; their BSD notices are to be shipped beside this one when Albula is
    packaged (their texts not yet here).
