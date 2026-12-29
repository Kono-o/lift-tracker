# Android releases

Lift Tracker distributes signed APKs through [GitHub Releases](https://github.com/Kono-o/lift-tracker/releases). The updater checks the latest stable release for an asset named `lift-tracker-vX.Y.Z.apk`. Android asks the user to confirm installation.

## Build and verify

1. Restore the existing release signing files using [SIGNING.md](SIGNING.md).
2. Set `version` in `package.json` and update the matching version fields in `package-lock.json`. Increment `androidVersionCode` above every published build. Gradle uses both values from `package.json`.
3. Update [CHANGELOG.md](CHANGELOG.md), run the checks in [README.md](README.md), and commit the release source.
4. Build from that commit using `npm run build:apk:release`. The script syncs the web assets and writes the signed APK to `android/app/build/outputs/apk/release/lift-tracker-vX.Y.Z.apk`.

Use `apksigner verify --print-certs` and `aapt dump badging` from the Android build tools to check the APK signer, package ID, public version and build number. Compare the signer to the previous release. Install over the previous signed APK on a test device or emulator and verify that the app opens.

## Publish

Push the release commit and create an annotated tag on that commit. Set `tag` to the version you built and provide a release notes file.

```sh
tag=vX.Y.Z
apk="android/app/build/outputs/apk/release/lift-tracker-$tag.apk"
git tag -a "$tag" -m "Lift Tracker $tag"
git push origin "refs/tags/$tag"
gh release create "$tag" "$apk" --verify-tag --title "Lift Tracker $tag" --notes-file release-notes.md --latest
```

Check the [public latest-release endpoint](https://api.github.com/repos/Kono-o/lift-tracker/releases/latest) and download the APK back from GitHub. Compare it with the verified local file. Verify that the previous version offers the update and can start Android’s installer. Keep released tags and APKs tied to their source commits. Use a new version and build number for a replacement APK.

The `v0.0.1` release uses Android build 10018 so it can install over signed `v1.0.x` builds. Users on the old version series need to download it manually once because the old updater compares public tags.
