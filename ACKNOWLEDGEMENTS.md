# Acknowledgements / 致谢

<img align="right" src="docs/brand/sdk.png" width="64" alt="Slide Studio SDK">

Slide Studio SDK is developed by Zhi Luo (罗志). We thank the following contributors and communities. These are **link-only acknowledgements for the broader Slide Studio project**, not a declaration that their work is bundled by the SDK, nor an endorsement by them. The SDK ships original examples. See [Third-party notices](THIRD_PARTY_NOTICES.md) for its JavaScript dependencies.

## Where to find a credit / 署名索引

```mermaid
flowchart LR
    accTitle: Find the right credit record
    accDescr: Cite the SDK using CITATION.cff. Look up designers and creators in the two credit registers. Check dependency notices separately.
    software["SDK author"] --> citation["CITATION.cff"]
    typefaces["Font authors"] --> fonts["FONT-CREDITS.csv"]
    works["Creative works"] --> community["COMMUNITY-CREDITS.csv"]
    packages["JS dependencies"] --> notices["THIRD_PARTY_NOTICES.md"]
    classDef subject fill:#263453,stroke:#263453,color:#fff
    classDef record fill:#EEF3FF,stroke:#4056B7,color:#263453
    classDef terms fill:#FFF1E8,stroke:#AA4626,color:#813316
    class software,typefaces,works,packages subject
    class citation,fonts,community record
    class notices terms
```

[Cite the SDK](CITATION.cff) · [Font authors](docs/FONT-CREDITS.csv) · [Creative works](docs/COMMUNITY-CREDITS.csv) · [Dependency notices](THIRD_PARTY_NOTICES.md)

**Finding a credit · 署名索引**

Search **Font credits** by family name (79 families) or **Community creative credits** by title or creator (5,149 records). In the raw community CSV, line 1 is the header.

| Community | CSV lines |
| --- | ---: |
| Codrops | 2–1101 |
| Ludion | 1102–1125 |
| React Bits | 1126–1348 |
| Uiverse | 1349–5150 |

## Gallery and examples

[Afterglow and Quarterly brief](examples/featured.mjs) and [Tidal Harbor](examples/harbor.mjs) draw the illustrated pages with editable text, shapes and gradients. The examples use fictional data. Afterglow records its design references in the slide notes; it does not embed the reference artwork.

The eight bilingual **App picks** are static previews from Slide Studio, not SDK templates. They show the app’s own layers, original line art and [Poly Haven](https://polyhaven.com/license) CC0 textures. The previews and project icons do not grant rights to the editor, its source assets or either mark. See [NOTICE](NOTICE).

## Software, tools and technical references

| Project | Authors / contributors | Source |
|---|---|---|
| ZIPFoundation | Thomas Zoechling and contributors | [ZIPFoundation](https://github.com/weichsel/ZIPFoundation) |
| WOFF2 | The WOFF2 authors | [Google WOFF2](https://github.com/google/woff2) |
| Codex App Server | OpenAI and Codex contributors | [OpenAI Codex](https://github.com/openai/codex) |
| SwiftCUA | V1ki and contributors | [SwiftCUA](https://github.com/V1ki/swift-computer-use) |
| MCP for Blender | Siddharth Ahuja and contributors | [MCP for Blender](https://github.com/ahujasid/mcp-for-blender) |
| Node.js | Node.js contributors | [Node.js](https://github.com/nodejs/node) |
| reveal.js | Hakim El Hattab and contributors | [reveal.js](https://github.com/hakimel/reveal.js), ecosystem reference only |
| Slidev | Anthony Fu and contributors | [Slidev](https://github.com/slidevjs/slidev), ecosystem reference only |

## Creative work and independent creators

| Community / work | Credit | Source |
|---|---|---|
| Uiverse | Uiverse community and individual component creators | [Uiverse](https://uiverse.io/) |
| React Bits | David Haz and contributors | [React Bits](https://reactbits.dev/) |
| Ludion | Individual creators including Lattice_Node | [Ludion](https://ludion.ai/) |
| Codrops | Codrops and individual designers/developers | [Codrops Creative Hub](https://tympanus.net/codrops/hub/all/) |
| Codevember 2026 | Jaume Sanchez (spite) | [Original project](https://github.com/spite/codevember-2026) |
| Codevember 2026 | Ricardo Cabello (mrdoob) | [Original project](https://github.com/mrdoob/codevember-2026) |
| Organic mesh gradient design inspiration | Tushti Sachdeva | [Designer portfolio](https://dribbble.com/tushtisachdeva) |
| Rim light gradient mesh inspiration | Original work (author not yet verified; link preserved) | [Original work](https://dribbble.com/shots/28002032-Rim-Light-gradient-mesh) |
| Photography | Unsplash photographers; individual photos require their own credit | [Unsplash](https://unsplash.com/) |

## Typography and speech research

- [Inter](https://github.com/rsms/inter): Rasmus Andersson and the Inter Project Authors.
- [Source Han Sans](https://github.com/adobe-fonts/source-han-sans): Adobe and contributors.
- [pyannote Community-1](https://huggingface.co/pyannote/speaker-diarization-community-1): the pyannote team; [Core ML conversion by Fluid Inference](https://huggingface.co/FluidInference/speaker-diarization-coreml).
- Alexis Plaquet and Hervé Bredin, *Powerset multi-class cross entropy loss for neural speaker diarization*, Interspeech 2023.
- Hongji Wang et al., *WeSpeaker: A research and production oriented speaker embedding learning toolkit*, ICASSP 2023.
- Federico Landini, Ján Profant, Mireia Diez and Lukáš Burget, *Bayesian HMM clustering of x-vector sequences (VBx) in speaker diarization: theory, implementation and analysis on standard tasks*, Computer Speech & Language, 2022. [arXiv:2012.14952](https://arxiv.org/abs/2012.14952).

For font authors and exact recorded source references, see [Font credits](docs/FONT-CREDITS.csv). For individual creative works, see [Community creative credits](docs/COMMUNITY-CREDITS.csv), a link-only credit register derived from the broader project’s recorded public source metadata. The entries do not assert that all works are open source, and do not establish redistribution or commercial-use rights. No font, speech model or creative component is redistributed in this SDK. Catalog items have their own authors and source terms; a credit is not proof of redistribution permission. Any future example that embeds an upstream asset must preserve title, creator, original source, exact applicable license and modification information.

If you have created a component or resource used by Slide Studio and its acknowledgement needs correcting, please open an issue with the original public source. Thank you for helping build a more open presentation ecosystem.
