#!/usr/bin/env bash
# Cross-compile the x64 WinForms/WebView2 host, portable archive and per-user installer.
set -euo pipefail
cd "$(dirname "$0")/.."
test -f build/device/static/match.wasm
export NUGET_PACKAGES="${NUGET_PACKAGES:-$HOME/.nuget/packages}"
magick -size 256x256 xc:none -fill '#132634' -draw 'roundrectangle 0,0 255,255 56,56' \
  -fill '#ff682d' -draw 'polygon 35,59 80,59 125,147 168,59 221,59 144,203 96,203 polygon 96,59 147,59 123,109' \
  -define icon:auto-resize=256,128,64,48,32,16 build/veyra.ico
dotnet build clients/windows/Veyra.csproj -c Release
src=clients/windows/bin/Release/net48
sdk="$NUGET_PACKAGES/microsoft.web.webview2/1.0.2903.40"
dst=build/windows
rm -rf -- "$dst"
mkdir -p "$dst"
cp "$src"/Veyra.exe{,.config} "$src"/Microsoft.Web.WebView2.{Core,WinForms}.dll "$dst/"
cp -R "$src"/runtimes "$dst/"
cp "$src"/runtimes/win-x64/native/WebView2Loader.dll "$dst/"
cp "$sdk"/{LICENSE,NOTICE}.txt "$dst/"
cp -R build/device "$dst/desk"
(cd "$dst" && python -m zipfile -c ../Veyra-Portable-1.1.0-x64.zip ./*)
makensis -V2 clients/windows/setup.nsi
