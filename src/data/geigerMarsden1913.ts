/**
 * H. Geiger & E. Marsden, "The Laws of Deflexion of α Particles through Large
 * Angles", Phil. Mag. Series 6, 25 (148), 604–623 (April 1913).
 * Public domain. Transcribed by hand from a scan of the original printing
 * (pages 609–622); values reproduced exactly as printed.
 *
 * Notes on interpretation
 * - Counts are scintillations on a zinc-sulphide screen viewed through a
 *   microscope of fixed field of view, i.e. proportional to dN/dΩ.
 * - The overall normalisation of Table II is arbitrary (source strength,
 *   decay corrections, geometry). Compare *shapes*, or fit one scale factor.
 * - The column the paper labels "N / sin⁴φ/2" is numerically N × sin⁴(φ/2)
 *   (the ratio of N to 1/sin⁴(φ/2)); it is constant if Rutherford is right.
 * - Table II has two series. Series 1 (15°–150°) and series 2 (5°–30°) used
 *   different beam diaphragms / foils, so each series has its own scale.
 *   Foils were 0.45 cm (Ag) and 0.3 cm (Au) air-equivalent in series 1, and
 *   0.45 cm (Ag) and 0.1 cm (Au) in series 2.
 * - The source (Table II) was a glass tube of radium emanation, so the beam
 *   mixed alphas from Rn-222, Po-218 (RaA) and Po-214 (RaC'), slowed by the
 *   glass. The paper argues each group follows the same angular law.
 * - Thickness → metres: p.622 states a gold foil of 1 mm air equivalent had
 *   an actual thickness of 2.1e-5 cm. So for gold, 1 cm air ≈ 2.1 µm.
 */

export interface AngleRow {
  angleDeg: number;
  /** 1/sin⁴(φ/2) as printed. */
  invSin4: number;
  silverN: number | null;
  silverNsin4: number | null;
  goldN: number | null;
  goldNsin4: number | null;
}

export const TABLE_II_SERIES_1: AngleRow[] = [
  { angleDeg: 150, invSin4: 1.15, silverN: 22.2, silverNsin4: 19.3, goldN: 33.1, goldNsin4: 28.8 },
  { angleDeg: 135, invSin4: 1.38, silverN: 27.4, silverNsin4: 19.8, goldN: 43.0, goldNsin4: 31.2 },
  { angleDeg: 120, invSin4: 1.79, silverN: 33.0, silverNsin4: 18.4, goldN: 51.9, goldNsin4: 29.0 },
  { angleDeg: 105, invSin4: 2.53, silverN: 47.3, silverNsin4: 18.7, goldN: 69.5, goldNsin4: 27.5 },
  { angleDeg: 75, invSin4: 7.25, silverN: 136, silverNsin4: 18.8, goldN: 211, goldNsin4: 29.1 },
  { angleDeg: 60, invSin4: 16.0, silverN: 320, silverNsin4: 20.0, goldN: 477, goldNsin4: 29.8 },
  { angleDeg: 45, invSin4: 46.6, silverN: 989, silverNsin4: 21.2, goldN: 1435, goldNsin4: 30.8 },
  { angleDeg: 37.5, invSin4: 93.7, silverN: 1760, silverNsin4: 18.8, goldN: 3300, goldNsin4: 35.3 },
  { angleDeg: 30, invSin4: 223, silverN: 5260, silverNsin4: 23.6, goldN: 7800, goldNsin4: 35.0 },
  { angleDeg: 22.5, invSin4: 690, silverN: 20300, silverNsin4: 29.4, goldN: 27300, goldNsin4: 39.6 },
  { angleDeg: 15, invSin4: 3445, silverN: 105400, silverNsin4: 30.6, goldN: 132000, goldNsin4: 38.4 },
];

export const TABLE_II_SERIES_2: AngleRow[] = [
  { angleDeg: 30, invSin4: 223, silverN: 5.3, silverNsin4: 0.024, goldN: 3.1, goldNsin4: 0.014 },
  { angleDeg: 22.5, invSin4: 690, silverN: 16.6, silverNsin4: 0.024, goldN: 8.4, goldNsin4: 0.012 },
  { angleDeg: 15, invSin4: 3445, silverN: 93.0, silverNsin4: 0.027, goldN: 48.2, goldNsin4: 0.014 },
  { angleDeg: 10, invSin4: 17330, silverN: 508, silverNsin4: 0.029, goldN: 200, goldNsin4: 0.0115 },
  { angleDeg: 7.5, invSin4: 54650, silverN: 1710, silverNsin4: 0.031, goldN: 607, goldNsin4: 0.011 },
  { angleDeg: 5, invSin4: 276300, silverN: null, silverNsin4: null, goldN: 3320, goldNsin4: 0.012 },
];

/** Foil thickness (cm of air equivalent) used for each series. */
export const TABLE_II_FOILS = {
  series1: { silverAirCm: 0.45, goldAirCm: 0.3 },
  series2: { silverAirCm: 0.45, goldAirCm: 0.1 },
};

/** Table I — one raw run, silver foil, 51 h after filling; decay correction 0.683. */
export const TABLE_I_SILVER_EXAMPLE = [
  { angleDeg: 150, withoutFoil: 0.2, withFoil: 4.95, correctedForNatural: 4.75, correctedForDecay: 6.95, invSin4: 1.15, Nsin4: 6.0 },
  { angleDeg: 135, withoutFoil: 2.6, withFoil: 8.3, correctedForNatural: 5.7, correctedForDecay: 8.35, invSin4: 1.38, Nsin4: 6.1 },
  { angleDeg: 120, withoutFoil: 3.8, withFoil: 10.3, correctedForNatural: 6.5, correctedForDecay: 9.5, invSin4: 1.79, Nsin4: 5.3 },
  { angleDeg: 105, withoutFoil: 0.6, withFoil: 10.6, correctedForNatural: 10.0, correctedForDecay: 14.6, invSin4: 2.53, Nsin4: 5.8 },
  { angleDeg: 75, withoutFoil: 0.0, withFoil: 28.6, correctedForNatural: 28.6, correctedForDecay: 41.9, invSin4: 7.25, Nsin4: 5.8 },
  { angleDeg: 60, withoutFoil: 0.3, withFoil: 69.2, correctedForNatural: 68.9, correctedForDecay: 101, invSin4: 16.0, Nsin4: 6.3 },
];

/** Table III — gold, scattering vs thickness (RaC source). */
export const TABLE_III_GOLD_THICKNESS = [
  { foils: 1, airCm: 0.11, N: 21.9, NoverT: 200 },
  { foils: 2, airCm: 0.22, N: 38.4, NoverT: 175 },
  { foils: 5, airCm: 0.51, N: 84.3, NoverT: 165 },
  { foils: 8, airCm: 0.81, N: 121.5, NoverT: 150 },
  { foils: 9, airCm: 0.90, N: 145, NoverT: 160 },
];

/** Table IV — atomic-weight dependence, one run (RaC). */
export const TABLE_IV_ATOMIC_WEIGHT_EXAMPLE = [
  { substance: 'Au', A: 197, airCm: 0.229, Nmin: 133, NperCmAir: 581, A32: 2770, NxA23: 0.21 },
  { substance: 'Sn', A: 119, airCm: 0.441, Nmin: 119, NperCmAir: 270, A32: 1300, NxA23: 0.21 },
  { substance: 'Ag', A: 107.9, airCm: 0.262, Nmin: 51.7, NperCmAir: 198, A32: 1120, NxA23: 0.18 },
  { substance: 'Cu', A: 63.6, airCm: 0.616, Nmin: 71, NperCmAir: 115, A32: 507, NxA23: 0.23 },
  { substance: 'Al', A: 27.1, airCm: 2.05, Nmin: 71, NperCmAir: 34.6, A32: 141, NxA23: 0.24 },
];

/** Table V — atomic-weight dependence, collected (RaC). Ratio = per-cm-air rate / A^{3/2}. */
export const TABLE_V_ATOMIC_WEIGHT_RAC = [
  { substance: 'Au', totalCounted: 850, A32: 2770, ratio: 95 },
  { substance: 'Pt', totalCounted: 200, A32: 2730, ratio: 99 },
  { substance: 'Sn', totalCounted: 700, A32: 1300, ratio: 96 },
  { substance: 'Ag', totalCounted: 800, A32: 1120, ratio: 98 },
  { substance: 'Cu', totalCounted: 600, A32: 507, ratio: 104 },
  { substance: 'Al', totalCounted: 700, A32: 144, ratio: 110 },
];

/** Table VI — atomic-weight dependence, collected (radium emanation source). */
export const TABLE_VI_ATOMIC_WEIGHT_EMANATION = [
  { substance: 'Au', foilsAirCm: [0.52, 0.68], totalCounted: 1200, N: 2400, A32: 2770, NxA23: 0.85 },
  { substance: 'Pt', foilsAirCm: [0.54, 0.625], totalCounted: 1000, N: 2900, A32: 2730, NxA23: 1.05 },
  { substance: 'Sn', foilsAirCm: [0.51, 1.15], totalCounted: 1400, N: 1290, A32: 1300, NxA23: 0.99 },
  { substance: 'Ag', foilsAirCm: [0.38, 0.435], totalCounted: 600, N: 1060, A32: 1120, NxA23: 0.95 },
  { substance: 'Cu', foilsAirCm: [0.495, 0.61], totalCounted: 1300, N: 570, A32: 507, NxA23: 1.12 },
  { substance: 'Al', foilsAirCm: [0.45, 0.52, 1.06], totalCounted: 1600, N: 151, A32: 144, NxA23: 1.05 },
  { substance: 'C', foilsAirCm: [0.55, 0.57], totalCounted: 400, N: 57, A32: 41.6, NxA23: 1.37 },
];

/** Table VII — velocity dependence (gold or silver foil, mica absorbers). */
export const TABLE_VII_VELOCITY = [
  { micaSheets: 0, rangeCm: 5.5, relInvV4: 1.0, Nmin: 24.7, Nv4: 25 },
  { micaSheets: 1, rangeCm: 4.76, relInvV4: 1.21, Nmin: 29.0, Nv4: 24 },
  { micaSheets: 2, rangeCm: 4.05, relInvV4: 1.50, Nmin: 33.4, Nv4: 22 },
  { micaSheets: 3, rangeCm: 3.32, relInvV4: 1.91, Nmin: 44, Nv4: 23 },
  { micaSheets: 4, rangeCm: 2.51, relInvV4: 2.84, Nmin: 81, Nv4: 28 },
  { micaSheets: 5, rangeCm: 1.84, relInvV4: 4.32, Nmin: 101, Nv4: 23 },
  { micaSheets: 6, rangeCm: 1.04, relInvV4: 9.22, Nmin: 255, Nv4: 28 },
];

/**
 * Absolute measurement (p.622): gold foil of 1 mm air equivalent
 * (actual thickness 2.1e-5 cm), RaC alphas (v = 2.06e9 cm/s as quoted),
 * fraction scattered through 45° onto 1 mm² at 1 cm from the foil.
 */
export const ABSOLUTE_GOLD_45DEG = {
  thicknessCm: 2.1e-5,
  angleDeg: 45,
  screenAreaMm2: 1,
  distanceCm: 1,
  quotedVelocityCmPerS: 2.06e9,
  fraction: 3.7e-7,
  conclusion: 'central charge ≈ A/2 elementary charges, ±20%',
};

/** Geiger & Marsden 1909 (Proc. R. Soc. A 82, 495): ~1 in 8000 alphas diffusely reflected from platinum. */
export const REFLECTION_1909_PLATINUM = 1 / 8000;

/** cm of air equivalent → cm of gold (from the paper's own p.622 statement). */
export const GOLD_CM_PER_CM_AIR = 2.1e-4;
