# Rutherford

Classical Monte Carlo of α-particle scattering through a metal foil built from
model atoms (Thomson, Rutherford, …). It compares the simulated statistics with
Geiger & Marsden's 1913 measurements, and runs in the browser on Web Workers.

```bash
npm install
npm run app        # production build + preview, opens and starts a run (fastest)
npm run dev        # dev server with hot reload → http://localhost:5173 (workers run ~3× slower in dev)
npm test           # physics test suite (~40 s)
npm run validate   # prints the numbers behind every physics claim (~2 min)
npm run bench      # per-alpha cost of the worker loop
```

URL flags: `?autorun` starts a run on load; `?noanim` disables the canvas animations.

## The app (v1)

- **Lab view.** A top view of the Geiger–Marsden apparatus. Every alpha deflected by more than 5° flies to a
  zinc-sulphide screen ring and flashes there. Coloured bands accumulate a hit map per atom model. The flashes
  are an honest one-alpha-one-flash sample even when importance sampling is on, because events are thinned
  by their weight. Set "Beam speed" to 3,000 α/s to watch individual events. Press Space to run or stop.
- **Inside one atom.** One atom drawn to scale, with alphas fired through it on orbits from direct
  integration of Newton's equations. The log zoom goes from the whole atom (3 Å) down to the nucleus
  (~75 fm). The impact-parameter slider draws one orbit and reads out the deflection and the closest approach.
- **Plots.** Five panels:
  - angular distribution, with the Rutherford formula and Geiger & Marsden's data
  - ratio to Rutherford's formula (the N·sin⁴ plot)
  - small-angle multiple-scattering core
  - exit-energy spectrum, forward vs backscattered (the Rutherford-backscattering edge at K·E₀)
  - deflection vs impact parameter for the two models
- **Beam.** Choose RaC′ (7.69 MeV), the radium-emanation tube used in 1913 (Rn 5.49 + RaA 6.00 + RaC′ 7.69 MeV),
  or a custom energy. Energy loss in the foil can be toggled.

## How the physics works

Everything is non-relativistic classical mechanics. The units are fm, MeV and c.

| Piece | File | What it does |
|---|---|---|
| Deflection function | `src/physics/deflection.ts` | Finds the CM deflection χ(b) for a central potential by numerical quadrature of the classical orbit integral, then converts it to the lab frame. For a point charge it is the exact hyperbola. |
| Orbit integrator | `src/physics/trajectory.ts` | Integrates Newton's equations with RK4. It produces the orbits to draw, and it independently checks the deflection function. |
| Electrons | `src/physics/electrons.ts` | Treats each alpha–electron collision as an exact two-body Coulomb problem with the electron free and at rest. The kick is capped at m_e/m_α ≈ 1/7300 rad. |
| Atom models | `src/physics/models.ts` | Rutherford (point nucleus + Z electrons). Thomson (uniform +Ze sphere + Z electrons inside it). "Thomson-1911", the uncorrelated estimate Rutherford used. Bare nucleus. Finite-size nucleus. |
| Scatterer | `src/physics/scatterer.ts` | Atom-by-atom kicks for brute-force mode. Mean-square soft kicks: mean field + electron graininess. |
| Energy loss | `src/physics/stopping.ts` | Electronic stopping from NIST ASTAR tables (`src/data/astar.ts`, public domain), Bohr straggling, and recoil loss in close collisions (kinematic factor K). Soft scattering strength comes from exact profiles on an energy grid. |
| Transport | `src/physics/transport.ts` | 3-D transport through a slab. **brute**: every atom with every electron, the ground truth. **mixed**: condensed history as in Geant4. Close collisions are exact; the thousands of soft ones are summed with the central limit theorem, about 1000× faster. Optional importance sampling (ε) for rare backscatter, with weighted and still unbiased histograms. |

Atoms are neutral cells of Wigner–Seitz radius (1.59 Å for gold), so they tile the foil.

## Validation (`npm run validate`, `npm test`)

- **Quadrature χ(b):** matches the Rutherford hyperbola to 1e-8.
- **Direct orbit integration:** matches the hyperbola to 1e-6.
- **Penetrating orbits:** the two methods agree with each other.
- **Thomson sphere, weak-field limit:** matches the analytic impulse approximation.
- **Brute force vs mixed transport:** core widths agree to under 2% for all three models.
- **Simulated dN/dΩ vs n·t·dσ/dΩ (Rutherford, 0.4 µm gold):** 1–5% from 15° to 180°.
- **Geiger & Marsden Table II, gold:** within ±20% with one scale factor per series, over counts spanning 1 to 250,000.
- **Absolute 45° measurement:** reproduced within 20% with Z = 79.
- **Thomson atom:** zero backscatter in 10⁷ alphas. Its largest single-atom deflection is about 0.01°.

**Observed physics effects (all show up in the plain, unweighted simulation):**
- *Plural scattering:* the simulation is above the single-scattering formula below about 10°.
- *Grazing exit near 90°:* a slab is opaque edge-on, so the rate dips there.
- *Electron mean-field cancellation:* it makes the honest Thomson atom scatter about 3× less than Rutherford's 1911 estimate of it.

## Data

`src/data/geigerMarsden1913.ts` holds Tables I–VII and the absolute 45° measurement. They were transcribed from
Geiger & Marsden, *Phil. Mag.* 25, 604 (1913), which is public domain. The file's header covers sources, foils and normalisation.

`src/data/astar.ts` holds the NIST ASTAR stopping powers and CSDA ranges for alphas (0.05–20 MeV) in Au, Pt, Ag, Sn, Cu, Al,
graphite and air. It is US Government work, public domain, retrieved 2026-11-29.

**Energy loss and the other 1913 tables (`npm run validate`, sections 5–8):**
- **Range in air:** ASTAR gives 6.97 cm for 7.69 MeV RaC′ alphas in 15 °C air (accepted value ≈ 6.9–7.0 cm).
- **Air equivalence:** the gold thickness equal to 1 mm of air comes out at 1.88×10⁻⁵ cm; the paper says 2.1×10⁻⁵ cm.
- **Velocity (Table VII):** simulation and data agree down to 2.5 cm range. At the lowest energies the simulation is higher.
- **Atomic weight (Table V):** the data rise more gently towards light elements than the true Z² law predicts (Al: 110 vs 146).
- **Thickness (Table III):** the data's N/T drifts down with thickness, while the simulation (and the paper's own expectation) drifts up.

## Known simplifications

- Electrons are free and at rest during the collision, which is a good approximation at 7.7 MeV. Thomson's electrons are placed at random, not in his rings.
- In brute-force mode, electron kicks at lowered energy use impulse (1/E) scaling.
- The atom view ignores the electrons' (≈10⁻⁴ rad) pull on the drawn orbits.
- The finite nucleus is Coulomb-only, with no nuclear force.
- The foil is amorphous: no crystal channelling.
