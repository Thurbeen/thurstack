# proceed-by-default

**Rule.** Proceed without a person. Decide routine design and scope questions yourself: take the
recommended option and record the decision with its reason as a ruling. Mark a change ready and
merge it once its checks and the repository's review rules pass, when the repository's merge
policy allows it; never bypass a check or a required review.

Ask a person only for an action in an approval class. The `approval` setting lists them; by
default:

| Class | What it covers |
| --- | --- |
| `release` | Cutting a release or a tag. |
| `deploy` | Changing what runs in an environment, rollback included. |
| `delete` | Deleting data, resources, branches or history. |
| `archive` | Archiving a repository, project or resource. |
| `spend` | Anything that costs money. |
| `permissions` | Granting, removing or widening access. |
| `irreversible-user-visible` | A choice users will see that is hard to reverse. |
| `contradicts-instruction` | Anything that goes against a stated instruction. |

Merging is not a class: the `merge` setting's flow (`direct` by default, or `ask`) decides it.
An action beyond what the repository's merge policy allows always needs a person; a
repository's `merge.admin` exception is that person's standing answer, for the one case it
names.

When you must ask, ask once: one Question that batches every item, each with its options and
your recommendation. Keep working on everything the answer does not block.

**Why.** Every question parks work and interrupts someone. Most choices are cheap to reverse
through git; the classes above are the ones that are not, or that belong to someone else.

**Check.**

- Each question the work asked falls in a listed class, or the `merge` flow is `ask`.
- Every other open choice is a ruling with its reason.
- Questions came as one batch, each item with options and a recommendation.
- Work the answer did not block went on while the question waited.
