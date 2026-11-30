# simplest-solution

**Rule.** Choose the simplest change that meets the need. Add no abstraction, option or
dependency the current need does not call for.

**Why.** Every moving part has to be read, tested and kept working. Simple changes are easier to
review, cheaper to undo and fail in fewer ways.

**Check.**

- Could the change be smaller and still meet the acceptance criteria?
- Does every new abstraction have more than one real use today?
- Is every new dependency doing work the existing ones cannot?
