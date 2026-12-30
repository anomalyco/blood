#!/usr/bin/env bash
# compiler-homebrew.sh <repo> <tag> <out-dir>: renders blood.rb for anomalyco/homebrew-tap from the
# published GitHub release <tag>. The release must be the latest non-draft, non-prerelease one, and
# every archive's SHA-256 must match both its line in the release's SHA256SUMS.txt and GitHub's
# asset digest. Reads the release as data; no secrets.
. "$(dirname "$0")/lib.sh"

[ $# -eq 3 ] || die "usage: compiler-homebrew.sh <repo> <tag> <out-dir>"
repo=$1 tag=$2 out=$3
[ "$repo" = anomalyco/blood ] || die "Refusing to render the formula from '$repo': only anomalyco/blood is allowed."
[[ "$tag" =~ ^v([0-9]+\.[0-9]+\.[0-9]+)$ ]] || die "Tag '$tag' is not vX.Y.Z."
version=${BASH_REMATCH[1]}
[ -n "${GH_TOKEN:-}" ] || die "GH_TOKEN is required."

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
gh api "repos/$repo/releases/tags/$tag" > "$tmp/release.json" || die "Could not read release $tag in $repo."
jq -e --arg tag "$tag" '.draft == false and .prerelease == false and .tag_name == $tag' "$tmp/release.json" > /dev/null ||
  die "Release $tag in $repo is not a published non-prerelease."
latest=$(gh api "repos/$repo/releases/latest" --jq .tag_name) || die "Could not read the latest release of $repo."
[ "$latest" = "$tag" ] || die "Release $tag is not the latest release of $repo ($latest); the formula stays where it is."

# asset_sha256 <name>: the hex SHA-256 GitHub recorded for the release's one asset named <name>.
asset_sha256() {
  local digest
  digest=$(jq -er --arg n "$1" '[.assets[] | select(.name == $n)] | if length == 1 then .[0].digest else error("count") end' \
    "$tmp/release.json") || die "Release $tag must have exactly one $1 asset with a digest."
  [[ "$digest" =~ ^sha256:([0-9a-f]{64})$ ]] || die "Release asset $1 has an invalid digest '$digest'."
  printf '%s\n' "${BASH_REMATCH[1]}"
}

gh release download "$tag" --repo "$repo" --pattern SHA256SUMS.txt --dir "$tmp" || die "Could not download SHA256SUMS.txt of $tag."
[ "$(sha256_of "$tmp/SHA256SUMS.txt")" = "$(asset_sha256 SHA256SUMS.txt)" ] || die "SHA256SUMS.txt of $tag does not match its asset digest."

# sha256 <target>: the verified SHA-256 of blood-<version>-<target>.tar.gz.
sha256() {
  local name="blood-$version-$1.tar.gz" sums
  sums=$(awk -v n="$name" '$2 == n { print $1 }' "$tmp/SHA256SUMS.txt")
  [[ "$sums" =~ ^[0-9a-f]{64}$ ]] || die "SHA256SUMS.txt of $tag must list $name exactly once."
  [ "$sums" = "$(asset_sha256 "$name")" ] || die "$name does not match its asset digest."
  printf '%s\n' "$sums"
}
macos_arm64=$(sha256 macos-arm64)
linux_arm64=$(sha256 linux-arm64)
linux_x86_64=$(sha256 linux-x86_64)
base="https://github.com/anomalyco/blood/releases/download/$tag/blood-$version"

mkdir -p "$out"
cat > "$out/blood.rb" <<RUBY
class Blood < Formula
  desc "Self-hosting systems language written in Blood"
  homepage "https://blood-lang.org"
  version "$version"
  license "MIT"

  on_macos do
    depends_on arch: :arm64

    on_arm do
      url "$base-macos-arm64.tar.gz"
      sha256 "$macos_arm64"
    end
    # Intel Macs are refused by depends_on above; this URL only lets brew load the formula there.
    on_intel do
      url "$base-macos-arm64.tar.gz"
      sha256 "$macos_arm64"
    end
  end

  on_linux do
    on_arm do
      url "$base-linux-arm64.tar.gz"
      sha256 "$linux_arm64"
    end
    on_intel do
      url "$base-linux-x86_64.tar.gz"
      sha256 "$linux_x86_64"
    end
  end

  def install
    libexec.install Dir["*"]
    bin.install_symlink libexec/"blood"
    bin.install_symlink libexec/"blood-dev"
  end

  test do
    assert_match version.to_s, shell_output("#{bin}/blood --version")
  end
end
RUBY