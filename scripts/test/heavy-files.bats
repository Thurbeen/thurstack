#!/usr/bin/env bats

bats_require_minimum_version 1.5.0

setup() {
  CHECK="$BATS_TEST_DIRNAME/../../skills/publish/scripts/check-heavy-files.sh"
  REMOTE="$BATS_TEST_TMPDIR/remote.git"
  WORK="$BATS_TEST_TMPDIR/work"
  git init -q --bare -b main "$REMOTE"
  git init -q -b main "$WORK"
  cd "$WORK" || return 1
  git config user.name worker
  git config user.email worker@example.invalid
  git remote add origin "$REMOTE"
  echo 'sum() { echo 0; }' >tally.sh
  git add tally.sh
  git commit -qm 'feat: tally'
  git push -q origin main
  git switch -qc feat/sum
}

bytes() {
  head -c "$2" /dev/zero >"$1"
}

publish_push() {
  bash "$CHECK" "$@" origin/main && git push -q --force-with-lease origin HEAD
}

remote_has() {
  git --git-dir "$REMOTE" cat-file -e "feat/sum:$1" 2>/dev/null
}

@test "a before and after GIF committed on the branch stops the push and is named" {
  mkdir media
  bytes media/before.gif 2048
  bytes media/after.gif 2048
  echo 'sum() { echo 3; }' >tally.sh
  git add -A
  git commit -qm 'feat: sum'

  run publish_push

  [ "$status" -eq 1 ]
  [[ "$output" == *"media/before.gif"* ]]
  [[ "$output" == *"media/after.gif"* ]]
  [[ "$output" != *"tally.sh"* ]]
  run ! remote_has media/before.gif
}

@test "every recording format stops the push, whatever its size" {
  for ext in mp4 webm mov mkv avi apng; do bytes "demo.$ext" 10; done
  git add -A
  git commit -qm 'feat: demo'

  run publish_push

  [ "$status" -eq 1 ]
  for ext in mp4 webm mov mkv avi apng; do [[ "$output" == *"demo.$ext"* ]]; done
}

@test "a large screenshot stops the push and a small icon does not" {
  bytes capture.png 600000
  bytes icon.png 4000
  git add -A
  git commit -qm 'feat: capture'

  run publish_push

  [ "$status" -eq 1 ]
  [[ "$output" == *"capture.png"* ]]
  [[ "$output" != *"icon.png"* ]]
}

@test "any file over the size limit stops the push" {
  bytes dump.bin 6000000
  git add -A
  git commit -qm 'feat: dump'

  run publish_push

  [ "$status" -eq 1 ]
  [[ "$output" == *"dump.bin"* ]]
}

@test "a file the brief asked for by path is allowed and pushed" {
  mkdir docs
  bytes docs/demo.gif 2048
  git add -A
  git commit -qm 'docs: demo'

  run publish_push --allow docs/demo.gif

  [ "$status" -eq 0 ]
  remote_has docs/demo.gif
}

@test "a branch of code only is pushed" {
  echo 'sum() { echo 3; }' >tally.sh
  git commit -qam 'feat: sum'

  run publish_push

  [ "$status" -eq 0 ]
  remote_has tally.sh
}

@test "with no base, the staged files are checked before a commit" {
  bytes after.gif 2048
  git add after.gif

  run bash "$CHECK"

  [ "$status" -eq 1 ]
  [[ "$output" == *"after.gif"* ]]
}

@test "a heavy file added then deleted on the branch still stops the push" {
  bytes after.gif 2048
  git add -A
  git commit -qm 'feat: capture'
  git rm -q after.gif
  git commit -qm 'chore: drop capture'

  run publish_push

  [ "$status" -eq 1 ]
  [[ "$output" == *"after.gif"* ]]
}

@test "a base that does not exist stops the check" {
  bytes after.gif 2048
  git add -A
  git commit -qm 'feat: capture'

  run bash "$CHECK" origin/nope

  [ "$status" -eq 2 ]
  [[ "$output" == *"origin/nope"* ]]
}

@test "an unknown option stops the check" {
  run bash "$CHECK" --alow docs/demo.gif origin/main

  [ "$status" -eq 2 ]
  [[ "$output" == *"--alow"* ]]
}

@test "a symlink replaced by a large file stops the push" {
  ln -s tally.sh link
  git add -A
  git commit -qm 'feat: link'
  git push -q origin HEAD:main
  rm link
  bytes link 6000000
  git add -A
  git commit -qm 'feat: replace link'

  run publish_push

  [ "$status" -eq 1 ]
  [[ "$output" == *"link"* ]]
}

@test "every common video format stops the push" {
  for ext in mpeg mpg ogv flv wmv 3gp; do bytes "clip.$ext" 10; done
  git add -A
  git commit -qm 'feat: clips'

  run publish_push

  [ "$status" -eq 1 ]
  for ext in mpeg mpg ogv flv wmv 3gp; do [[ "$output" == *"clip.$ext"* ]]; done
}
