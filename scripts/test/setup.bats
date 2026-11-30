#!/usr/bin/env bats

setup() {
  SETUP_SCRIPT="$BATS_TEST_DIRNAME/../../skills/setup/scripts/setup.sh"
  export STUB="$BATS_TEST_DIRNAME/stub.sh"
  export HOME="$BATS_TEST_TMPDIR/home"
  export STUB_CALLS="$BATS_TEST_TMPDIR/calls"
  export STUB_STATE="$BATS_TEST_TMPDIR/state"
  export STUB_FIXTURES="$BATS_TEST_TMPDIR/fixtures"
  export STUB_SYS_BIN="$BATS_TEST_TMPDIR/sys-bin"
  export THURSTACK_SETUP_TTY="$BATS_TEST_TMPDIR/tty"
  unset XDG_CONFIG_HOME XDG_DATA_HOME FLEET_CONFIG NO_COLOR
  mkdir -p "$HOME" "$STUB_SYS_BIN" "$STUB_FIXTURES"
  : >"$STUB_CALLS"

  BASE_BIN="$BATS_TEST_TMPDIR/base-bin"
  mkdir -p "$BASE_BIN"
  for tool in sh cat sed grep awk mkdir rm cp mv ln chmod tar gzip sha256sum cut tr head \
    tail sort mktemp dirname basename printf env readlink diff find tee wc touch ls cmp xargs; do
    ln -s "$(command -v "$tool")" "$BASE_BIN/$tool"
  done
  for tool in uname id apt-get sudo curl systemctl; do ln -s "$STUB" "$STUB_SYS_BIN/$tool"; done
  TEST_PATH="$STUB_SYS_BIN:$BASE_BIN"

  ANSWERS="$HOME/.config/thurstack/setup.toml"
  FLEET_CONFIG_FILE="$HOME/.config/fleet/config.toml"
}

run_setup() {
  run env PATH="$TEST_PATH" sh "$SETUP_SCRIPT" "$@" </dev/null
}

preinstall() {
  for tool in "$@"; do ln -sf "$STUB" "$STUB_SYS_BIN/$tool"; done
}

calls_matching() {
  grep -E "$1" "$STUB_CALLS" || true
}

snapshot() {
  (cd "$HOME" && find . | sort && cat .config/fleet/config.toml .config/thurstack/setup.toml)
}

@test "a fresh machine with --yes installs every missing tool and records the defaults" {
  run_setup --yes
  [ "$status" -eq 0 ]
  [ -n "$(calls_matching '^apt-get install .*git.*tmux')" ]
  [ -n "$(calls_matching '^apt-get install .*libatomic1')" ]
  for program in jq node npm npx gh fleet runtime-mux thurview; do
    [ -x "$HOME/.local/bin/$program" ]
  done
  [ ! -e "$HOME/.local/bin/glab" ]
  [ ! -e "$HOME/.local/bin/thurbox" ]
  [ -f "$HOME/.agents/skills/thurstack/SKILL.md" ]
  [ -L "$HOME/.claude/skills/thurstack" ]
  grep -qx 'forges = \["github"\]' "$ANSWERS"
  grep -qx 'thurbox = false' "$ANSWERS"
  grep -qx 'herdr = false' "$ANSWERS"
  grep -qx 'service = false' "$ANSWERS"
  grep -qx 'vega = false' "$ANSWERS"
  grep -q 'claude-code' "$ANSWERS"
  grep -qx '\[plugins.thurstack\]' "$FLEET_CONFIG_FILE"
  grep -q "args = \[\"$HOME/.local/share/thurstack/checkout/plugin/src/plugin.ts\"\]" "$FLEET_CONFIG_FILE"
  grep -qx '\[forge.hosts."github.com"\]' "$FLEET_CONFIG_FILE"
  [ -n "$(calls_matching '^fleet apply')" ]
  [ -n "$(calls_matching '^fleet doctor')" ]
}

@test "the skills come from the checkout at the latest release" {
  STUB_LATEST=v4.5.6 run_setup --yes
  [ "$status" -eq 0 ]
  [ -n "$(calls_matching '^curl .*api.github.com/repos/Thurbeen/thurstack/releases/latest')" ]
  [ -n "$(calls_matching '^git -C .*/thurstack/checkout checkout .*v4.5.6')" ]
  [ -n "$(calls_matching "^npx .*skills@[0-9.]+ add $HOME/.local/share/thurstack/checkout --global --skill \\* --agent .*claude-code.* --yes")" ]
}

@test "keeps the skills the skills CLI already installed" {
  for skill in thurstack setup publish; do
    mkdir -p "$HOME/.agents/skills/$skill" "$HOME/.claude/skills"
    printf -- '---\nname: %s\n---\n' "$skill" >"$HOME/.agents/skills/$skill/SKILL.md"
    ln -s "$HOME/.agents/skills/$skill" "$HOME/.claude/skills/$skill"
  done
  run_setup --yes
  [ "$status" -eq 0 ]
  [ -n "$(calls_matching '^git clone')" ]
  [ -z "$(calls_matching '^npx')" ]
  [[ "$output" =~ ok\ +thurstack\ skills ]]
}

@test "a new --ref upgrades the skills from the checkout" {
  run_setup --yes
  : >"$STUB_CALLS"
  run_setup --yes --ref v5.0.0
  [ "$status" -eq 0 ]
  [ -n "$(calls_matching '^git -C .*/thurstack/checkout checkout .*v5.0.0')" ]
  [ -n "$(calls_matching "^npx .*skills@[0-9.]+ add $HOME/.local/share/thurstack/checkout --global")" ]
}

@test "a re-run changes nothing and asks nothing" {
  run_setup --yes
  [ "$status" -eq 0 ]
  before=$(snapshot)
  : >"$STUB_CALLS"
  echo "vega=yes thurbox=yes" >"$THURSTACK_SETUP_TTY"

  run_setup
  [ "$status" -eq 0 ]
  [[ "$output" != *"Press Enter"* ]]
  [[ "$output" != *"installed"* ]]
  [ -z "$(calls_matching '^(apt-get|sudo|curl|npm|npx|git -C .* checkout|git clone|fleet (init|apply|service install))')" ]
  [ "$(snapshot)" = "$before" ]
}

@test "a partly installed machine gets only what is missing" {
  preinstall git tmux curl jq node npm npx fleet runtime-mux thurview
  run_setup --yes
  [ "$status" -eq 0 ]
  [ -z "$(calls_matching '^apt-get')" ]
  [ -z "$(calls_matching '^curl .*(jq-|node-|install.sh)')" ]
  [ -z "$(calls_matching '^npm')" ]
  [ -n "$(calls_matching '^curl .*gh_[0-9.]+_linux_amd64.tar.gz')" ]
  [ -x "$HOME/.local/bin/gh" ]
}

@test "a tool removed after setup is the only thing a re-run installs" {
  run_setup --yes
  rm "$HOME/.local/bin/gh"
  : >"$STUB_CALLS"
  run_setup --yes
  [ "$status" -eq 0 ]
  [ -x "$HOME/.local/bin/gh" ]
  [ -z "$(calls_matching '^curl' | grep -v -e 'gh_' || true)" ]
  [[ "$output" =~ installed\ +gh ]]
  [ "$(grep -c 'installed' <<<"$output")" -eq 1 ]
}

@test "never runs sudo unasked" {
  STUB_UID=1000 run_setup --yes
  [ "$status" -ne 0 ]
  [ -z "$(calls_matching '^sudo')" ]
  [[ "$output" == *"sudo apt-get install"* ]]
  [[ "$output" == *"--sudo"* ]]
}

@test "runs sudo when --sudo allows it" {
  STUB_UID=1000 run_setup --yes --sudo
  [ "$status" -eq 0 ]
  [ -n "$(calls_matching '^sudo apt-get install')" ]
}

@test "asks every choice once, in one prompt, and records the answers" {
  echo "herdr=yes forges=github,gitlab" >"$THURSTACK_SETUP_TTY"
  run_setup
  [ "$status" -eq 0 ]
  [ "$(grep -c 'Press Enter' <<<"$output")" -eq 1 ]
  grep -qx 'herdr = true' "$ANSWERS"
  grep -qx 'forges = \["github", "gitlab"\]' "$ANSWERS"
  [ -x "$HOME/.local/bin/glab" ]
  [ -x "$HOME/.local/bin/hc" ]
  grep -qx '\[runtimes.herdr\]' "$FLEET_CONFIG_FILE"
  grep -qx '\[forge.hosts."gitlab.com"\]' "$FLEET_CONFIG_FILE"
}

@test "rejects an answer it does not know" {
  echo "colour=blue" >"$THURSTACK_SETUP_TTY"
  run_setup
  [ "$status" -eq 2 ]
  [[ "$output" == *"colour"* ]]
  [ ! -f "$ANSWERS" ]
}

@test "a flag overrides a recorded answer and updates the record" {
  run_setup --yes
  : >"$STUB_CALLS"
  run_setup --yes --vega
  [ "$status" -eq 0 ]
  grep -qx 'vega = true' "$ANSWERS"
  [ -n "$(calls_matching '^git clone .*Thurbeen/vega')" ]
  [ -f "$STUB_STATE/Task-vega" ]
  : >"$STUB_CALLS"
  run_setup --yes
  [ -z "$(calls_matching '^(git clone|fleet apply)')" ]
}

@test "shows the diff and leaves an existing Fleet config alone unless asked" {
  mkdir -p "$(dirname "$FLEET_CONFIG_FILE")"
  printf 'version = 1\n\n[runtimes.mux]\nprogram = "runtime-mux"\n' >"$FLEET_CONFIG_FILE"
  before=$(cat "$FLEET_CONFIG_FILE")
  run_setup --yes
  [ "$status" -ne 0 ]
  [[ "$output" == *"+[plugins.thurstack]"* ]]
  [[ "$output" == *"--edit-config"* ]]
  [ "$(cat "$FLEET_CONFIG_FILE")" = "$before" ]
  [ -z "$(calls_matching '^fleet init')" ]
}

@test "edits an existing Fleet config once the person says yes" {
  run_setup --yes
  sed -i '/^\[plugins.thurstack\]/,$d' "$FLEET_CONFIG_FILE"
  echo y >"$THURSTACK_SETUP_TTY"
  run_setup
  [ "$status" -eq 0 ]
  [[ "$output" == *"+[plugins.thurstack]"* ]]
  grep -qx '\[plugins.thurstack\]' "$FLEET_CONFIG_FILE"
}

@test "installs fleet up as a user service when the machine has one, once" {
  export STUB_SYSTEMD=0
  run_setup --yes
  [ "$status" -eq 0 ]
  grep -qx 'service = true' "$ANSWERS"
  [ -n "$(calls_matching '^fleet service install --now')" ]
  : >"$STUB_CALLS"
  run_setup --yes
  [ -z "$(calls_matching '^fleet service (install|restart)')" ]
}

@test "names a forge login it could not run without a person" {
  export STUB_FORGE_AUTH=1
  run_setup --yes
  [ "$status" -eq 0 ]
  [[ "$output" == *"gh auth login"* ]]
  [ -z "$(calls_matching '^gh auth login')" ]
}

@test "fleet doctor decides the exit status" {
  export STUB_DOCTOR_EXIT=1
  run_setup --yes
  [ "$status" -eq 1 ]
}

@test "a run without a terminal takes the recorded answers and finishes" {
  run_setup --yes
  rm -f "$THURSTACK_SETUP_TTY"
  run_setup
  [ "$status" -eq 0 ]
  [[ "$output" == *"thurstack is set up"* ]]
}
