#!/usr/bin/env bash
# publish.sh <tool> <version> <channel> <dir>: publishes every target tools.json lists for the tool
# from <dir>/<tool>-<version>-<target>.{tar.gz,zip} to Anomaly Releases with the job's OIDC token.
# In Actions (when GITHUB_OUTPUT is set), records the published version and, for stable releases,
# the expected SHA-256 digests of the rendered AUR and Homebrew files.
. "$(dirname "$0")/lib.sh"

[ $# -eq 4 ] || die "usage: publish.sh <tool> <version> <channel> <dir>"
tool=$1 version=$2 channel=$3 dir=$4
is_tool_name "$tool" || die "Invalid tool name '$tool'."
is_semver "$version" || die "No version to publish for $tool."
is_channel "$channel" || die "Invalid channel '$channel'."
args=()
while read -r target; do
  ext=tar.gz
  [[ "$target" == windows-* ]] && ext=zip
  file="$dir/$tool-$version-$target.$ext"
  [ -f "$file" ] && [ ! -L "$file" ] || die "The build made no regular file $file."
  args+=(--target "$target=$file")
done < <(jq -r --arg t "$tool" '.[$t].targets[]' "$(dirname "$0")/tools.json")
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
jq -n --arg channel "$channel" --arg version "$version" \
  '{channel: $channel, version: $version, distributions: [{kind: "direct"}]}' > release.json
# Run the vendored Anomaly Releases CLI client (2026-12-04,
# plus a local patch validating bearer tokens before writing session.curl) so
# OIDC jobs execute only reviewed code from .github/release/. Review upstream
# diffs before updating it and drop the local patch once fixed upstream.
bash "$(dirname "$0")/release-client.sh" publish \
  --app "$tool" --artifact cli --release release.json --verify-downloads \
  --out "$tmp/manifest.json" "${args[@]}"

if [ -n "${GITHUB_OUTPUT:-}" ]; then
  printf 'version=%s\n' "$version" >> "$GITHUB_OUTPUT"
  if [ "$channel" = stable ]; then
    bash "$(dirname "$0")/stage-aur.sh" --render-only --manifest "$tmp/manifest.json" "$tool" "$version" "$tmp/aur"
    bash "$(dirname "$0")/stage-homebrew.sh" --manifest "$tmp/manifest.json" "$tool" "$version" "$tmp/brew"
    pkgbuild_sha=$(sha256_of "$tmp/aur/PKGBUILD")
    srcinfo_sha=$(sha256_of "$tmp/aur/.SRCINFO")
    formula_sha=$(sha256_of "$tmp/brew/$tool.rb")
    {
      printf 'pkgbuild_sha256=%s\n' "$pkgbuild_sha"
      printf 'srcinfo_sha256=%s\n' "$srcinfo_sha"
      printf 'formula_sha256=%s\n' "$formula_sha"
    } >> "$GITHUB_OUTPUT"
  fi
fi
