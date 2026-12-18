#!/usr/bin/env -S fish --no-config
# Generate a release keystore for sideloadable APK builds (one-time setup).
#
# This script contains the critical early-exit reuse logic that prevents
# accidental key rotation. See RELEASE.md and SIGNING.md for the full story
# and the "never run with --force" rule.

set -l root (builtin realpath (dirname (status filename))/..)
set -l signing_dir "$root/scripts/android-signing"
set -l keystore "$signing_dir/lift-tracker-release.keystore"
set -l props "$signing_dir/keystore.properties"

mkdir -p $signing_dir

set -l force_regen 0
if contains -- --force $argv; or contains -- -f $argv
    set force_regen 1
end

if test $force_regen -eq 0; and test -f $keystore -a -f $props
    echo "Release keystore already exists at $keystore"
    echo "Using existing key (same signature for app updates)."
    builtin exit 0
end

if test $force_regen -eq 0
    if test -e "$keystore"; or test -e "$props"; or set -q LIFT_TRACKER_REUSE_SIGNING_KEY
        echo "An existing signing key and its matching properties are required."
        builtin exit 1
    end
end

if test $force_regen -eq 1
    echo "Forcing new signing key (deleting existing)..."
    rm -f $keystore $props
else
    echo "No existing release keystore found — generating a new one."
end

read --silent --prompt-str 'Release keystore password: ' store_pass
if test (string length -- "$store_pass") -lt 6
    echo "A signing password of at least six characters is required."
    builtin exit 1
end
set -l key_pass $store_pass
set -lx LIFT_RELEASE_STORE_PASS $store_pass
umask 077
set -l alias lift-tracker

keytool -genkeypair -v \
    -keystore $keystore \
    -alias $alias \
    -keyalg RSA \
    -keysize 2048 \
    -validity 10000 \
    -storepass:env LIFT_RELEASE_STORE_PASS \
    -keypass:env LIFT_RELEASE_STORE_PASS \
    -dname "CN=Lift Tracker, OU=Mobile, O=Lift Tracker, L=Unknown, ST=Unknown, C=XX"
or builtin exit 1

printf '%s\n' \
    "storeFile=lift-tracker-release.keystore" \
    "storePassword=$store_pass" \
    "keyAlias=$alias" \
    "keyPassword=$key_pass" \
    > $props

echo "Created release keystore:"
echo "  $keystore"
echo "  $props"
echo ""
echo "Back up the keystore and keystore.properties — Android requires the same signing key for app updates."
