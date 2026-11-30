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
| cvs-preamble | Use the thurstack skill. Playbook: feature. Stage: build. Make the report page faster. | `skill:create-verification-skill` | no | `playbook:feature` stage `build` |
