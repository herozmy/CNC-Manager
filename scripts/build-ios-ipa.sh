#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
version="$(tr -d '[:space:]' < "$root/ios/VERSION")"
if [[ ! "$version" =~ ^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$ ]]; then
  echo 'ios/VERSION 必须为三段式版本号，例如 0.0.0。' >&2
  exit 1
fi
artifact="CNC-Manager-ios-v${version}.ipa"
sdk="$(xcrun --sdk iphoneos --show-sdk-path 2>/dev/null)" || {
  echo '需要完整 Xcode 和 iPhoneOS SDK。可通过 DEVELOPER_DIR 指定 Xcode。' >&2
  exit 1
}
output="$root/.local/ios"
mkdir -p "$output"
work="$(mktemp -d "$output/build.XXXXXX")"
trap 'rm -rf "$work"' EXIT

(cd "$root/frontend" && npm ci && npm run build)
mkdir -p "$work/backend" "$work/Payload"
rsync -a "$root/backend/" "$work/backend/"

export CGO_ENABLED=1 GOOS=ios GOARCH=arm64
export CC="$(xcrun --sdk iphoneos --find clang) -target arm64-apple-ios17.0"
export CGO_CFLAGS="-isysroot $sdk -miphoneos-version-min=17.0"
export CGO_LDFLAGS="$CGO_CFLAGS"
(cd "$work/backend" && go build -tags libsqlite3,sqlite_omit_load_extension -buildmode=c-archive -ldflags "-X main.version=$version" -o "$work/libCNCBackend.a" ./cmd/iosbridge)
unset GOOS GOARCH CGO_ENABLED CC CGO_CFLAGS CGO_LDFLAGS

app="$work/Payload/CNCManager.app"
mkdir -p "$app"
cp "$root/ios/connection-controls.js" "$app/"
cp "$root/ios/Info.plist" "$app/Info.plist"
/usr/libexec/PlistBuddy -c "Set :CFBundleShortVersionString $version" "$app/Info.plist"
/usr/libexec/PlistBuddy -c "Set :CFBundleVersion $version" "$app/Info.plist"
plutil -lint "$app/Info.plist"
cp "$root/frontend/public/cnc-180.png" "$app/CNCIcon@3x.png"
sips -z 120 120 "$app/CNCIcon@3x.png" --out "$app/CNCIcon@2x.png" >/dev/null

xcrun --sdk iphoneos swiftc -target arm64-apple-ios17.0 -sdk "$sdk" -O \
  -module-name CNCManager -parse-as-library \
  -import-objc-header "$work/libCNCBackend.h" \
  "$root/ios/Connection.swift" "$root/ios/CNCManagerApp.swift" "$work/libCNCBackend.a" \
  -framework Security -framework CoreFoundation -lresolv -lsqlite3 \
  -Xlinker -no_adhoc_codesign -o "$app/CNCManager"

xcrun lipo "$app/CNCManager" -verify_arch arm64
if codesign -d "$app/CNCManager" >/dev/null 2>&1; then
  echo '生成的可执行文件已签名，停止打包。' >&2
  exit 1
fi
(cd "$work" && /usr/bin/zip -qry "$artifact" Payload)
unzip -tq "$work/$artifact"
(cd "$work" && shasum -a 256 "$artifact" > SHA256SUMS)
mv -f "$work/$artifact" "$output/$artifact"
mv -f "$work/SHA256SUMS" "$output/SHA256SUMS"
printf '%s\n' "$output/$artifact" "$output/SHA256SUMS"
