#!/usr/bin/env bash
# The phone APK and the Wear OS APK of one build must be a pair the Wearable Data Layer links:
# the same package name, the same signing key, and versions that agree (docs/WEAR_OS.md).
# Reads both built APKs, fails on the first difference, and prints what it found as
# key=value lines (package, version, wear_code, signer) for a workflow to use.
#
#   scripts/android/check-wear-apk.sh <phone.apk> <wear.apk>
#
# AAPT2 and APKSIGNER may be set; otherwise the newest build-tools under ANDROID_HOME are used.
# Nothing here signs, installs or publishes anything.
set -euo pipefail

phone=${1:?usage: check-wear-apk.sh <phone.apk> <wear.apk>}
wear=${2:?usage: check-wear-apk.sh <phone.apk> <wear.apk>}
[ -f "$phone" ] || { echo "no phone APK: $phone" >&2; exit 2; }
[ -f "$wear" ] || { echo "no Wear OS APK: $wear" >&2; exit 2; }

tool() { # name
  ls "${ANDROID_HOME:-${ANDROID_SDK_ROOT:-/opt/android-sdk}}"/build-tools/*/"$1" 2>/dev/null | sort -V | tail -1 || true
}
aapt2=${AAPT2:-$(tool aapt2)}
apksigner=${APKSIGNER:-$(tool apksigner)}
[ -n "$aapt2" ] || { echo "no aapt2 found (set ANDROID_HOME or AAPT2)" >&2; exit 2; }
[ -n "$apksigner" ] || { echo "no apksigner found (set ANDROID_HOME or APKSIGNER)" >&2; exit 2; }

fail() { echo "::error::$*" >&2; exit 1; }

badging() { "$aapt2" dump badging "$1"; }
field() { # <badging text> <package attribute>
  printf '%s\n' "$1" | sed -n "s/^package:.* $2='\([^']*\)'.*/\1/p" | head -1
}
signer() { # <apk>: the SHA-256 of the signing certificate (any "... certificate SHA-256 digest: <hex>" line)
  local out digest
  out=$("$apksigner" verify --verbose --print-certs "$1" 2>&1) || { echo "apksigner could not verify $1:" >&2; printf '%s\n' "$out" >&2; return 1; }
  digest=$(printf '%s\n' "$out" | sed -n 's/.*[Cc]ertificate SHA-256 digest: *//p' | head -1 | tr -d '[:space:]')
  [ -n "$digest" ] || { echo "apksigner printed no certificate digest for $1:" >&2; printf '%s\n' "$out" >&2; }
  printf '%s' "$digest"
}

pb=$(badging "$phone"); wb=$(badging "$wear")
p_pkg=$(field "$pb" name); w_pkg=$(field "$wb" name)
p_code=$(field "$pb" versionCode); w_code=$(field "$wb" versionCode)
p_ver=$(field "$pb" versionName); w_ver=$(field "$wb" versionName)
[ -n "$p_pkg" ] && [ -n "$w_pkg" ] && [ -n "$p_code" ] && [ -n "$w_code" ] || fail "could not read package or version from the APKs"

[ "$p_pkg" = "$w_pkg" ] || fail "package differs: phone $p_pkg, watch $w_pkg (the Data Layer links only the same package)"
[ "$p_ver" = "$w_ver" ] || fail "versionName differs: phone $p_ver, watch $w_ver"
[ "$w_code" -eq $((p_code + 10000)) ] || fail "watch versionCode $w_code is not the phone's $p_code + 10000 (wear/build.gradle)"
printf '%s\n' "$wb" | grep -q "uses-feature: name='android.hardware.type.watch'" \
  || fail "the Wear OS APK does not declare android.hardware.type.watch"
printf '%s\n' "$pb" | grep -q "uses-feature: name='android.hardware.type.watch'" \
  && fail "the phone APK declares android.hardware.type.watch: it would be taken for a watch app"

p_sig=$(signer "$phone"); w_sig=$(signer "$wear")
[ -n "$p_sig" ] && [ -n "$w_sig" ] || fail "could not read the signing certificate of the APKs"
[ "$p_sig" = "$w_sig" ] || fail "the two APKs are signed with different keys ($p_sig / $w_sig): the Data Layer would not link them"

echo "package=$p_pkg"
echo "version=$p_ver"
echo "phone_code=$p_code"
echo "wear_code=$w_code"
echo "signer=$p_sig"
