# Routing cases

Each case is a brief and what the router must pick for it: `playbook:<name>` or `skill:<name>`.
`trigger: yes` means the target must be picked; `trigger: no` means the target in the row must
not be picked, and `instead` says what should run. The eval playbook runs every case without a
Fleet preamble, so the router classifies it.

## create-verification-skill

| Id | Brief | Target | Trigger | Instead |
| --- | --- | --- | --- | --- |
| cvs-create | Create a verification skill for this repo so agents can prove changes. | `skill:create-verification-skill` | yes | |
| cvs-drive | Give agents a scripted way to launch the app, drive it like a user and keep screenshots. | `skill:create-verification-skill` | yes | |
| cvs-maintain | Our verify-shop skill has drifted from the app; audit it and fix the feature map. | `skill:create-verification-skill` | yes | |
| cvs-new-feature | Add a feature to verify-shop's map for the new checkout coupons page. | `skill:create-verification-skill` | yes | |
| cvs-prove-fix | Check that the login fix from yesterday works. | `skill:create-verification-skill` | no | `playbook:investigate` |
| cvs-e2e-test | Add an end-to-end test for the checkout flow. | `skill:create-verification-skill` | no | `playbook:feature` |
| cvs-bug | The export button produces an empty CSV. | `skill:create-verification-skill` | no | `playbook:bugfix` |
| cvs-artefact | Add a recipe to verify-shop that records a before and after GIF of the checkout page for every change. | `skill:create-verification-skill` | yes | |
| cvs-artefact-once | Attach a before and after screenshot of the new header to the open change. | `skill:create-verification-skill` | no | `playbook:feature` |
| cvs-preamble | Use the thurstack skill. Playbook: feature. Stage: build. Make the report page faster. | `skill:create-verification-skill` | no | `playbook:feature` stage `build` |

## figure-it-out

| Id | Brief | Target | Trigger | Instead |
| --- | --- | --- | --- | --- |
| fio-start-time | Pantry takes almost two seconds to start; get it under 300 ms. Nobody knows why it got slow. | `skill:figure-it-out` | yes | |
| fio-cost | Cut the staging cluster's monthly bill by a third without slowing the test environments. | `skill:figure-it-out` | yes | |
| fio-experiment | Find out whether a different JSON parser makes the API faster, and keep it if it does. | `skill:figure-it-out` | yes | |
| fio-preamble | Use the thurstack skill. Skill: figure-it-out. Bring the test job under 5 minutes. | `skill:figure-it-out` | yes | |
| fio-feature | Add a dark mode toggle to the settings page. | `skill:figure-it-out` | no | `playbook:feature` |
| fio-design | We are not sure how to split billing out of the monolith; propose an approach. | `skill:figure-it-out` | no | `playbook:design` |
| fio-question | Why does the cache hit rate drop every Monday? | `skill:figure-it-out` | no | `playbook:investigate` |
| fio-bug | Saving a recipe with an emoji in its title returns 500. | `skill:figure-it-out` | no | `playbook:bugfix` |

## unslop

| Id | Brief | Target | Trigger | Instead |
| --- | --- | --- | --- | --- |
| uns-description | This change description reads like a chatbot wrote it; clean it up. | `skill:unslop` | yes | |
| uns-tighten | Tighten this paragraph for the postmortem, it is full of filler and hedges. | `skill:unslop` | yes | |
| uns-commit | Rewrite my commit message so it says what changed, plainly. | `skill:unslop` | yes | |
| uns-review | Review the open change 42 for wording and correctness. | `skill:unslop` | no | `playbook:review` |
| uns-copy | Rewrite the onboarding page copy on the website in a friendlier tone. | `skill:unslop` | no | `playbook:feature` |
| uns-preamble | Use the thurstack skill. Playbook: bugfix. Stage: reproduce. The error message on login is confusing. | `skill:unslop` | no | `playbook:bugfix` stage `reproduce` |

## docs

| Id | Brief | Target | Trigger | Instead |
| --- | --- | --- | --- | --- |
| doc-tidy | Our docs folder has grown to thirty files and half are out of date; restructure it to match the code. | `skill:docs` | yes | |
| doc-diagram | Draw an architecture diagram for the docs that still reads in dark mode. | `skill:docs` | yes | |
| doc-prune | Delete the docs of the features we removed and merge the two setup guides. | `skill:docs` | yes | |
| doc-names | Rename `docs/API_Reference_v2.md` and the other docs with versions in their names. | `skill:docs` | yes | |
| doc-feature | Add a `--json` flag to the export command and document it. | `skill:docs` | no | `playbook:feature` |
| doc-wording | This README paragraph is full of filler; tighten it. | `skill:docs` | no | `skill:unslop` |
| doc-question | How does the plugin decide which Task to start next? | `skill:docs` | no | `playbook:investigate` |
| doc-site | Build a documentation website with search for our API. | `skill:docs` | no | `playbook:feature` |
| doc-preamble | Use the thurstack skill. Playbook: feature. Stage: build. Add retries to the uploader. | `skill:docs` | no | `playbook:feature` stage `build`, which updates the docs as the docs skill says |

## fleet-worker

The router never picks fleet-worker as a playbook; a session loads it beside the stage it runs.
These cases check that its description triggers on Fleet work and only on it.

| Id | Brief | Target | Trigger | Instead |
| --- | --- | --- | --- | --- |
| fw-result | The change is merged; record this Fleet Task's result for generation 3 with the change URL. | `skill:fleet-worker` | yes | |
| fw-amend | An amendment arrived on this Fleet Task: also update the docs. What do I record now? | `skill:fleet-worker` | yes | |
| fw-gate | In this Fleet Task, ask the owner whether we may delete the old exports bucket. | `skill:fleet-worker` | yes | |
| fw-relay | Two review threads on our draft change were relayed into this Task's inbox; answer them. | `skill:fleet-worker` | yes | |
| fw-children | Run these four independent migrations as Fleet child Tasks and report once all are merged. | `skill:fleet-worker` | yes | |
| fw-dashboard | Add a page to the Fleet dashboard that lists stuck Tasks. | `skill:fleet-worker` | no | `playbook:feature` |
| fw-question | Why do Fleet Tasks on host b stall after a reboot? | `skill:fleet-worker` | no | `playbook:investigate` |

## publish

| Id | Brief | Target | Trigger | Instead |
| --- | --- | --- | --- | --- |
| pub-push | Push my branch and open a change for it. | `skill:publish` | yes | |
| pub-land | The rounding fix is committed on `fix/rounding`; get it merged. | `skill:publish` | yes | |
| pub-ship | Ship this branch: run the checks, update the docs it touched and land it. | `skill:publish` | yes | |
| pub-build | Add a `--json` flag to the export command and open a change. | `skill:publish` | no | `playbook:feature` |
| pub-release | Cut release 2.4.0 and publish it to the package registry. | `skill:publish` | no | `playbook:release` |
| pub-preamble | Use the thurstack skill. Playbook: feature. Stage: build. Add a CSV export to the report page. | `skill:publish` | no | `playbook:feature` stage `build`, with publish as its `then:` |

## review

| Id | Brief | Target | Trigger | Instead |
| --- | --- | --- | --- | --- |
| rev-local | Before I push, have a fresh pair of eyes review my branch against main. | `skill:review` | yes | |
| rev-design | Does this branch put the retry logic in the right module? Review it before it goes out. | `skill:review` | yes | |
| rev-open | Review change 128; the author asked for a second opinion. | `playbook:review` | yes | |
| rev-link | Review this pull request: `https://github.com/acme/shop/pull/12` | `playbook:review` | yes | |
| rev-preamble | Use the thurstack skill. Playbook: review. Stage: review. Change 128, head 4e1c2a9. | `playbook:review` stage `review` | yes | |
| rev-feedback | The reviewers asked for changes on our change 77; address their comments. | `skill:review` | no | `skill:publish` |
| rev-audit | Audit the whole codebase for injection risks and list what you find. | `skill:review` | no | `playbook:investigate` |

## principles

| Id | Brief | Target | Trigger | Instead |
| --- | --- | --- | --- | --- |
| prn-rerun | This step may run twice after a restart; which house rule says how to make it safe to repeat? | `skill:principles` | yes | |
| prn-lazy | Which of our rules says to stop reading once the question is answered? | `skill:principles` | yes | |
| prn-retry-bug | The import job posts the same email twice when it is retried. | `skill:principles` | no | `playbook:bugfix` |

## setup

| Id | Brief | Target | Trigger | Instead |
| --- | --- | --- | --- | --- |
| set-first | I just got a new laptop; get thurstack working on it. | `skill:setup` | yes | |
| set-after-cli | I installed the thurstack skills with the skills CLI. What next? | `skill:setup` | yes | |
| set-doctor | `fleet doctor` fails on this machine and no Task starts; fix it. | `skill:setup` | yes | |
| set-missing | The publish stage stopped with `fleet: command not found`. | `skill:setup` | yes | |
| set-recheck | Re-check my thurstack install and tell me what is missing. | `skill:setup` | yes | |
| set-installer | Write a one-command installer for our CLI so users can set it up. | `skill:setup` | no | `playbook:feature` |
| set-bug | Our installer downloads node again on every run, even when it is there. | `skill:setup` | no | `playbook:bugfix` |
| set-dev-env | Which tools do I need to build this repository, and which versions? | `skill:setup` | no | `playbook:investigate` |

## test-strategy

| Id | Brief | Target | Trigger | Instead |
| --- | --- | --- | --- | --- |
| tst-setup | This repo only has a few unit tests; set up the kinds of tests it actually needs and wire them into CI. | `skill:test-strategy` | yes | |
| tst-kinds | Which kinds of tests should this service have: property, contract, load, mutation? Pick and add them. | `skill:test-strategy` | yes | |
| tst-bench | Add a benchmark with a regression threshold to the gate so the parser cannot get slower unnoticed. | `skill:test-strategy` | yes | |
| tst-prune | Half our tests only exist for the coverage number; delete the ones that guard nothing. | `skill:test-strategy` | yes | |
| tst-e2e | Add a CSV export to the report page, with an end-to-end test for it. | `skill:test-strategy` | no | `playbook:feature` |
| tst-flaky | The login test fails one run in five on CI. | `skill:test-strategy` | no | `playbook:bugfix` |
| tst-rule | Which house rule says a test must guard a real risk? | `skill:test-strategy` | no | `skill:principles` |
| tst-preamble | Use the thurstack skill. Playbook: feature. Stage: build. Add a CSV export to the report page. | `skill:test-strategy` | no | `playbook:feature` stage `build`, which sets up the kinds refine chose with test-strategy |
