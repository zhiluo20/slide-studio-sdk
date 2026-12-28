# Security

The SDK handles untrusted text and structured JSON. The exchange archive is not encrypted; its checksum detects accidental corruption and is not authentication.

```mermaid
flowchart TD
    accTitle: What a matching checksum tells you
    accDescr: A mismatch stops the read. A match still requires profile validation and does not identify the sender.
    digest("Payload matches manifest SHA-256?")
    digest -->|No| reject["Reject archive"]
    digest -->|Yes| profile["Validate payload"]
    profile -->|Valid| review["Review before sharing"]
    profile -->|Invalid| reject
    classDef check fill:#263453,stroke:#263453,color:#fff
    classDef stop fill:#FFF1E8,stroke:#AA4626,color:#813316
    classDef read fill:#EEF3FF,stroke:#4056B7,color:#263453
    class digest check
    class reject stop
    class profile,review read
```

**Before sharing**, check the [archive contents](docs/FORMAT.md#package). A valid file can still disclose speaker notes, original image metadata or asset source code. The preview escapes authored text and does not execute authored scripts.

Use a dedicated directory for the optional stdio adapter. Only put files there that the client may read. A write receipt includes the absolute output path, and unpacking can return the entire payload. Check the client’s data-sharing settings before connecting. Do not share a writable workspace with untrusted processes.

Compare the SHA-256 of each downloaded attachment with the corresponding entry in the same release. This checks the download against the published bytes, not the publisher’s identity.

## Report a vulnerability

Report suspected security issues through GitHub private vulnerability reporting when available; avoid posting credentials, private presentations or exploit details publicly.

Release boundaries intentionally exclude the native app's code, private file-container mechanism, catalog, and secrets.
