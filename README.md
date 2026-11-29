<div align="center">

# Rutherford

**Re-run the gold foil experiment that discovered the atomic nucleus,<br>one alpha particle at a time, in your browser.**

[![Try it live](https://img.shields.io/badge/%E2%96%B6%20try%20it%20live-rshrj.github.io%2Frutherford-e4291b?style=for-the-badge&labelColor=111111)](https://rshrj.github.io/rutherford/?autorun)

![Runs in the browser](https://img.shields.io/badge/runs_in-the_browser-e4291b?style=flat-square&labelColor=111111)
![1.1M alphas per second](https://img.shields.io/badge/speed-1.1M_%CE%B1%2Fs-e4291b?style=flat-square&labelColor=111111)
![Checked against Geiger and Marsden 1913](https://img.shields.io/badge/checked_against-Geiger_%26_Marsden_1913-e4291b?style=flat-square&labelColor=111111)
<br>
![TypeScript](https://img.shields.io/badge/TypeScript-111111?style=flat-square&logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-111111?style=flat-square&logo=vite&logoColor=white)
![Web Workers](https://img.shields.io/badge/Web_Workers-111111?style=flat-square)
[![CI](https://img.shields.io/github/actions/workflow/status/rshrj/rutherford/ci.yml?branch=main&style=flat-square&label=CI&labelColor=111111)](https://github.com/rshrj/rutherford/actions/workflows/ci.yml)
![Vitest](https://img.shields.io/badge/tested_with-Vitest-111111?style=flat-square&logo=vitest&logoColor=white)
[![MIT license](https://img.shields.io/badge/license-MIT-111111?style=flat-square)](LICENSE)

<br>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/hero-dark.png">
  <img src="docs/media/hero-light.png" alt="The Rutherford app: a top view of the 1913 apparatus next to alpha orbits around a gold nucleus" width="100%">
</picture>

</div>

> *"It was quite the most incredible event that has ever happened to me in my life. It was almost as incredible
> as if you fired a 15-inch shell at a piece of tissue paper and it came back and hit you."*
>
> **Ernest Rutherford**, on Geiger and Marsden's alphas bouncing back off gold foil

In 1909 nobody expected an alpha particle to bounce off a thin sheet of metal. The atom was supposed to be
Thomson's "plum pudding", a soft blob of positive charge with electrons dotted through it. Then Geiger and
Marsden saw roughly 1 in 8,000 alphas turned back by more than 90°, and Rutherford worked out that the atom
must have a tiny, heavy nucleus.

This project rebuilds that experiment from first principles. Build a foil out of model atoms, fire millions
of alphas through it, and check the results against the real counts Geiger and Marsden published in 1913.
No precomputed answers, just classical mechanics, Coulomb's law and a lot of random numbers.

## Quick start

The fastest way in is the [live version](https://rshrj.github.io/rutherford/?autorun): it opens and starts a run straight away.

To run it locally:

```bash
npm install
npm run app
```

That builds, opens the app and starts a run straight away. Press **Space** to run or stop.

## Watch it happen

<table>
<tr>
<td width="50%" valign="top">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/lab-dark.gif">
  <img src="docs/media/lab-light.gif" alt="Alphas leave the source, pass through the gold foil and flash on the circular screen">
</picture>

**The lab, from above.** Every alpha deflected past 5° flies to the zinc sulphide screen and flashes where
it lands. Red is the Rutherford atom, blue is Thomson's. Thomson's alphas never leave the 0° mark, Rutherford's light up the
whole ring.

</td>
<td width="50%" valign="top">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/atom-dark.png">
  <img src="docs/media/atom-light.png" alt="Hyperbolic alpha orbits bending around a gold nucleus">
</picture>

**Inside one atom.** Real orbits integrated from Newton's equations, with a log zoom from the whole atom
(3 Å) down to the nucleus (~75 fm). Drag the impact parameter and read off the deflection and closest
approach.

</td>
</tr>
</table>

| | Thomson's atom | Rutherford's atom |
|---|:---:|:---:|
| **Alphas fired** | 10,000,000 | 10,000,000 |
| **Bounced back past 90°** | **0** | **1 in 38,000** |
| **Largest kick from one atom** | ~0.01° | up to 180° |

<sub>One 20 second run, 0.63 µm gold foil, 7.69 MeV alphas.</sub>

## Does it actually match 1913?

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/full-dark.png">
  <img src="docs/media/full-light.png" alt="Simulated angular distribution in red lying on top of Geiger and Marsden's 1913 data points" width="100%">
</picture>

Red dots are the simulation, black outlines are Geiger and Marsden's measurements, over counts spanning
1 to 250,000. The Thomson atom (blue) never makes it past a couple of degrees.

| Check | Result |
|---|---|
| Geiger and Marsden Table II, gold | Within ±20% with one scale factor per series |
| Absolute 45° measurement | Reproduced within 20% using Z = 79 |
| Simulated dN/dΩ vs n·t·dσ/dΩ (Rutherford, 0.4 µm gold) | 1 to 5% from 15° to 180° |
| Thomson atom | Zero backscatter in 10⁷ alphas |
| Range of RaC′ alphas in 15 °C air | 6.97 cm (accepted value 6.9 to 7.0 cm) |

The places where it *doesn't* follow the textbook formula are real physics the simulation finds on its own:

<table>
<tr>
<td width="50%" valign="top">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/ratio-dark.png">
  <img src="docs/media/ratio-light.png" alt="Ratio of simulation to Rutherford's formula against angle">
</picture>

**Plural scattering** pushes the counts above the formula below about 10°. **Grazing exit** makes the
rate dip near 90°, because a slab is opaque edge-on.

</td>
<td width="50%" valign="top">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/core-dark.png">
  <img src="docs/media/core-light.png" alt="Small-angle multiple scattering core for both atom models">
</picture>

**Electron mean-field cancellation.** An honest Thomson atom scatters about 3× less than Rutherford's own
1911 estimate of it.

</td>
</tr>
</table>

<details>
<summary><b>Full validation list</b></summary>

Numerical methods:

- **Quadrature χ(b):** matches the Rutherford hyperbola to 1e-8.
- **Direct orbit integration:** matches the hyperbola to 1e-6.
- **Penetrating orbits:** the two methods agree with each other.
- **Thomson sphere, weak-field limit:** matches the analytic impulse approximation.
- **Brute force vs mixed transport:** core widths agree to under 2% for all three models.

Energy loss and the other 1913 tables (`npm run validate`, sections 5 to 8):

- **Air equivalence:** the gold thickness equal to 1 mm of air comes out at 1.88×10⁻⁵ cm; the paper says 2.1×10⁻⁵ cm.
- **Velocity (Table VII):** simulation and data agree down to 2.5 cm range. At the lowest energies the simulation is higher.
- **Atomic weight (Table V):** the data rise more gently towards light elements than the true Z² law predicts (Al: 110 vs 146).
- **Thickness (Table III):** the data's N/T drifts down with thickness, while the simulation (and the paper's own expectation) drifts up.

</details>

## What else is in there

- **Five atom models:** Rutherford, Thomson, Rutherford's 1911 estimate of Thomson, a bare nucleus and a finite-size nucleus.
- **Seven foils:** gold, silver, platinum, tin, copper, aluminium and carbon, plus the two 1913 gold foil presets.
- **The real 1913 beam:** RaC′ (7.69 MeV), the radium emanation tube (Rn 5.49 + RaA 6.00 + RaC′ 7.69 MeV), or any energy you like.
- **Energy loss** in the foil from NIST tables, which you can switch off, and an exit energy spectrum showing the backscattering edge at K·E₀.
- **Importance sampling** that fills in rare backscatter about 10⁴× faster, with unbiased weighted histograms. The lab flashes stay an honest one-alpha-one-flash sample.
- **Up to a billion alphas per model.** Set "Beam speed" to 3,000 α/s to follow single events instead.

## Commands

| Command | What it does |
|---|---|
| `npm run app` | Production build and preview, auto-starts a run (fastest) |
| `npm run dev` | Dev server with hot reload at http://localhost:5173 (workers run ~3× slower) |
| `npm test` | Physics test suite (~40 s) |
| `npm run validate` | Prints the numbers behind every physics claim above (~2 min) |
| `npm run bench` | Per-alpha cost of the worker loop |

URL flags: `?autorun` starts a run on load, `?noanim` turns off the canvas animations.

## How the physics works

Everything is non-relativistic classical mechanics, in units of fm, MeV and c. Atoms are neutral cells with
the Wigner–Seitz radius (1.59 Å for gold), so they tile the foil.

<details>
<summary><b>Module by module</b></summary>

| Piece | File | What it does |
|---|---|---|
| Deflection function | `src/physics/deflection.ts` | Finds the CM deflection χ(b) for a central potential by numerical quadrature of the classical orbit integral, then converts it to the lab frame. For a point charge it is the exact hyperbola. |
| Orbit integrator | `src/physics/trajectory.ts` | Integrates Newton's equations with RK4. It produces the orbits to draw, and it independently checks the deflection function. |
| Electrons | `src/physics/electrons.ts` | Treats each alpha–electron collision as an exact two-body Coulomb problem with the electron free and at rest. The kick is capped at m_e/m_α ≈ 1/7300 rad. |
| Atom models | `src/physics/models.ts` | Rutherford (point nucleus + Z electrons). Thomson (uniform +Ze sphere + Z electrons inside it). "Thomson-1911", the uncorrelated estimate Rutherford used. Bare nucleus. Finite-size nucleus. |
| Scatterer | `src/physics/scatterer.ts` | Atom-by-atom kicks for brute-force mode. Mean-square soft kicks: mean field + electron graininess. |
| Energy loss | `src/physics/stopping.ts` | Electronic stopping from NIST ASTAR tables (`src/data/astar.ts`, public domain), Bohr straggling, and recoil loss in close collisions (kinematic factor K). Soft scattering strength comes from exact profiles on an energy grid. |
| Transport | `src/physics/transport.ts` | 3-D transport through a slab. **brute**: every atom with every electron, the ground truth. **mixed**: condensed history as in Geant4. Close collisions are exact; the thousands of soft ones are summed with the central limit theorem, about 1000× faster. Optional importance sampling (ε) for rare backscatter, with weighted and still unbiased histograms. |

</details>

<details>
<summary><b>Known simplifications</b></summary>

- Electrons are free and at rest during the collision, which is a good approximation at 7.7 MeV. Thomson's electrons are placed at random, not in his rings.
- In brute-force mode, electron kicks at lowered energy use impulse (1/E) scaling.
- The atom view ignores the electrons' (≈10⁻⁴ rad) pull on the drawn orbits.
- The finite nucleus is Coulomb-only, with no nuclear force.
- The foil is amorphous: no crystal channelling.

</details>

## Data sources

- **`src/data/geigerMarsden1913.ts`:** Tables I to VII and the absolute 45° measurement, transcribed from
  Geiger & Marsden, *Phil. Mag.* 25, 604 (1913), which is public domain. The file header covers sources,
  foils and normalisation.
- **`src/data/astar.ts`:** NIST ASTAR stopping powers and CSDA ranges for alphas (0.05 to 20 MeV) in Au, Pt,
  Ag, Sn, Cu, Al, graphite and air. US Government work, public domain, retrieved 2026-11-29.

## Built with

TypeScript, Vite and Web Workers. No physics libraries, no frameworks: the solvers, transport and plots
are all written from scratch.

## Contributing and citing

Bug reports, physics questions and pull requests are welcome, see [CONTRIBUTING.md](CONTRIBUTING.md).
If you use this in teaching or writing, GitHub's **Cite this repository** button (from
[`CITATION.cff`](CITATION.cff)) gives you a ready-made reference.

## License

[MIT](LICENSE). The 1913 data and the NIST tables are public domain, see [Data sources](#data-sources).
