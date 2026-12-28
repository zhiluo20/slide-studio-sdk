# Adapter dependency notices

**Where to find the notices.** The two MIT texts below cover the protocol library and the input validator. For the bundled Slide Studio SDK, keep the notices shipped with that SDK.

```mermaid
flowchart LR
    accTitle: Which notices travel with the adapter
    accDescr: The protocol SDK and Zod have separate MIT notices in this file. The bundled Slide Studio SDK retains its own notices.
    protocol["Protocol SDK"] --> first["MIT · Anthropic, PBC"]
    validation["Zod"] --> second["MIT · Colin McDonnell"]
    core["Slide Studio SDK"] --> own["Core notices"]
    classDef library fill:#263453,stroke:#263453,color:#fff
    classDef here fill:#EEF3FF,stroke:#4056B7,color:#263453
    classDef separate fill:#FFF1E8,stroke:#AA4626,color:#813316
    class protocol,validation,core library
    class first,second here
    class own separate
```

---

The optional adapter uses the two npm packages below directly. The same-version Slide Studio SDK is Apache-2.0 and includes its own notices. The GitHub Release attachment bundles the local SDK and the locked runtime packages, including their upstream license files. The source checkout’s `adapters/mcp/package-lock.json` records the dependency graph. The protocol dependency and its notices apply to the adapter, not to the standalone core distribution.

## @modelcontextprotocol/sdk 1.32.3

[Model Context Protocol TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk) — server and offline test client. The following is the installed package's LICENSE:

```text
MIT License

Copyright (c) 2024 Anthropic, PBC

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## zod 4.6.7

[Zod](https://github.com/colinhacks/zod) — tool input schemas. The following is the installed package's LICENSE:

```text
MIT License

Copyright (c) 2025 Colin McDonnell

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
