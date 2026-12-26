#!/usr/bin/env bash
# stage-aur.sh <tool|blood> <version> <out-dir>: renders the AUR PKGBUILD and .SRCINFO from the
# published stable manifest (blood-lang-bin for blood, <tool>-bin for tools), then builds,
# installs and checks it. No secrets.
#
# x86_64 takes linux-x64-baseline when present (linux-x64 needs AVX2 and would SIGILL on older
# CPUs) and aarch64 takes linux-arm64, when the release has them. tools.json's "aur_provides":
# false keeps a package from claiming its tool's name when another AUR package owns it; "depends"
# become optdepends on the tools' own -bin packages.
. "$(dirname "$0")/lib.sh"

[ $# -eq 3 ] || die "usage: stage-aur.sh <tool|blood> <version> <out-dir>"
tool=$1 version=$2 out=$3
is_semver "$version" || die "Invalid stable version '$version' for $tool."

if [ "$tool" = blood ]; then
  pkgname=blood-lang-bin
  summary="Stupidly fast language for building anything"
  homepage="https://blood-lang.org"
  claims="provides=('blood-lang')
conflicts=('blood-lang')
"
  optdepends="optdepends=('clang: native code generation')
"
  x86_suffix=linux-x86_64
else
  pkgname=$tool-bin
  summary=$(tool_field "$tool" summary)
  homepage=$(tool_field "$tool" homepage)
  claims=
  if [ "$(jq -r --arg t "$tool" '.[$t] | if has("aur_provides") then .aur_provides else true end' "$(dirname "$0")/tools.json")" = true ]; then
    claims="provides=('$tool')
conflicts=('$tool')
"
  fi
  optdepends=
  deps=$(jq -r --arg t "$tool" '(.[$t].depends // []) | map("\u0027\(.)-bin\u0027") | join(" ")' "$(dirname "$0")/tools.json")
  [ -z "$deps" ] || optdepends="optdepends=($deps)
"
  x86_suffix=
fi

m=$(manifest "$tool" stable "$version")
has() { jq -e --arg t "$1" '.release.targets[$t]' <<< "$m" > /dev/null; }
has linux-x64 || die "$tool $version has no linux-x64 target."

x86=linux-x64
has linux-x64-baseline && x86=linux-x64-baseline
[ -n "$x86_suffix" ] || x86_suffix=$x86
x86_sha=$(manifest_target_sha "$m" "$tool" "$version" "$x86")
x86_url=$(manifest_target_url "$m" "$tool" "$version" "$x86" "$x86_sha")
arches="'x86_64'"
sources="source_x86_64=(\"$tool-$version-$x86_suffix.tar.gz::https://anoma.ly$x86_url\")
sha256sums_x86_64=('$x86_sha')"
if has linux-arm64; then
  arm_sha=$(manifest_target_sha "$m" "$tool" "$version" linux-arm64)
  arm_url=$(manifest_target_url "$m" "$tool" "$version" linux-arm64 "$arm_sha")
  arches="$arches 'aarch64'"
  sources="$sources
source_aarch64=(\"$tool-$version-linux-arm64.tar.gz::https://anoma.ly$arm_url\")
sha256sums_aarch64=('$arm_sha')"
fi

mkdir -p "$out"
if [ "$tool" = blood ]; then
  cat > "$out/PKGBUILD" <<EOF
# Maintainer: Anomaly <releases@anoma.ly>
pkgname=$pkgname
pkgver=$version
pkgrel=1
pkgdesc="$summary"
arch=($arches)
url="$homepage"
license=('MIT')
$claims${optdepends}depends=('glibc')
options=('!debug' '!strip')
$sources

package() {
  install -dm755 "\$pkgdir/usr/lib/blood"
  install -Dm755 "\$srcdir/blood" "\$pkgdir/usr/lib/blood/blood"
  install -Dm755 "\$srcdir/blood-dev" "\$pkgdir/usr/lib/blood/blood-dev"
  cp -a "\$srcdir/std-store" "\$pkgdir/usr/lib/blood/std-store"
  cp -a "\$srcdir/share" "\$pkgdir/usr/lib/blood/share"
  install -dm755 "\$pkgdir/usr/bin"
  ln -s /usr/lib/blood/blood "\$pkgdir/usr/bin/blood"
  ln -s /usr/lib/blood/blood-dev "\$pkgdir/usr/bin/blood-dev"
  install -Dm644 "\$srcdir/LICENSE" "\$pkgdir/usr/share/licenses/\$pkgname/LICENSE"
  install -Dm644 "\$srcdir/UNICODE-LICENSE.txt" "\$pkgdir/usr/share/licenses/\$pkgname/UNICODE-LICENSE.txt"
  install -Dm644 "\$srcdir/THIRD-PARTY-NOTICES.md" "\$pkgdir/usr/share/licenses/\$pkgname/THIRD-PARTY-NOTICES.md"
}
EOF
else
  cat > "$out/PKGBUILD" <<EOF
# Maintainer: Anomaly <releases@anoma.ly>
pkgname=$pkgname
pkgver=$version
pkgrel=1
pkgdesc="$summary"
arch=($arches)
url="$homepage"
license=('MIT')
$claims${optdepends}depends=('glibc')
options=('!debug' '!strip')
$sources

package() {
  install -Dm755 "\$srcdir/$tool" "\$pkgdir/usr/bin/$tool"
  install -Dm644 "\$srcdir/LICENSE" "\$pkgdir/usr/share/licenses/\$pkgname/LICENSE"
  if [ -f "\$srcdir/UNICODE-LICENSE.txt" ]; then
    install -Dm644 "\$srcdir/UNICODE-LICENSE.txt" "\$pkgdir/usr/share/licenses/\$pkgname/UNICODE-LICENSE.txt"
  fi
  if [ -f "\$srcdir/THIRD-PARTY-NOTICES.md" ]; then
    install -Dm644 "\$srcdir/THIRD-PARTY-NOTICES.md" "\$pkgdir/usr/share/licenses/\$pkgname/THIRD-PARTY-NOTICES.md"
  fi
}
EOF
fi
(cd "$out" && makepkg --printsrcinfo > .SRCINFO && namcap PKGBUILD && makepkg -f --noconfirm)
