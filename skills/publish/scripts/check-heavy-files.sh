#!/usr/bin/env bash
set -euo pipefail

usage="usage: check-heavy-files.sh [--allow <path>]... [<base>]"
image_limit_bytes=512000
any_file_limit_bytes=5242880
allowed=()
base=""

while [ $# -gt 0 ]; do
  case "$1" in
    --allow) allowed+=("${2:?$usage}"); shift 2 ;;
    -h | --help) echo "$usage"; exit 0 ;;
    *) base="$1"; shift ;;
  esac
done

if [ -n "$base" ]; then
  revision="HEAD:"
  list_changed() { git diff -z --name-only --diff-filter=AMR "$base...HEAD"; }
else
  revision=":"
  list_changed() { git diff -z --cached --name-only --diff-filter=AMR; }
fi

is_allowed() {
  local path
  for path in "${allowed[@]+"${allowed[@]}"}"; do [ "$path" = "$1" ] && return 0; done
  return 1
}

heavy_reason() {
  local path="$1" size
  size=$(git cat-file -s "$revision$path")
  case "$(printf '%s' "$path" | tr '[:upper:]' '[:lower:]')" in
    *.gif | *.apng | *.mp4 | *.m4v | *.webm | *.mov | *.mkv | *.avi)
      echo "recording"; return ;;
    *.png | *.jpg | *.jpeg | *.webp | *.bmp | *.tif | *.tiff)
      [ "$size" -gt "$image_limit_bytes" ] && echo "image of $size bytes" && return ;;
  esac
  [ "$size" -gt "$any_file_limit_bytes" ] && echo "file of $size bytes"
  return 0
}

found=0
while IFS= read -r -d '' path; do
  is_allowed "$path" && continue
  reason=$(heavy_reason "$path")
  if [ -n "$reason" ]; then
    echo "heavy file: $path ($reason)"
    found=1
  fi
done < <(list_changed)

if [ "$found" -eq 1 ]; then
  echo "Stopped: the files above are not committed unless the brief or a person asked for that file in the repository."
  echo "Remove them from the commit. Show before and after on the change itself; publish demo media outside git and link to it."
  echo "A file that was asked for passes with --allow <path>."
  exit 1
fi
