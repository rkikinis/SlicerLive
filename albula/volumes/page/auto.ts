// AUTO: A WINDOW AND LEVEL FROM A VOLUME'S OWN VALUES (Albula version 2, step 4, part 2a). Carried unchanged in what it
// computes from version 1's logic/window-level.ts (autoWindowLevel, histogramPercentiles), which ported Slicer's
// vtkMRMLScalarVolumeDisplayNode::CalculateAutoLevels: the values at the 0.1% and 99.9% points of the volume's
// histogram (vtkImageHistogramStatistics, auto-range percentiles 0.1 and 99.9, no expansion); window = high - low, level
// = their middle. Unit bins for whole numbers, 1000 for floats; a volume of more than 4 million voxels is read at an
// even step (version 1: "parity holds"). Kept here, not imported, because version 2's code reaches nothing outside
// albula/ (the build's own tests build a copy of albula/ alone; 2026-11-17, the import failed them). Measured with
// version 1's function on the 836 MB CT: 90-101 ms; the small MR 2-3 ms (Deno).

export type Scalars = Int8Array | Uint8Array | Int16Array | Uint16Array | Int32Array | Uint32Array | Float32Array | Float64Array;

/** The values at the `loP` and `hiP` points of the histogram. */
export function histogramPercentiles(data: Scalars, loP = 0.001, hiP = 0.999): [number, number] {
  const n = data.length;
  if (n === 0) return [0, 1];
  const step = n > 4_000_000 ? Math.floor(n / 4_000_000) : 1;
  let mn = Infinity, mx = -Infinity;
  for (let i = 0; i < n; i += step) { const v = data[i]; if (v < mn) mn = v; if (v > mx) mx = v; }
  if (mx <= mn) return [mn, mn];
  const whole = !(data instanceof Float32Array || data instanceof Float64Array);
  const bins = whole ? Math.min(mx - mn + 1, 1 << 16) : 1000;
  const scale = (bins - 1) / (mx - mn);
  const hist = new Float64Array(bins);
  let total = 0;
  for (let i = 0; i < n; i += step) { hist[Math.round((data[i] - mn) * scale)]++; total++; }
  const at = (frac: number): number => {
    const target = frac * total;
    let c = 0;
    for (let b = 0; b < bins; b++) { c += hist[b]; if (c >= target) return mn + b / scale; }
    return mx;
  };
  return [at(loP), at(hiP)];
}

/** Slicer's Auto: the window and level spanning the 0.1% to 99.9% points of the volume's values. */
export function autoWindowLevel(data: Scalars): { window: number; level: number } {
  const [lo, hi] = histogramPercentiles(data, 0.001, 0.999);
  return { window: Math.max(1e-6, hi - lo), level: (lo + hi) / 2 };
}
