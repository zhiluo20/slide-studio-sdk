# Third-party notices (SDK 0.2.0)

**Reading the dependency table.** Follow the arrows from the core to its runtime dependencies. Only the XML parser needs the character tables. TypeScript runs during development.

```mermaid
flowchart LR
    accTitle: JavaScript runtime dependencies of the core
    accDescr: The SDK uses Zod, fflate and saxes directly. Only saxes imports xmlchars.
    core["SDK core"] --> profiles["Zod<br/>Profiles"]
    core --> zip["fflate<br/>ZIP"]
    core --> xml["saxes<br/>XML parser"]
    xml --> tables["xmlchars<br/>Tables"]
    classDef source fill:#263453,stroke:#263453,color:#fff
    classDef direct fill:#EEF3FF,stroke:#4056B7,color:#263453
    classDef indirect fill:#FFF1E8,stroke:#AA4626,color:#813316
    class core source
    class profiles,zip,xml direct
    class tables indirect
```

---

The SDK's original code is licensed under Apache-2.0. The JavaScript runtime uses three direct dependencies and one transitive dependency, xmlchars. TypeScript is used only for development. A normal `npm pack` does not bundle dependencies. The offline GitHub Release attachment includes the four runtime packages and their notices, including the [saxes upstream license](docs/licenses/saxes-6.0.0-LICENSE.txt) from [v6.0.0](https://github.com/lddubeau/saxes/blob/v6.0.0/LICENSE). The source checkout's `package-lock.json` records the versions and integrity values. Neither the proprietary editor nor the optional adapter is a dependency of the core package.

| Dependency | Locked version | Upstream | Declared license | Use |
| --- | --- | --- | --- | --- |
| [Zod](https://github.com/colinhacks/zod) | 4.6.7 | Colin McDonnell | MIT | Runtime profiles and JSON Schema |
| [fflate](https://github.com/101arrowz/fflate) | 0.8.4 | Arjun Barrett | MIT | ZIP exchange |
| [saxes](https://github.com/lddubeau/saxes) | 6.0.0 | Louis-Dominique Dubeau | ISC | Static XML fragment validation |
| [xmlchars](https://github.com/lddubeau/xmlchars) | 2.2.0 | Louis-Dominique Dubeau | MIT | XML character tables for saxes |
| [TypeScript](https://github.com/microsoft/TypeScript) | 6.0.3 | Microsoft | Apache-2.0 | Development-only declaration checks |

The Python runtime uses only its standard library. No font files, creative templates, stock media, models, proprietary application binaries or Blender installation are included. The SDK license does not replace licenses for assets supplied by authors. Retain the notices for any dependencies and assets you distribute. See [Acknowledgements](ACKNOWLEDGEMENTS.md) for link-only credits.
