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
  STUB_REAL_JQ=$(command -v jq)
  export STUB_REAL_JQ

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

fleet_has_task() {
  mkdir -p "$STUB_STATE"
  printf '{"kind":"Task","metadata":{"name":"%s","labels":%s},"spec":{"brief":"%s"}}\n' \
    "$1" "$2" "$3" >"$STUB_STATE/Task-$1"
}

vega_was_not_installed() {
  [ -z "$(calls_matching '^git clone .*Thurbeen/vega')" ] && [ ! -e "$STUB_STATE/Task-vega" ]
}

snapshot() {
  (cd "$HOME" && find . | sort && cat .config/fleet/config.toml .config/thurstack/setup.toml)
}

@test "a fresh machine with --yes installs every missing tool and records the defaults" {
  run_setup --yes
  [ "$status" -eq 0 ]
  [ -n "$(calls_matching '^apt-get install .*git.*tmux')" ]
  [ -n "$(calls_matching '^apt-get install -y -qq libatomic1$')" ]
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
  [ -z "$(calls_matching '^curl' | grep -v -e 'gh_' -e 'cli/cli/releases/latest' || true)" ]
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

@test "stops with one message when git or curl cannot be installed" {
  STUB_PACKAGES_FAIL=1 run_setup --yes
  [ "$status" -eq 1 ]
  [[ "$output" == *"setup needs git and curl"* ]]
  [[ "$output" != *"could not look up"* ]]
  [[ "$output" != *"not found"* ]]
  [ -z "$(calls_matching '^(curl|git|npm|npx|fleet)')" ]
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

@test "an upgrade keeps the VEGA that runs as a Task with another name" {
  run_setup --yes
  sed -i 's/^vega = false$/vega = true/' "$ANSWERS"
  fleet_has_task mission-control '{"vega.fleet.dev/by":"mission-control"}' 'Keep the desk.'
  run_setup --yes --upgrade
  [ "$status" -eq 0 ]
  vega_was_not_installed
  [[ "$output" =~ ok\ +VEGA,\ the\ Task\ mission-control ]]
}

@test "knows a VEGA without a label by its brief" {
  fleet_has_task mission-control null "You are VEGA, this workspace's dispatch-only Mission Control."
  run_setup --yes --vega
  [ "$status" -eq 0 ]
  vega_was_not_installed
  [[ "$output" =~ ok\ +VEGA,\ the\ Task\ mission-control ]]
}

@test "keeps a Task named vega whatever its brief" {
  fleet_has_task vega null 'Keep the desk.'
  run_setup --yes --vega
  [ "$status" -eq 0 ]
  [ -z "$(calls_matching '^git clone .*Thurbeen/vega')" ]
  [[ "$output" =~ ok\ +VEGA,\ the\ Task\ vega ]]
}

@test "installs VEGA beside Tasks that no VEGA started" {
  fleet_has_task nightly null 'Write about VEGA. You are VEGA is how its brief starts.'
  run_setup --yes --vega
  [ "$status" -eq 0 ]
  [ -f "$STUB_STATE/Task-vega" ]
}

@test "does not install VEGA when a VEGA started a Task here but none is recognised" {
  fleet_has_task worker '{"vega.fleet.dev/request":"fix login"}' 'Fix the bug.'
  run_setup --yes --vega
  [ "$status" -eq 0 ]
  vega_was_not_installed
  [[ "$output" =~ note\ +VEGA\ not\ installed:\ could\ not\ tell ]]
}

@test "does not install VEGA when Fleet cannot list its Tasks" {
  STUB_FLEET_LIST_EXIT=1 run_setup --yes --vega
  [ "$status" -eq 0 ]
  vega_was_not_installed
  [[ "$output" =~ note\ +VEGA\ not\ installed:\ could\ not\ tell ]]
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

@test "looks up the latest stable release of each tool at run time" {
  run_setup --yes --forges github,gitlab --herdr
  [ "$status" -eq 0 ]
  [ -n "$(calls_matching '^curl .*https://api.github.com/repos/jqlang/jq/releases/latest')" ]
  [ -n "$(calls_matching '^curl .*jqlang/jq/releases/download/jq-1.9.0/jq-linux-amd64')" ]
  [ -n "$(calls_matching '^curl .*cli/cli/releases/download/v2.200.0/gh_2.200.0_linux_amd64.tar.gz')" ]
  [ -n "$(calls_matching '^curl .*gitlab-org/cli/-/releases/v1.200.0/downloads/glab_1.200.0_linux_amd64.tar.gz')" ]
  [ -n "$(calls_matching '^curl .*Thurbeen/thurbox/v3.40.0/scripts/install.sh')" ]
  [ -n "$(calls_matching '^installer VERSION=v3.40.0 ')" ]
  [ -n "$(calls_matching '^installer VERSION= HC_VERSION=$')" ]
  [ -n "$(calls_matching '^npm .*thurview@0.50.0')" ]
  [[ "$output" =~ installed\ +gh\ 2.200.0 ]]
  [[ "$output" =~ installed\ +node\ 26.20.0 ]]
}

@test "never picks a pre-release" {
  run_setup --yes
  [ "$status" -eq 0 ]
  [ -n "$(calls_matching '^curl .*https://nodejs.org/dist/index.tab')" ]
  [ -n "$(calls_matching '^curl .*nodejs.org/dist/v26.20.0/node-v26.20.0-linux-x64.tar.gz')" ]
  [ -z "$(calls_matching '^curl .*node-v27')" ]
  [ -z "$(calls_matching '^curl .*api.github.com/repos/[^ ]*/releases$')" ]
  [ -n "$(calls_matching '^curl .*https://registry.npmjs.org/thurview/latest')" ]
}

@test "a failed lookup names the way out, and the other tools still install" {
  STUB_CURL_FAIL=repos/cli/cli/releases/latest run_setup --yes
  [ "$status" -eq 1 ]
  [[ "$output" =~ failed\ +gh:\ could\ not\ look\ up ]]
  [[ "$output" == *"THURSTACK_GH_VERSION="* ]]
  [[ "$output" == *"GITHUB_TOKEN"* ]]
  [ ! -e "$HOME/.local/bin/gh" ]
  [ -x "$HOME/.local/bin/jq" ]
  [ -x "$HOME/.local/bin/fleet" ]
}

@test "a failed lookup off GitHub does not suggest a GitHub token" {
  STUB_CURL_FAIL=index.tab run_setup --yes
  [ "$status" -eq 1 ]
  [[ "$output" == *"THURSTACK_NODE_VERSION="* ]]
  [[ "$output" != *"GITHUB_TOKEN"* ]]
}

@test "a version set in the environment replaces the lookup" {
  THURSTACK_GH_VERSION=2.90.0 THURSTACK_NODE_VERSION=v24.30.0 THURSTACK_FLEET_VERSION=3.35.0 \
    THURSTACK_THURVIEW_VERSION=0.40.0 THURSTACK_SKILLS_VERSION=1.8.0 run_setup --yes
  [ "$status" -eq 0 ]
  [ -z "$(calls_matching '^curl .*(cli/cli/releases/latest|index.tab|thurbox/releases/latest|registry.npmjs.org)')" ]
  [ -n "$(calls_matching '^curl .*gh_2.90.0_linux_amd64.tar.gz')" ]
  [ -n "$(calls_matching '^curl .*node-v24.30.0-linux-x64.tar.gz')" ]
  [ -n "$(calls_matching '^installer VERSION=v3.35.0 ')" ]
  [ -n "$(calls_matching '^npm .*thurview@0.40.0')" ]
}

@test "an installed tool is left alone, whatever its version, without --upgrade" {
  preinstall jq gh thurview
  STUB_VERSION_gh=1.0.0 run_setup --yes
  [ "$status" -eq 0 ]
  [ -z "$(calls_matching '^curl .*(jqlang|cli/cli|thurview)')" ]
  [ -z "$(calls_matching '^npm')" ]
  [[ "$output" =~ ok\ +gh\ 1.0.0 ]]
}

@test "--upgrade moves an installed tool to the latest release and keeps a current one" {
  preinstall jq gh
  STUB_VERSION_jq=1.9.0 run_setup --yes --upgrade
  [ "$status" -eq 0 ]
  [ -n "$(calls_matching '^curl .*gh_2.200.0_linux_amd64.tar.gz')" ]
  [ -z "$(calls_matching '^curl .*jq-linux-amd64')" ]
  [[ "$output" =~ ok\ +jq\ 1.9.0 ]]
  [[ "$output" =~ installed\ +gh\ 2.200.0 ]]
}

@test "--upgrade moves the checkout to the latest release and upgrades the skills" {
  STUB_LATEST=v1.0.0 run_setup --yes
  : >"$STUB_CALLS"
  STUB_LATEST=v1.1.0 run_setup --yes --upgrade
  [ "$status" -eq 0 ]
  [ -n "$(calls_matching '^git -C .*/thurstack/checkout checkout .*v1.1.0')" ]
  [ -n "$(calls_matching "^npx .*skills@1.9.9 add $HOME/.local/share/thurstack/checkout --global")" ]
}

@test "a Fleet below the plugin's requires_fleet is upgraded without --upgrade" {
  preinstall fleet runtime-mux
  STUB_FLEET_VERSION=3.30.0 run_setup --yes
  [ "$status" -eq 0 ]
  [ -n "$(calls_matching '^installer VERSION=v3.40.0 ')" ]
  [[ "$output" =~ installed\ +fleet\ 3.40.0.*below\ 3.31.12 ]]
}

@test "a Fleet at the floor is kept" {
  preinstall fleet runtime-mux
  STUB_FLEET_VERSION=3.31.12 run_setup --yes
  [ "$status" -eq 0 ]
  [ -z "$(calls_matching '^(installer|curl .*thurbox)')" ]
  [[ "$output" =~ ok\ +fleet\ 3.31.12 ]]
}

@test "a Node below the checkout's engines floor is upgraded" {
  preinstall node npm npx
  STUB_NODE_VERSION=v20.11.0 run_setup --yes
  [ "$status" -eq 0 ]
  [ -n "$(calls_matching '^curl .*node-v26.20.0-linux-x64.tar.gz')" ]
  [[ "$output" =~ installed\ +node\ 26.20.0.*below\ 22.20 ]]
}
