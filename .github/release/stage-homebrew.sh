#!/usr/bin/env bash
# stage-homebrew.sh <tool|blood> <version> <out-dir>: renders <tool>.rb for anomalyco/homebrew-tap
# from the published stable manifest. The workflow checks it with brew. No secrets.
#
# macOS takes macos-arm64; Linux takes linux-arm64 on arm, and on Intel linux-x64 when the CPU has
# AVX2, else linux-x64-baseline. tools.json's "depends" become depends_on the other tools' formulas.
#
# brew tap and brew readall load every formula on every OS and CPU, and a formula with no URL on
# any of them breaks the whole tap. So every OS and CPU gets a URL: a platform without a build gets
# another build's URL and a depends_on arch: that refuses it at install time.
. "$(dirname "$0")/lib.sh"

[ $# -eq 3 ] || die "usage: stage-homebrew.sh <tool|blood> <version> <out-dir>"
tool=$1 version=$2 out=$3
is_semver "$version" || die "Invalid stable version '$version' for $tool."

if [ "$tool" = blood ]; then
  summary="Stupidly fast language for building anything"
  homepage="https://blood-lang.org"
  depends=
  install_body='    libexec.install Dir["*"]
    bin.install_symlink libexec/"blood"
    bin.install_symlink libexec/"blood-dev"'
else
  summary=$(tool_field "$tool" summary)
  homepage=$(tool_field "$tool" homepage)
  depends=$(jq -r --arg t "$tool" '(.[$t].depends // [])[] | "  depends_on \"anomalyco/tap/\(.)\""' "$(dirname "$0")/tools.json")
  [ -z "$depends" ] || depends="
$depends
"
  install_body='    bin.install "'"$tool"'"
    prefix.install "THIRD-PARTY-NOTICES.md" if File.exist?("THIRD-PARTY-NOTICES.md")
    prefix.install "UNICODE-LICENSE.txt" if File.exist?("UNICODE-LICENSE.txt")'
fi

m=$(manifest "$tool" stable "$version")
has() { jq -e --arg t "$1" '.release.targets[$t]' <<< "$m" > /dev/null; }
# format_target <target> <indent>: validated url and sha256 lines for one target.
format_target() {
  local tgt=$1 indent=$2 sha url
  sha=$(manifest_target_sha "$m" "$tool" "$version" "$tgt") || exit 1
  url=$(manifest_target_url "$m" "$tool" "$version" "$tgt" "$sha") || exit 1
  printf '%surl "https://anoma.ly%s"\n%ssha256 "%s"\n' "$indent" "$url" "$indent" "$sha"
}
class=$(printf '%s' "$tool" | awk -F- '{ for (i = 1; i <= NF; i++) printf "%s", toupper(substr($i, 1, 1)) substr($i, 2) }')
has macos-arm64 || die "$tool $version has no macos-arm64 target."
has linux-x64 || die "$tool $version has no linux-x64 target."

macos_arm=$(format_target macos-arm64 "      ")
if has linux-x64-baseline; then
  linux_x64_avx=$(format_target linux-x64 "        ")
  linux_x64_base=$(format_target linux-x64-baseline "        ")
  linux_intel="      if Hardware::CPU.avx2?
$linux_x64_avx
      else
$linux_x64_base
      end"
else
  linux_intel=$(format_target linux-x64 "      ")
fi
if has linux-arm64; then
  linux_arch=
  linux_arm=$(format_target linux-arm64 "      ")
else
  linux_arch="    depends_on arch: :x86_64

    # Arm Linux is refused by depends_on above; this URL only lets brew load the formula there.
"
  linux_arm=$(format_target linux-x64 "      ")
fi

mkdir -p "$out"
cat > "$out/$tool.rb" <<EOF
class $class < Formula
  desc "$summary"
  homepage "$homepage"
  version "$version"
  license "MIT"
$depends
  on_macos do
    depends_on arch: :arm64

    on_arm do
$macos_arm
    end
    # Intel Macs are refused by depends_on above; this URL only lets brew load the formula there.
    on_intel do
$macos_arm
    end
  end

  on_linux do
$linux_arch    on_arm do
$linux_arm
    end
    on_intel do
$linux_intel
    end
  end

  def install
$install_body
  end

  test do
    assert_match version.to_s, shell_output("#{bin}/$tool --version")
  end
end
EOF
