// THE MAKER OF SEGMENTATIONS' WORKING COPIES, A PROGRAM OF ITS OWN (Albula version 2, 2026-11-24; LABELS-COPY-PLAN.md
// step 3, "where the memory goes"). Started by the Databases module's job (database/server/label-copies.ts), which hands
// it one segmentation a line on its input and reads one line of answer each; it ends when its input ends.
//
// WHY A PROGRAM AND NOT THE SERVER: a label map is as many bytes as its scan has voxels, and memory of that size, once
// given back by the code, is kept by the process and not returned to the computer (measured: 5 GB held after 20
// readings). The maps live and die here; the server never holds one. The job ends this program once it holds too much
// and starts another.
//
// This file only puts together, as server.ts does for the server: the I/O module's reading, through the catalog of
// services at the versions the Databases module asks for, and the Databases module's making of one copy. It may read
// anywhere and write only where the copies of the one database go (the limits it is started with).

import { Services } from "./core/services.ts";
import type { Catalog } from "./catalog.ts";
import { offerIo } from "./io/server/offers.ts";
import type { IoOffers } from "./io/server/declaration.ts";
import { askWith } from "./database/server/asks.ts";
import type { DatabaseAsks } from "./database/server/declaration.ts";
import { type LabelCopyItem, type LabelCopyMade, MAKER_SAYS, makeLabelCopy } from "./database/server/label-copies.ts";

if (import.meta.main) {
  const services = new Services<Catalog>();
  offerIo(services.posterFor<IoOffers>("the I/O module"));
  const ask = askWith(services.askerFor<DatabaseAsks>());
  const asks = {
    read: (file: string, g: { dims: [number, number, number]; ijkToRAS: number[]; slices?: number[][] }) => ask("read a DICOM segmentation onto a scan's grid", 2)(file, g),
    reader: () => ask("name the reader of DICOM segmentations", 1)(),
    drawnOn: (file: string) => ask("say what a DICOM segmentation was drawn on", 2)(file),
  };
  // ENDS WHEN THE PROGRAM THAT STARTED IT IS GONE (the step's critic, finding 2: "No orphans"): its input ending says so
  // when it is between segmentations; while it works on one, this looks every two seconds.
  const starter = Deno.ppid;
  setInterval(() => { if (Deno.ppid !== starter) Deno.exit(0); }, 2000);
  const say = (did: LabelCopyMade) => console.log(MAKER_SAYS + JSON.stringify({ did, holds: Deno.memoryUsage().rss }));
  let rest = "";
  for await (const chunk of Deno.stdin.readable.pipeThrough(new TextDecoderStream())) {
    rest += chunk;
    for (let at = rest.indexOf("\n"); at >= 0; at = rest.indexOf("\n")) {
      const line = rest.slice(0, at);
      rest = rest.slice(at + 1);
      if (!line.trim()) continue;
      try {
        const job = JSON.parse(line) as { root: string; item: LabelCopyItem; files: string[] };
        say(await makeLabelCopy(job.root, job.item, job.files, asks));
      } catch (e) {
        say({ failed: (e as Error).message });
      }
    }
  }
  Deno.exit(0);
}
