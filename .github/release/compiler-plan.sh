#!/usr/bin/env bash
# compiler-plan.sh: validates compiler release inputs, release scripts and seed.json, reads
# BLOOD_VERSION from compiler/ir/version.blood, and fails fast if a publish run names the wrong
# tag, runs outside refs/heads/dev or refs/heads/production, or targets an existing tag or release.
. "$(dirname "$0")/lib.sh"

dir=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$dir/../.." && pwd)
plan_tmp=$(mktemp -d)
trap 'rm -rf "$plan_tmp"' EXIT

for f in "$dir"/*.sh; do
  bash -n "$f" || die "Shell syntax check failed: $f."
done
validate_seed_manifest "$dir/seed.json"

if [ -n "${GITHUB_SHA:-}" ]; then
  head_sha=$(git -C "$root" rev-parse --verify HEAD) || die "Could not resolve HEAD."
  [ "$head_sha" = "$GITHUB_SHA" ] ||
    die "Checked-out HEAD ($head_sha) does not match GITHUB_SHA ($GITHUB_SHA)."
fi

event=${GITHUB_EVENT_NAME:-workflow_dispatch}
ref=${GITHUB_REF:-}
publish=${INPUT_PUBLISH:-false}
dev_cut=${INPUT_DEV_CUT:-false}
input_tag=${INPUT_TAG:-}
open_seed_pr=${INPUT_OPEN_SEED_PR:-true}
include_linux_arm64=${INPUT_INCLUDE_LINUX_ARM64:-true}
include_windows=${INPUT_INCLUDE_WINDOWS:-true}
input_release_sha=${INPUT_RELEASE_SHA:-}
event_repo_private=${EVENT_REPO_PRIVATE:-false}
initial_release=${INITIAL_RELEASE:-false}
skip_dev_cut=false

case "$publish" in
  true | false) ;;
  *) die "Invalid publish input: '$publish' (expected true or false)." ;;
esac
case "$open_seed_pr" in
  true | false) ;;
  *) die "Invalid open_seed_pr input: '$open_seed_pr' (expected true or false)." ;;
esac
case "$include_linux_arm64" in
  true | false) ;;
  *) die "Invalid include_linux_arm64 input: '$include_linux_arm64' (expected true or false)." ;;
esac
case "$include_windows" in
  true | false) ;;
  *) die "Invalid include_windows input: '$include_windows' (expected true or false)." ;;
esac
case "$event_repo_private" in
  true | false) ;;
  *) die "Invalid EVENT_REPO_PRIVATE: '$event_repo_private' (expected true or false)." ;;
esac
case "$initial_release" in
  true | false) ;;
  *) die "Invalid INITIAL_RELEASE: '$initial_release' (expected true or false)." ;;
esac
case "$dev_cut" in
  true | false) ;;
  *) die "Invalid dev_cut input: '$dev_cut' (expected true or false)." ;;
esac
if [ "$event" = schedule ]; then
  if [ "${GITHUB_REPOSITORY:-}" != "anomalyco/blood" ] || [ "$event_repo_private" = true ] || [ "$ref" != refs/heads/dev ]; then
    skip_dev_cut=true
    dev_cut=false
    publish=false
    open_seed_pr=false
    include_linux_arm64=false
    include_windows=false
    if [ -n "${GITHUB_OUTPUT:-}" ]; then
      {
        echo "version="
        echo "release_version="
        echo "tag="
        echo "prev_tag="
        echo "release_sha="
        echo "publish=false"
        echo "dev_cut=false"
        echo "skip_dev_cut=true"
        echo "open_seed_pr=false"
        echo "include_linux_arm64=false"
        echo "include_windows=false"
      } >> "$GITHUB_OUTPUT"
    fi
    echo "plan: skipping scheduled dev cut outside public anomalyco/blood refs/heads/dev."
    exit 0
  fi
  dev_cut=true
  publish=false
  open_seed_pr=false
  include_linux_arm64=true
  include_windows=true
fi
if [ "$dev_cut" = true ] && [ "$publish" = true ]; then
  die "Cannot combine dev_cut=true with publish=true."
fi
if [ "$initial_release" = true ] && { [ "$publish" = true ] || [ "$dev_cut" = true ]; }; then
  die "INITIAL_RELEASE=true is only valid when publish=false and dev_cut=false."
fi

if [ -n "$input_release_sha" ]; then
  [ "$event" = workflow_dispatch ] ||
    die "release_sha requires workflow_dispatch (got '$event')."
  is_git_sha "$input_release_sha" ||
    die "Invalid release_sha: '$input_release_sha' (expected 40 lowercase hex chars)."
fi

base_sha=${GITHUB_SHA:-$(git -C "$root" rev-parse --verify HEAD 2>/dev/null || true)}
is_git_sha "$base_sha" || die "Could not resolve base commit SHA ('$base_sha')."
target_sha=${input_release_sha:-$base_sha}

if [ "$publish" = true ] || [ "$dev_cut" = true ] || [ "$target_sha" != "$base_sha" ]; then
  repo=${GITHUB_REPOSITORY:-}
  [[ "$repo" =~ ^[A-Za-z0-9._-]+/[A-Za-z0-9._-]+$ ]] ||
    die "Invalid or missing GITHUB_REPOSITORY: '$repo'."
  [ -n "${GH_TOKEN:-}" ] || die "GH_TOKEN is required when publish=true or release_sha is set."
fi

if [ "$target_sha" != "$base_sha" ]; then
  verify_commit_ancestor "$repo" "$target_sha" "$base_sha"
  version=$(compiler_version_at_ref "$repo" "$target_sha")
else
  version=$(compiler_version "$root")
fi
expected_tag="v$version"

if [ "$target_sha" != "$base_sha" ]; then
  if ! fetch_repo_regular_file "$repo" "$target_sha" ".github/release/seed.json" \
    "$plan_tmp/seed.json" "$plan_tmp/seed.err" > /dev/null; then
    die "Could not read .github/release/seed.json at $target_sha in $repo: $(cat "$plan_tmp/seed.err")"
  fi
  validate_seed_manifest "$plan_tmp/seed.json"
  seed_file="$plan_tmp/seed.json"
  prev_tag=$(jq -er '.tag' "$seed_file") ||
    die "Could not read .tag from .github/release/seed.json at $target_sha in $repo."
  skill_file="$plan_tmp/SKILL.md"
  if ! fetch_repo_regular_file "$repo" "$target_sha" "skills/blood/SKILL.md" \
    "$skill_file" "$plan_tmp/skill.err" > /dev/null; then
    die "Could not read skills/blood/SKILL.md at $target_sha in $repo: $(cat "$plan_tmp/skill.err")"
  fi
  if ! fetch_repo_regular_file "$repo" "$target_sha" ".github/release/lib.sh" \
    "$plan_tmp/target-lib.sh" "$plan_tmp/lib.err" > /dev/null; then
    die "Could not read .github/release/lib.sh at $target_sha in $repo: $(cat "$plan_tmp/lib.err")"
  fi
  LC_ALL=C grep -qE '^[[:space:]]*check_release_metadata_parity[[:space:]]*\(\)[[:space:]]*\{' "$plan_tmp/target-lib.sh" ||
    die ".github/release/lib.sh at $target_sha does not define check_release_metadata_parity; release_sha must include the release metadata parity helpers."
else
  seed_file="$dir/seed.json"
  prev_tag=$(jq -er '.tag' "$seed_file") ||
    die "Could not read .tag from $dir/seed.json."
  [ ! -L "$root/skills" ] && [ ! -L "$root/skills/blood" ] ||
    die "$root/skills/blood must be a real directory (symlink found)."
  skill_file="$root/skills/blood/SKILL.md"
fi

parity_args=(--allow-older-seed --version "$version" --seed "$seed_file" --skill "$skill_file")
if [ "${GITHUB_REPOSITORY:-}" = "anomalyco/blood" ] && [ "$event_repo_private" != true ] && [ "$initial_release" != true ]; then
  archived_path="releases/$prev_tag.md"
  if [ "$target_sha" != "$base_sha" ]; then
    if fetch_repo_regular_file "$repo" "$target_sha" "$archived_path" \
      "$plan_tmp/archived.md" "$plan_tmp/archived.err" > /dev/null; then
      archived_rc=0
    else
      archived_rc=$?
    fi
    if [ "$archived_rc" -eq 1 ]; then
      die "Missing archived release notes $archived_path at $target_sha in $repo."
    elif [ "$archived_rc" -ne 0 ]; then
      die "Could not read $archived_path at $target_sha in $repo: $(cat "$plan_tmp/archived.err")"
    fi
    parity_args+=(--notes "$plan_tmp/archived.md")
  else
    [ ! -L "$root/releases" ] || die "$root/releases must be a real directory (symlink found)."
    parity_args+=(--notes "$root/$archived_path")
  fi
fi
check_release_metadata_parity "${parity_args[@]}"

if [ "$publish" = true ]; then
  [ "$event" = workflow_dispatch ] ||
    die "Publishing requires workflow_dispatch (got '$event')."
  [ "$ref" = refs/heads/dev ] || [ "$ref" = refs/heads/production ] ||
    die "Publishing is only allowed from refs/heads/dev or refs/heads/production (got '$ref')."
  verify_workflows_match_main "$repo" "$target_sha"
  [ -n "$input_tag" ] ||
    die "Set the 'tag' input to '$expected_tag' when publish=true (must match v<BLOOD_VERSION> in compiler/ir/version.blood)."
  [ "$input_tag" = "$expected_tag" ] ||
    die "Input tag '$input_tag' does not match v<BLOOD_VERSION> ('$expected_tag' from compiler/ir/version.blood)."
  check_tag_and_release_absent "$repo" "$expected_tag"

  pending_path="releases/pending/$expected_tag.md"
  if [ "$target_sha" != "$base_sha" ]; then
    if fetch_repo_regular_file "$repo" "$target_sha" "$pending_path" \
      "$plan_tmp/pending.md" "$plan_tmp/pending.err" > /dev/null; then
      pending_rc=0
    else
      pending_rc=$?
    fi
    if [ "$pending_rc" -eq 1 ]; then
      die "Publish requires $pending_path at $target_sha in $repo. Generate it with \`sh tools/release-diff.sh\` and commit it first."
    elif [ "$pending_rc" -ne 0 ]; then
      die "Could not read $pending_path at $target_sha in $repo: $(cat "$plan_tmp/pending.err")"
    fi
  else
    [ ! -L "$root/releases" ] ||
      die "Publish requires $root/releases to be a real directory (symlink found)."
    [ ! -L "$root/releases/pending" ] ||
      die "Publish requires $root/releases/pending to be a real directory (symlink found)."
    pending="$root/$pending_path"
    [ -f "$pending" ] && [ ! -L "$pending" ] ||
      die "Publish requires $pending_path to be a regular non-symlink file (missing or symlink). Generate it with \`sh tools/release-diff.sh\` and commit it first."
    cp -- "$pending" "$plan_tmp/pending.md" || die "Could not read $pending."
  fi
  pending_size=$(file_size "$plan_tmp/pending.md")
  [ "$pending_size" -gt 0 ] ||
    die "$pending_path is empty. Generate a non-empty upgrade guide with \`sh tools/release-diff.sh\`."
  [ "$pending_size" -le 4096 ] ||
    die "$pending_path is $pending_size bytes (limit 4096). Shorten it and regenerate with \`sh tools/release-diff.sh\`."
  LC_ALL=C tr -d '\000' < "$plan_tmp/pending.md" | cmp -s -- - "$plan_tmp/pending.md" ||
    die "$pending_path contains NUL bytes. Regenerate it with \`sh tools/release-diff.sh\`."
elif [ "$dev_cut" = true ]; then
  [ "$event" = schedule ] || [ "$event" = workflow_dispatch ] ||
    die "dev_cut requires schedule or workflow_dispatch (got '$event')."
  [ "$repo" = "anomalyco/blood" ] && [ "$event_repo_private" != true ] ||
    die "dev_cut is only allowed on public anomalyco/blood (refusing private or fork cut)."
  [ "$ref" = refs/heads/dev ] ||
    die "dev_cut is only allowed on refs/heads/dev (got '$ref')."
  [ -z "$input_tag" ] ||
    die "Leave 'tag' empty when dev_cut=true; dev prerelease tags are computed automatically."
  [ -z "$input_release_sha" ] ||
    die "Leave 'release_sha' empty when dev_cut=true; nightly dev cuts always target HEAD of dev."
  open_seed_pr=false
  verify_workflows_match_main "$repo" "$target_sha"

  # Skip cleanly if HEAD already has a published dev prerelease cut (avoids duplicate nightly builds).
  existing_dev_tag=$(gh api "repos/$repo/releases?per_page=50" | jq -r --arg sha "$target_sha" '
    [.[]
      | select(.draft == false and .prerelease == true
        and (.tag_name | test("\\Av(0|[1-9][0-9]*)\\.(0|[1-9][0-9]*)\\.(0|[1-9][0-9]*)-dev\\."))
        and .target_commitish == $sha)
      | .tag_name] | .[0] // ""
  ') || die "Could not inspect recent releases for $repo."
  if [ -n "$existing_dev_tag" ]; then
    skip_dev_cut=true
    dev_cut=false
    include_linux_arm64=false
    include_windows=false
    release_version=${existing_dev_tag#v}
    expected_tag=$existing_dev_tag
  else
    seed_ver=${prev_tag#v}
    cmp_seed=$(semver_cmp "$version" "$seed_ver") ||
      die "Could not compare compiler version '$version' against seed '$seed_ver'."
    if [ "$cmp_seed" -gt 0 ]; then
      next_base=$version
    else
      IFS=. read -r v_maj v_min v_pat <<< "$version"
      next_base="${v_maj}.${v_min}.$((v_pat + 1))"
    fi
    utc_date=${DEV_CUT_DATE:-$(date -u +%Y%m%d)}
    [[ "$utc_date" =~ ^[1-9][0-9]{7}$ ]] || die "Invalid DEV_CUT_DATE: '$utc_date'."
    run_num=${GITHUB_RUN_NUMBER:-1}
    [[ "$run_num" =~ ^[1-9][0-9]*$ ]] || die "Invalid GITHUB_RUN_NUMBER: '$run_num'."
    release_version="${next_base}-dev.${utc_date}.${run_num}"
    is_dev_semver "$release_version" || die "Computed invalid dev version '$release_version'."
    expected_tag="v$release_version"
    check_tag_and_release_absent "$repo" "$expected_tag"
  fi
else
  if [ -n "$input_tag" ]; then
    die "The 'tag' input ('$input_tag') is only valid when publish=true; leave it empty for a check run."
  fi
  open_seed_pr=false
  release_version=$version
fi
release_version=${release_version:-$version}

if [ -n "${GITHUB_OUTPUT:-}" ]; then
  {
    echo "version=$version"
    echo "release_version=$release_version"
    echo "tag=$expected_tag"
    echo "prev_tag=$prev_tag"
    echo "release_sha=$target_sha"
    echo "publish=$publish"
    echo "dev_cut=$dev_cut"
    echo "skip_dev_cut=$skip_dev_cut"
    echo "open_seed_pr=$open_seed_pr"
    echo "include_linux_arm64=$include_linux_arm64"
    echo "include_windows=$include_windows"
  } >> "$GITHUB_OUTPUT"
fi

mode_label=check
if [ "$publish" = true ]; then
  mode_label=publish
elif [ "$dev_cut" = true ]; then
  mode_label=dev-cut
elif [ "$skip_dev_cut" = true ]; then
  mode_label=dev-cut-skipped
fi
echo "plan: version=$version release_version=$release_version tag=$expected_tag prev_tag=$prev_tag release_sha=$target_sha publish=$publish dev_cut=$dev_cut skip_dev_cut=$skip_dev_cut open_seed_pr=$open_seed_pr include_linux_arm64=$include_linux_arm64 include_windows=$include_windows"
if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
  {
    echo "### Compiler release plan"
    echo "- Compiler version: \`$version\`"
    echo "- Release version: \`$release_version\` (\`$expected_tag\`)"
    echo "- Previous seed: \`$prev_tag\`"
    echo "- Release commit: \`$target_sha\`"
    echo "- Mode: \`$mode_label\`"
    if [ "$skip_dev_cut" = true ]; then
      echo "- Skipped: commit \`$target_sha\` is already published as \`$expected_tag\`"
    fi
    echo "- Open seed-bump PR: \`$open_seed_pr\`"
    echo "- Linux arm64: \`$include_linux_arm64\`"
    echo "- Windows x86_64 (experimental in 0.x): \`$include_windows\`"
  } >> "$GITHUB_STEP_SUMMARY"
fi
