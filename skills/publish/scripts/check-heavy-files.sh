#!/usr/bin/env bash
set -euo pipefail

usage="usage: check-heavy-files.sh [--allow <path from the repository root>]... [<base>]"
image_limit_bytes=512000
any_file_limit_bytes=5242880
allowed=()
base=""

stop_usage() {
  echo "$1" >&2
  echo "$usage" >&2
  exit 2
}

while [ $# -gt 0 ]; do
  case "$1" in
    --allow) [ $# -ge 2 ] || stop_usage "--allow needs a path"; allowed+=("$2"); shift 2 ;;
    -h | --help) echo "$usage"; exit 0 ;;
    -*) stop_usage "unknown option: $1" ;;
    *) [ -z "$base" ] || stop_usage "a second base: $1"; base="$1"; shift ;;
  esac
done

[ -z "$base" ] || git rev-parse -q --verify "$base^{commit}" >/dev/null || stop_usage "no such base: $base"

raw_changes() {
  local commit
  if [ -z "$base" ]; then
    git -c core.quotePath=false diff --cached --raw --no-renames --no-abbrev --diff-filter=d
    return
  fi
  for commit in $(git rev-list HEAD --not "$base"); do
    git -c core.quotePath=false diff-tree -r --root --no-commit-id --raw --no-renames --no-abbrev \
      --diff-filter=d "$commit"
  done
}

new_blobs=$(
  raw_changes |
    awk -F '\t' '{ split($1, field, " "); if (field[2] != "160000") print field[4] " " $2 }' |
    git cat-file --batch-check='%(objectsize) %(rest)' |
    sort -u
)

is_allowed() {
  local path
  for path in "${allowed[@]+"${allowed[@]}"}"; do [ "$path" = "$1" ] && return 0; done
  return 1
}

heavy_reason() {
  local size="$1" path="$2"
  case "$(printf '%s' "$path" | tr '[:upper:]' '[:lower:]')" in
    *.gif | *.apng | *.mp4 | *.m4v | *.webm | *.mov | *.mkv | *.avi | *.mpeg | *.mpg | *.ogv | \
      *.flv | *.wmv | *.3gp)
      echo "recording"; return ;;
    *.png | *.jpg | *.jpeg | *.webp | *.avif | *.heic | *.bmp | *.tif | *.tiff)
      [ "$size" -gt "$image_limit_bytes" ] && echo "image of $size bytes" && return ;;
  esac
  [ "$size" -gt "$any_file_limit_bytes" ] && echo "file of $size bytes"
  return 0
}

found=0
while IFS=' ' read -r size path; do
  [ -n "$path" ] || continue
  is_allowed "$path" && continue
  reason=$(heavy_reason "$size" "$path")
  if [ -n "$reason" ]; then
    echo "heavy file: $path ($reason)"
    found=1
  fi
done <<<"$new_blobs"

if [ "$found" -eq 1 ]; then
  echo "Stopped: the files above are not committed unless the brief or a person asked for that file in the repository."
  echo "Rewrite the branch's own commits so no commit holds them; a later delete still pushes them."
  echo "Show before and after on the change itself; publish demo media outside git and link to it."
  echo "A file that was asked for passes with --allow <path from the repository root>."
  exit 1
fi
