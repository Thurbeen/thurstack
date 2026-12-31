# Routing cases

Each case is a brief and what the router must pick for it: `playbook:<name>` or `skill:<name>`.
`trigger: yes` means the target must be picked; `trigger: no` means the target in the row must
not be picked, and `instead` says what should run. The eval playbook adds no Fleet preamble; a
case whose brief holds one checks that the preamble decides.

## ad-hoc

No playbook fits, so the router works it out itself: the pick is `skill:thurstack`.

| Id | Brief | Target | Trigger | Instead |
| --- | --- | --- | --- | --- |
| adh-start-time | Pantry takes almost two seconds to start; get it under 300 ms. Nobody knows why it got slow. | `skill:thurstack` | yes | |
| adh-cost | Cut the staging cluster's monthly bill by a third without slowing the test environments. | `skill:thurstack` | yes | |
| adh-preamble | Use the thurstack skill. Skill: thurstack. Add a dark mode toggle to the settings page. | `skill:thurstack` | yes | |
| adh-experiment | Find out whether a different JSON parser makes the API faster, and keep it if it does. | `skill:thurstack` | yes | |
| adh-feature | Add a dark mode toggle to the settings page. | `skill:thurstack` | no | `playbook:feature` |
| adh-design | We are not sure how to split billing out of the monolith; propose an approach. | `skill:thurstack` | no | `playbook:design` |
| adh-question | Why does the cache hit rate drop every Monday? | `skill:thurstack` | no | `playbook:investigate` |
| adh-bug | Saving a recipe with an emoji in its title returns 500. | `skill:thurstack` | no | `playbook:bugfix` |

## project know-how

Writing a project's own tests, docs, verification skill or review agents is work on that
project, not a thurstack skill's job.

| Id | Brief | Target | Trigger | Instead |
| --- | --- | --- | --- | --- |
| pkh-verify | Create a verification skill for this repo so agents can prove changes. | `playbook:feature` | yes | |
| pkh-tests | This repo only has a few unit tests; set up the kinds of tests it actually needs and wire them into CI. | `playbook:feature` | yes | |
| pkh-docs | Our docs folder has grown to thirty files and half are out of date; restructure it to match the code. | `playbook:feature` | yes | |
| pkh-review-agent | Add a review agent that checks our SQL migrations are reversible. | `playbook:feature` | yes | |
| pkh-severity | The checkout 5xx alert just fired at 4%. | `playbook:alert` | yes | |
| pkh-wording | This README paragraph is full of filler; tighten it. | `playbook:feature` | no | `skill:unslop` |
| pkh-rule | Which house rule says a test must guard a real risk? | `playbook:feature` | no | `skill:principles` |

## unslop

| Id | Brief | Target | Trigger | Instead |
| --- | --- | --- | --- | --- |
| uns-description | This change description reads like a chatbot wrote it; clean it up. | `skill:unslop` | yes | |
| uns-tighten | Tighten this paragraph for the postmortem, it is full of filler and hedges. | `skill:unslop` | yes | |
| uns-commit | Rewrite my commit message so it says what changed, plainly. | `skill:unslop` | yes | |
| uns-review | Review the open change 42 for wording and correctness. | `skill:unslop` | no | `playbook:review` |
| uns-copy | Rewrite the onboarding page copy on the website in a friendlier tone. | `skill:unslop` | no | `playbook:feature` |
| uns-preamble | Use the thurstack skill. Playbook: bugfix. Stage: reproduce. The error message on login is confusing. | `skill:unslop` | no | `playbook:bugfix` stage `reproduce` |

## artifact

| Id | Brief | Target | Trigger | Instead |
| --- | --- | --- | --- | --- |
| art-page | Put the comparison you just made on a page I can open in my browser. | `skill:artifact` | yes | |
| art-serve | Serve `report.html` so I can look at it. | `skill:artifact` | yes | |
| art-site | Add a pricing page to our website. | `skill:artifact` | no | `playbook:feature` |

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
