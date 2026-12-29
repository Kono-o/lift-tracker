# Android release signing

Use the existing Lift Tracker signing key for public APKs. In-place updates require the same package ID and compatible signing certificate.

Restore `lift-tracker-release.keystore` and its matching `keystore.properties` from the secure backup into `scripts/android-signing/`. The project ignores both files. Store the credentials with the encrypted backup and keep them out of Git and build logs.

The release build fails if the signing files are missing. Debug builds use Android’s debug key. Before publishing, verify the release APK with `apksigner verify --print-certs` and compare the certificate with the previous public APK.

Published release certificate SHA-256 fingerprint

```text
3704c3160176c020e52b91b94db71de0ea872c8f5a8cc31dab2a05f3d8f73496
```

See [RELEASE.md](RELEASE.md) for versioning, build and publication steps.
